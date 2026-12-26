/** Keeps the app's files, and the last version of each page seen, for when there is no network. */
import { version } from '$app/env';
import { immutable, assets } from '$app/manifest';
import { isDataOf, isProtectedPage, pagesToDrop, staleMapPaths } from '#lib/service-worker.js';

const sw = globalThis.self as unknown as ServiceWorkerGlobalScope;
const FILES = `files-${version}`;
const PAGES = 'pages';
/** Files of earlier versions that saved pages still ask for. */
const EARLIER = 'files-earlier';
/** The map library, in its own cache so that a stale version can be dropped on its own. */
const MAP = 'map';
// The map library is heavy: it is kept from the first map opened, not from the installation.
// The manifest gives paths without the first slash: without it, no address would ever match.
const paths = [...immutable, ...assets].map((f) => `/${(f.path as string).replace(/^\//, '')}`);
const known = new Set(paths.filter((p) => !/maplibre/.test(p)));
/** Map library files of this version: any other one is dropped when the worker activates. */
const mapFiles = new Set(paths.filter((p) => /maplibre/.test(p)));
/** Never kept: sign-in, machine endpoints and downloads. */
const PRIVATE = /^\/(connexion|accueil|oauth|mcp|skills|sante|reglages|\.well-known)(\/|$)|\/gpx$/;
/** Fetched on installation, so that the main screens open without a network even if never visited. */
const SHELL = ['/', '/plan', '/forme', '/course'];
/** A race sheet is read in the middle of nowhere: a weak network must not hold it back. */
const SHEET = /^\/course\/\d+$/;
const SHEET_WAIT_MS = 2500;
/** Beyond the tabs and the race sheets, only the last pages seen are kept. */
const MAX_PAGES = 50;

sw.addEventListener('install', (event) => {
	event.waitUntil(
		caches.open(FILES)
			.then((cache) => cache.addAll([...known]))
			.then(() => Promise.all(SHELL.map((path) => fetch(path).then((response) => keep(path, response)).catch(() => {}))))
			.then(() => keepEarlier().catch(() => {}))
			.then(() => sw.skipWaiting())
	);
});

sw.addEventListener('activate', (event) => {
	event.waitUntil(
		caches.keys()
			.then((keys) => Promise.all(keys.filter((k) => k !== FILES && k !== PAGES && k !== EARLIER && k !== MAP).map((k) => caches.delete(k))))
			.then(() => cleanMap().catch(() => {}))
			.then(() => trimPages().catch(() => {}))
			// The network answer starts while the worker wakes up, not after it.
			.then(() => sw.registration.navigationPreload.enable().catch(() => {}))
			.then(() => sw.clients.claim())
	);
});

sw.addEventListener('fetch', (event) => {
	const url = new URL(event.request.url);
	if (event.request.method !== 'GET' || url.origin !== sw.location.origin || PRIVATE.test(url.pathname)) return;
	if (known.has(url.pathname)) return event.respondWith(file(event.request));
	if (url.pathname.startsWith('/_app/immutable/')) {
		// The map library is kept apart from pages: it is heavy, and pages must stay small.
		if (/maplibre/.test(url.pathname)) return event.respondWith(map(event.request));
		return event.respondWith(caches.match(event.request).then((saved) => saved ?? page(event.request)));
	}
	// The launch asked for the data while the saved screen opened: the page's own request uses that answer, once.
	if (earlyData && Date.now() - earlyData.at < EARLY_DATA_MS && isDataOf(url.pathname + url.search, '/')) {
		const { response } = earlyData;
		earlyData = null;
		return event.respondWith(response.then((saved) => saved ?? page(event.request)));
	}
	const fresh = page(event.request, event.preloadResponse);
	if (event.request.mode === 'navigate' && SHEET.test(url.pathname)) {
		event.waitUntil(fresh.catch(() => {}));
		return event.respondWith(sheet(url.pathname, fresh));
	}
	if (event.request.mode !== 'navigate' || url.pathname !== '/') return event.respondWith(fresh);
	earlyData = null;
	event.waitUntil(fresh.catch(() => {}));
	// Ask for today's data while the saved screen opens, not after the scripts have run.
	// Only kept when a saved copy is served: otherwise the data comes with the page itself.
	const data = fetch(new URL('/__data.json', url)).then((r) => (r.ok && !r.redirected ? r : null)).catch(() => null);
	event.respondWith(launch().then((saved) => {
		if (saved) earlyData = { at: Date.now(), response: data };
		return saved ?? fresh;
	}));
});

/** Safari shows the message by itself and never calls this, except in versions from before it could. */
sw.addEventListener('push', (event) => {
	const { title, body, tag, navigate } = event.data!.json().notification as Record<string, string>;
	event.waitUntil(sw.registration.showNotification(title, { body, tag, icon: '/icon-192.png', data: navigate }));
});

sw.addEventListener('notificationclick', (event) => {
	event.notification.close();
	event.waitUntil(open(event.notification.data));
});

async function open(address: string) {
	const [app] = await sw.clients.matchAll({ type: 'window' });
	if (!app) return void (await sw.clients.openWindow(address));
	// Neither is worth losing the other: some browsers refuse one of them.
	await app.focus().catch(() => {});
	await app.navigate(address).catch(() => sw.clients.openWindow(address));
}

/** Static files: cache-first, they are versioned by the build. */
async function file(request: Request): Promise<Response> {
	return (await caches.match(request)) ?? fetch(request);
}

/** The map library: cache-first in its own cache, so pages stay small and old versions can go. */
async function map(request: Request): Promise<Response> {
	const saved = await caches.match(request, { cacheName: MAP });
	if (saved) return saved;
	const response = await fetch(request);
	if (response.ok) await (await caches.open(MAP)).put(request, response.clone());
	return response;
}

/** Map library files no longer in this version's manifest are dropped. Earlier versions of the app kept them among the pages. */
async function cleanMap() {
	const saved = await caches.open(MAP), pages = await caches.open(PAGES);
	for (const request of await pages.keys()) {
		const { pathname } = new URL(request.url);
		if (!/maplibre/.test(pathname)) continue;
		const copy = mapFiles.has(pathname) && (await pages.match(request));
		if (copy) await saved.put(request, copy);
		await pages.delete(request);
	}
	const keys = await saved.keys();
	const stale = new Set(staleMapPaths(keys.map((request) => new URL(request.url).pathname), mapFiles));
	for (const request of keys) if (stale.has(new URL(request.url).pathname)) await saved.delete(request);
}

/** Tabs and race sheets stay; beyond them, only the last MAX_PAGES pages seen are kept. */
async function trimPages() {
	const saved = await caches.open(PAGES);
	const keys = await saved.keys();
	const dropped = new Set(pagesToDrop(keys.map((request) => request.url), SHELL, SHEET, MAX_PAGES));
	for (const request of keys) if (dropped.has(request.url)) await saved.delete(request);
}

/** A saved page that led straight back here did not work out: the next one comes from the network. */
const RETRY_MS = 10_000;
let launchedAt = 0;
/** The data asked for while the saved screen opens. Used once, by the page's own request; beyond this delay, dropped. */
const EARLY_DATA_MS = 15_000;
let earlyData: { at: number; response: Promise<Response | null> } | null = null;

/**
 * The app opens on its last Today screen, without waiting for the network. The page keeps the
 * content hidden until its own request brings today's: see `data-saved` in Today.
 */
async function launch(): Promise<Response | undefined> {
	if (Date.now() - launchedAt < RETRY_MS) return;
	const saved = await caches.match('/', { cacheName: PAGES });
	if (!saved) return;
	const html = await saved.text();
	if (!isOurs(html)) return;
	launchedAt = Date.now();
	const headers = new Headers(saved.headers);
	headers.delete('content-encoding');
	headers.delete('content-length');
	return new Response(html.replace('<html ', '<html data-saved '), { headers });
}

const filesOf = (html: string) => html.match(/\/_app\/immutable\/[\w./-]+/g) ?? [];

/** A page made by another version asks for files that are not kept here. */
function isOurs(html: string) {
	const files = filesOf(html);
	return files.length > 0 && files.every((path) => known.has(path));
}

/**
 * The previous version's files are about to go, but a page saved with it still needs some of them to open with its
 * style without a network. A page whose files are already lost is asked for again.
 */
async function keepEarlier() {
	const pages = await caches.open(PAGES);
	const earlier = await caches.open(EARLIER);
	const needed = new Set<string>();
	for (const request of await pages.keys()) {
		const saved = await pages.match(request);
		if (!saved?.headers.get('content-type')?.includes('text/html')) continue;
		// The map library has its own cache: it is not copied here, so that old versions can go.
		const files = [...new Set(filesOf(await saved.text()))].filter((path) => !known.has(path) && !/maplibre/.test(path));
		const copies = await Promise.all(files.map((path) => caches.match(path)));
		if (copies.some((copy) => !copy)) {
			await fetch(request.url).then((response) => keep(request, response)).catch(() => {});
			continue;
		}
		for (const [i, path] of files.entries()) {
			if (!needed.has(path)) await earlier.put(path, copies[i]!);
			needed.add(path);
		}
	}
	for (const request of await earlier.keys()) if (!needed.has(new URL(request.url).pathname)) await earlier.delete(request);
}

/** Signed out, a page answers with the sign-in screen: that one must not take its place. */
async function keep(request: Request | string, response: Response) {
	if (!response.ok || response.redirected) return;
	const copy = response.clone();
	// Right after an update, the copy that opens at once stays until the new worker has everything it needs.
	if (new URL(response.url).pathname === '/' && !isOurs(await response.clone().text())) return;
	const pages = await caches.open(PAGES);
	if (isProtectedPage(response.url, SHELL, SHEET)) return pages.put(request, copy);
	// Deleted first, so that a page seen again counts among the last ones in every browser.
	await pages.delete(request);
	await pages.put(request, copy);
	// The page being opened does not wait for this.
	void trimPages().catch(() => {});
}

/** The copy, when the network takes too long. */
async function sheet(path: string, fresh: Promise<Response>): Promise<Response> {
	const slow = new Promise<undefined>((resolve) => setTimeout(resolve, SHEET_WAIT_MS));
	return (await Promise.race([fresh, slow])) ?? (await caches.match(path, { cacheName: PAGES })) ?? fresh;
}

/** Pages: network-first with cache fallback, so fresh data wins when online. */
async function page(request: Request, preloaded?: Promise<Response | undefined>): Promise<Response> {
	try {
		const response = (await preloaded) ?? (await fetch(request));
		await keep(request, response);
		return response;
	} catch (error) {
		const saved = await caches.match(request, { cacheName: PAGES });
		if (saved) return saved;
		throw error;
	}
}
