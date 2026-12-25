export function usesCache(request: Request, origin: string, known: ReadonlySet<string>): boolean {
	const url = new URL(request.url);
	return request.method === 'GET' && url.origin === origin && known.has(url.pathname);
}
