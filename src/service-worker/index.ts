/** Keeps the app's files, and the last version of each page seen, for when there is no network. */
import { version } from '$app/env';
import { immutable, assets } from '$app/manifest';
import { changed, earlyAnswer, isDataOf, isProtectedPage, orSavedCopy, pagesToDrop, staleMapPaths } from '#lib/service-worker.js';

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
/** Race sheets, read in the middle of nowhere. */
const SHEET = /^\/course\/\d+$/;
/** How long a weak network may hold back a page that has a saved copy. */
const PAGE_WAIT_MS = 2500;
/** Once it has, the next pages are not held back as long, until an answer comes. */
const STALLED_WAIT_MS = 500, STALLED_FOR_MS = 15_000;
let stalledAt = 0;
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
	// Asked for at launch, for this very request.
	const early = isDataOf(url.href, '/') ? launchData.take(event.clientId) : undefined;
	const fresh = early ? early.then((response) => (response ? save(event.request, response) : page(event.request))) : page(event.request, event.preloadResponse);
	const patience = Date.now() - stalledAt < STALLED_FOR_MS ? STALLED_WAIT_MS : PAGE_WAIT_MS;
	const stalled = setTimeout(() => (stalledAt = Date.now()), PAGE_WAIT_MS);
	const answer = () => orSavedCopy(event.request, fresh, saved, patience, async (page, date) => (await sw.clients.get(event.clientId))?.postMessage({ page, date }));
	// A late answer is still kept for next time.
	event.waitUntil(fresh.then(() => (stalledAt = 0)).catch(() => {}).finally(() => clearTimeout(stalled)));
	if (event.request.mode !== 'navigate' || url.pathname !== '/') return event.respondWith(answer());
	event.respondWith(launch().then((saved) => {
		if (!saved) return answer();
		// Today's data is asked for while the saved screen opens, not once its scripts have run.
		launchData.keep(event.resultingClientId, fetch('/__data.json').then((response) => (response.ok ? response : null)).catch(() => null));
		return saved;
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
/** Beyond this, the data asked for at launch is too old for the page that comes for it. */
const LAUNCH_DATA_MS = 15_000;
const launchData = earlyAnswer<Promise<Response | null>>(LAUNCH_DATA_MS);

/**
 * The app opens on its last Today screen, without waiting for the network. The page keeps the
 * content hidden until its own request brings today's: see `data-saved` in Today.
 */
async function launch(): Promise<Response | undefined> {
	if (Date.now() - launchedAt < RETRY_MS) return;
	const copy = await saved('/');
	if (!copy || !isOurs(await copy.clone().text())) return;
	launchedAt = Date.now();
	return changed(copy, '<html data-saved ');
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

const saved = (address: string) => caches.match(address, { cacheName: PAGES });

/** From the network, and kept for when there is none. */
async function page(request: Request, preloaded?: Promise<Response | undefined>): Promise<Response> {
	return save(request, (await preloaded) ?? (await fetch(request)));
}

async function save(request: Request, response: Response): Promise<Response> {
	await keep(request, response);
	return response;
}
