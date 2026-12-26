/** Keeps the app's files, and the last version of each page seen, for when there is no network. */
import { version } from '$app/env';
import { immutable, assets } from '$app/manifest';

const sw = globalThis.self as unknown as ServiceWorkerGlobalScope;
const FILES = `files-${version}`;
const PAGES = 'pages';
/** Files of earlier versions that saved pages still ask for. */
const EARLIER = 'files-earlier';
// The map library is heavy: it is kept from the first map opened, not from the installation.
// The manifest gives paths without the first slash: without it, no address would ever match.
const known = new Set([...immutable, ...assets].map((f) => `/${(f.path as string).replace(/^\//, '')}`).filter((p) => !/maplibre/.test(p)));
/** Never kept: sign-in, machine endpoints and downloads. */
const PRIVATE = /^\/(connexion|accueil|oauth|mcp|skills|sante|reglages|\.well-known)(\/|$)|\/gpx$/;
/** Fetched on installation, so that the main screens open without a network even if never visited. */
const SHELL = ['/', '/plan', '/forme', '/course'];
/** A race sheet is read in the middle of nowhere: a weak network must not hold it back. */
const SHEET = /^\/course\/\d+$/;
const SHEET_WAIT_MS = 2500;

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
			.then((keys) => Promise.all(keys.filter((k) => k !== FILES && k !== PAGES && k !== EARLIER).map((k) => caches.delete(k))))
			// The network answer starts while the worker wakes up, not after it.
			.then(() => sw.registration.navigationPreload.enable().catch(() => {}))
			.then(() => sw.clients.claim())
	);
});

sw.addEventListener('fetch', (event) => {
	const url = new URL(event.request.url);
	if (event.request.method !== 'GET' || url.origin !== sw.location.origin || PRIVATE.test(url.pathname)) return;
	if (known.has(url.pathname)) return event.respondWith(file(event.request));
	if (url.pathname.startsWith('/_app/immutable/')) return event.respondWith(caches.match(event.request).then((saved) => saved ?? page(event.request)));
	const fresh = page(event.request, event.preloadResponse);
	if (event.request.mode === 'navigate' && SHEET.test(url.pathname)) {
		event.waitUntil(fresh.catch(() => {}));
		return event.respondWith(sheet(url.pathname, fresh));
	}
	if (event.request.mode !== 'navigate' || url.pathname !== '/') return event.respondWith(fresh);
	event.waitUntil(fresh.catch(() => {}));
	event.respondWith(launch().then((saved) => saved ?? fresh));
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

/** A saved page that led straight back here did not work out: the next one comes from the network. */
const RETRY_MS = 10_000;
let launchedAt = 0;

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
		const files = [...new Set(filesOf(await saved.text()))].filter((path) => !known.has(path));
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
	await (await caches.open(PAGES)).put(request, copy);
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
