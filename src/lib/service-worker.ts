/** Decides what the offline caches keep and drop; the service worker applies it to the Cache API. */

/** A page and the data the app asks for to open it from another one count as the same: the router's own parameters are left out. */
export function pageOf(address: string): string {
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

/** Whether a full address asks for the data of a page, router parameters left out. */
export function isDataOf(address: string, page: string): boolean {
	return new URL(address).pathname.endsWith('/__data.json') && pageOf(address) === page;
}

/**
 * An answer asked for ahead of the page that will need it. It goes to that page only, once, and not after `maxAge`:
 * any later request must get new data.
 */
export function earlyAnswer<T>(maxAge: number) {
	let kept: { client: string; at: number; answer: T } | null = null;
	return {
		/** `client` is empty in browsers that do not say which page a navigation opens. */
		keep(client: string, answer: T, now = Date.now()) {
			kept = { client, at: now, answer };
		},
		take(client: string, now = Date.now()): T | undefined {
			if (!kept || (kept.client && kept.client !== client)) return;
			const { at, answer } = kept;
			kept = null;
			return now - at < maxAge ? answer : undefined;
		}
	};
}

const wait = (ms: number) => new Promise<undefined>((resolve) => setTimeout(resolve, ms));

/**
 * The network answer, or the saved copy once it fails or takes too long. A copy never passes for a fresh screen:
 * a whole page carries the date it was saved in `data-copy`, and `tell` gives that of the data asked for inside
 * the app, or no date when it is new. A page never saved keeps waiting for the network.
 */
export async function orSavedCopy(
	request: Pick<Request, 'url' | 'referrer'>, fresh: Promise<Response>, saved: (address: string) => Promise<Response | undefined>, waitMs: number, tell: (page: string, date?: string) => unknown
): Promise<Response> {
	const page = pageOf(request.url), forData = new URL(request.url).pathname.endsWith('/__data.json');
	let answer = await Promise.race([fresh.catch(() => null), wait(waitMs)]);
	if (answer === undefined && forData) {
		// The screen already shown is worth as much as its copy: a refresh waits. Unsure, Today is never given old data.
		if (request.referrer ? pageOf(request.referrer) === page : page === '/') answer = await fresh.catch(() => null);
		// Today has its own rule for old content, in its launch screen: going there opens it.
		else if (page === '/') return Response.error();
	}
	if (answer) {
		if (forData) void tell(page);
		return answer;
	}
	const copy = await saved(request.url);
	// Without its data, the app falls back on loading the whole page, which may have a copy.
	if (!copy) return answer === undefined && forData && (await saved(new URL(page, request.url).href)) ? Response.error() : fresh;
	const date = copy.headers.get('date') ?? '';
	if (copy.headers.get('content-type')?.includes('text/html')) return changed(copy, `<html data-copy="${date}" `);
	if (forData) await tell(page, date);
	return copy;
}

/** A saved page with something more on its first tag. */
export async function changed(page: Response, tag: string): Promise<Response> {
	const headers = new Headers(page.headers);
	headers.delete('content-encoding');
	headers.delete('content-length');
	return new Response((await page.text()).replace('<html ', tag), { headers });
}
