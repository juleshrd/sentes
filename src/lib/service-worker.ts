/** Decides what the offline caches keep and drop; the service worker applies it to the Cache API. */

/** A page and the data the app asks for to open it from another one count as the same: the router's own parameters are left out. */
function pageOf(address: string): string {
	const url = new URL(address);
	for (const name of [...url.searchParams.keys()]) if (name.startsWith('x-sveltekit-')) url.searchParams.delete(name);
	return (url.pathname.replace(/\/__data\.json$/, '') || '/') + url.search;
}

/** Always kept offline: the main tabs and the race sheets, read in the middle of nowhere. Another week of the plan is a page like any other. */
export function isProtectedPage(address: string, shell: string[], sheet: RegExp): boolean {
	const page = pageOf(address);
	return shell.includes(page) || sheet.test(page);
}

/**
 * The oldest pages to drop from the cache. Addresses are in the order they were saved; beyond the
 * protected ones, only the `max` latest others stay, so that the cache cannot grow without limit.
 */
export function pagesToDrop(addresses: string[], shell: string[], sheet: RegExp, max: number): string[] {
	const others = addresses.filter((address) => !isProtectedPage(address, shell, sheet));
	return others.slice(0, Math.max(0, others.length - max));
}

/** Cached map library files no longer in the version's manifest: they are dropped on activation. */
export function staleMapPaths(cached: string[], current: ReadonlySet<string>): string[] {
	return cached.filter((path) => !current.has(path));
}

/** Marks a saved HTML page so the runner can tell it did not come fresh from the network. */
export function markSaved(html: string): string {
	return html.replace('<html ', '<html data-saved ');
}

/** The saved pages cache, as the Cache API exposes it to the service worker. */
export type PageCache = {
	match: (request: RequestInfo | URL) => Promise<Response | undefined>;
};

/**
 * The saved copy when the network takes too long; the network answer when it comes first.
 * A page with no saved copy keeps waiting for the network, as before. HTML copies are marked
 * so an old screen never passes for a fresh one. The late answer is saved by the caller.
 */
export async function savedCopy(request: RequestInfo, fresh: Promise<Response>, pages: PageCache, waitMs: number): Promise<Response> {
	const slow = new Promise<undefined>((resolve) => setTimeout(resolve, waitMs));
	const result = await Promise.race([fresh, slow]);
	if (result) return result;
	const copy = await pages.match(request);
	if (!copy) return fresh;
	if (!copy.headers.get('content-type')?.includes('text/html')) return copy;
	const headers = new Headers(copy.headers);
	headers.delete('content-encoding');
	headers.delete('content-length');
	return new Response(markSaved(await copy.text()), { headers });
}
