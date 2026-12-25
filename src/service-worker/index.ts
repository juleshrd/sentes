import { version } from '$app/env';
import { immutable, assets } from '$app/manifest';
import { usesCache } from './policy.js';

const sw = globalThis.self as unknown as ServiceWorkerGlobalScope;
const FILES = `files-${version}`;
const known = new Set([...immutable, ...assets].map((f) => f.path as string).filter((p) => !/maplibre/.test(p)));

sw.addEventListener('install', (event) => {
	event.waitUntil(
		caches.open(FILES)
			.then((cache) => cache.addAll([...known]))
			.then(() => sw.skipWaiting())
	);
});

sw.addEventListener('activate', (event) => {
	event.waitUntil(
		caches.keys()
			.then((keys) => Promise.all(keys.filter((k) => k !== FILES).map((k) => caches.delete(k))))
			.then(() => sw.clients.claim())
	);
});

sw.addEventListener('fetch', (event) => {
	if (!usesCache(event.request, sw.location.origin, known)) return;
	event.respondWith(file(event.request));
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
