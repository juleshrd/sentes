import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isProtectedPage, markSaved, pagesToDrop, savedCopy, staleMapPaths, type PageCache } from '#lib/service-worker.js';

const SHELL = ['/', '/plan', '/forme', '/course'];
const SHEET = /^\/course\/\d+$/;
const at = (path: string) => `https://sentes.example${path}`;

describe('protected pages', () => {
	it.each(['/', '/plan', '/forme', '/course', '/course/12', '/__data.json', '/plan/__data.json', '/course/12/__data.json', '/plan/__data.json?x-sveltekit-invalidated=01'])(
		'keeps %s', (path) => expect(isProtectedPage(at(path), SHELL, SHEET)).toBe(true));
	it.each(['/seances', '/course/temps', '/course/12x', '/activite/5', '/carte', '/plan?semaine=2030-01-07', '/plan/__data.json?semaine=2030-01-07', '/activite/5/__data.json'])(
		'does not protect %s', (path) => expect(isProtectedPage(at(path), SHELL, SHEET)).toBe(false));
});

describe('trimming saved pages', () => {
	const others = (n: number) => Array.from({ length: n }, (_, i) => at(`/activite/${i}`));
	it('drops nothing while the cache is under the limit', () => {
		expect(pagesToDrop(['/', '/plan', '/seances', '/activite/1', '/course/4'].map(at), SHELL, SHEET, 50)).toEqual([]);
	});
	it('drops the oldest others first, and never a tab or a race sheet', () => {
		const saved = [...[...SHELL, '/plan/__data.json', '/course/7'].map(at), ...others(52)];
		expect(pagesToDrop(saved, SHELL, SHEET, 50)).toEqual([at('/activite/0'), at('/activite/1')]);
	});
	it('tells apart two addresses of one screen', () => {
		const saved = [at('/carte?sortie=1'), ...others(49), at('/carte?sortie=2')];
		expect(pagesToDrop(saved, SHELL, SHEET, 50)).toEqual([at('/carte?sortie=1')]);
	});
});

describe('stale map library files', () => {
	it('drops the files no longer in the manifest', () => {
		const current = new Set(['/_app/immutable/assets/maplibre-gl.new.mjs', '/_app/immutable/assets/maplibre-gl.new.css']);
		const cached = ['/_app/immutable/assets/maplibre-gl.old.mjs', '/_app/immutable/assets/maplibre-gl.new.mjs'];
		expect(staleMapPaths(cached, current)).toEqual(['/_app/immutable/assets/maplibre-gl.old.mjs']);
	});
	it('keeps everything when the cache matches the manifest', () => {
		const current = new Set(['/_app/immutable/assets/maplibre-gl.mjs']);
		expect(staleMapPaths([...current], current)).toEqual([]);
	});
	it('empties the cache when the manifest has no map library', () => {
		expect(staleMapPaths(['/_app/immutable/assets/maplibre-gl.mjs'], new Set())).toEqual(['/_app/immutable/assets/maplibre-gl.mjs']);
	});
});

describe('markSaved', () => {
	it('adds the data-saved attribute to the html tag', () => {
		expect(markSaved('<html lang="fr"><body></body></html>')).toBe('<html data-saved lang="fr"><body></body></html>');
	});
	it('leaves HTML whose html tag has no attribute untouched', () => {
		expect(markSaved('<html><body></body></html>')).toBe('<html><body></body></html>');
	});
});

describe('savedCopy', () => {
	const WAIT_MS = 2500;
	const SAVED_HTML = '<html lang="fr"><body>Saved</body></html>';
	const FRESH_HTML = '<html lang="fr"><body>Fresh</body></html>';

	const htmlResponse = (body: string) => new Response(body, { headers: { 'content-type': 'text/html' } });
	const cacheWith = (response: Response | undefined): PageCache => ({ match: () => Promise.resolve(response) });
	const delayed = (response: Response, ms: number) => new Promise<Response>((resolve) => setTimeout(() => resolve(response), ms));

	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it('serves the marked saved copy when the network is too slow', async () => {
		const promise = savedCopy('/plan', delayed(htmlResponse(FRESH_HTML), 5000), cacheWith(htmlResponse(SAVED_HTML)), WAIT_MS);
		await vi.advanceTimersByTimeAsync(WAIT_MS);
		const text = await (await promise).text();
		expect(text).toBe('<html data-saved lang="fr"><body>Saved</body></html>');
	});

	it('serves the network answer when it comes before the wait ends', async () => {
		const promise = savedCopy('/plan', delayed(htmlResponse(FRESH_HTML), 100), cacheWith(htmlResponse(SAVED_HTML)), WAIT_MS);
		await vi.advanceTimersByTimeAsync(100);
		const text = await (await promise).text();
		expect(text).toBe(FRESH_HTML);
	});

	it('keeps waiting for the network when the page has no saved copy', async () => {
		const promise = savedCopy('/plan', delayed(htmlResponse(FRESH_HTML), 5000), cacheWith(undefined), WAIT_MS);
		await vi.advanceTimersByTimeAsync(WAIT_MS);
		await vi.advanceTimersByTimeAsync(5000);
		const text = await (await promise).text();
		expect(text).toBe(FRESH_HTML);
	});

	it('serves a saved JSON copy without marking it', async () => {
		const json = new Response('{"data":"saved"}', { headers: { 'content-type': 'application/json' } });
		const promise = savedCopy('/plan/__data.json', delayed(htmlResponse(FRESH_HTML), 5000), cacheWith(json), WAIT_MS);
		await vi.advanceTimersByTimeAsync(WAIT_MS);
		const result = await promise;
		expect(await result.text()).toBe('{"data":"saved"}');
		expect(result.headers.get('content-type')).toBe('application/json');
	});

	it('propagates a fast network error when there is no saved copy', async () => {
		const fresh = Promise.reject(new Error('Network failed'));
		await expect(savedCopy('/plan', fresh, cacheWith(undefined), WAIT_MS)).rejects.toThrow('Network failed');
	});
});
