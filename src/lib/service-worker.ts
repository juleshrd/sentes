/** Decides what the offline caches keep and drop; the service worker applies it to the Cache API. */

/** Pages always kept offline: the main tabs and the race sheets, read in the middle of nowhere. */
export function isProtectedPage(path: string, shell: string[], sheet: RegExp): boolean {
	return shell.includes(path) || sheet.test(path);
}

/**
 * The oldest pages to drop from the cache. Paths are in the order they were saved; beyond the
 * protected ones, only the `max` latest others stay, so that the cache cannot grow without limit.
 */
export function pagesToDrop(paths: string[], shell: string[], sheet: RegExp, max: number): string[] {
	const others = paths.filter((path) => !isProtectedPage(path, shell, sheet));
	return others.slice(0, Math.max(0, others.length - max));
}

/** Cached map library files no longer in the version's manifest: they are dropped on activation. */
export function staleMapPaths(cached: string[], current: ReadonlySet<string>): string[] {
	return cached.filter((path) => !current.has(path));
}
