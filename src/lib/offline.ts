/** Asks for pages once, so that the service worker keeps them, and tells whether they are all there. */
export async function keepOffline(paths: string[]): Promise<boolean> {
	if (!paths.length || !('serviceWorker' in navigator)) return false;
	try {
		// On the very first visit, the worker is not in charge yet.
		await navigator.serviceWorker.ready;
		if (!navigator.serviceWorker.controller) return false;
		await Promise.all(paths.map((path) => fetch(path).catch(() => {})));
		return (await Promise.all(paths.map((path) => caches.match(path, { cacheName: 'pages' })))).every(Boolean);
	} catch {
		return false;
	}
}
