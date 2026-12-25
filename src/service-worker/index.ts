/** Keeps the app's files, and the last version of each page seen, for when there is no network. */
import { version } from '$app/env';
import { immutable, assets } from '$app/manifest';

const sw = globalThis.self as unknown as ServiceWorkerGlobalScope;
const FILES = `files-${version}`;
const PAGES = 'pages';
// The map library is heavy: it is kept from the first map opened, not from the installation.
const known = new Set([...immutable, ...assets].map((f) => f.path as string).filter((p) => !/maplibre/.test(p)));
/** Never kept: sign-in, machine endpoints and downloads. */
const PRIVATE = /^\/(connexion|accueil|oauth|mcp|skills|sante|reglages|\.well-known)(\/|$)|\/gpx$/;
/** Fetched on installation, so that the main screens open without a network even if never visited. */
const SHELL = ['/', '/plan', '/forme', '/course'];

sw.addEventListener('install', (event) => {
	event.waitUntil(
		caches.open(FILES)
			.then((cache) => cache.addAll([...known]))
			.then(() => Promise.all(SHELL.map((path) => fetch(path).then((response) => keep(path, response)).catch(() => {}))))
			.then(() => sw.skipWaiting())
	);
});

sw.addEventListener('activate', (event) => {
	event.waitUntil(
		caches.keys()
			.then((keys) => Promise.all(keys.filter((k) => k !== FILES && k !== PAGES).map((k) => caches.delete(k))))
			// The network answer starts while the worker wakes up, not after it.
			.then(() => sw.registration.navigationPreload.enable().catch(() => {}))
			.then(() => sw.clients.claim())
	);
});

sw.addEventListener('fetch', (event) => {
	const url = new URL(event.request.url);
	if (event.request.method !== 'GET' || url.origin !== sw.location.origin || PRIVATE.test(url.pathname)) return;
	event.respondWith(known.has(url.pathname) ? file(event.request) : page(event.request, event.preloadResponse));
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

/** Signed out, a page answers with the sign-in screen: that one must not take its place. */
async function keep(request: Request | string, response: Response) {
	if (response.ok && !response.redirected) await (await caches.open(PAGES)).put(request, response.clone());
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
