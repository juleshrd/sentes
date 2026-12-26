import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { changed, earlyAnswer, isDataOf, isProtectedPage, orSavedCopy, pagesToDrop, staleMapPaths } from '#lib/service-worker.js';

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

describe('launch data prefetch matching', () => {
	it.each(['/__data.json', '/__data.json?x-sveltekit-invalidated=01'])('matches the data of / for %s', (path) => {
		expect(isDataOf(at(path), '/')).toBe(true);
	});
	it.each(['/plan/__data.json', '/course/12/__data.json', '/', '/plan', '/__data.json?semaine=2030-01-07'])(
		'does not match the data of / for %s', (path) => expect(isDataOf(at(path), '/')).toBe(false));
	it('matches the data of another page', () => {
		expect(isDataOf(at('/plan/__data.json'), '/plan')).toBe(true);
		expect(isDataOf(at('/plan/__data.json?x-sveltekit-invalidated=01'), '/plan')).toBe(true);
	});
});

describe('an answer asked for ahead of its page', () => {
	it('serves the page it was asked for, once', () => {
		const early = earlyAnswer<string>(1000);
		early.keep('launch', 'data', 0);
		expect(early.take('launch', 500)).toBe('data');
		expect(early.take('launch', 500)).toBeUndefined();
	});
	it('is not given to another window, and stays for its own', () => {
		const early = earlyAnswer<string>(1000);
		early.keep('launch', 'data', 0);
		expect(early.take('other', 500)).toBeUndefined();
		expect(early.take('launch', 500)).toBe('data');
	});
	it('is dropped once too old', () => {
		const early = earlyAnswer<string>(1000);
		early.keep('launch', 'data', 0);
		expect(early.take('launch', 1000)).toBeUndefined();
		expect(early.take('launch', 10)).toBeUndefined();
	});
	it('is replaced by the one of the next launch', () => {
		const early = earlyAnswer<string>(1000);
		early.keep('first', 'old', 0);
		early.keep('second', 'new', 10);
		expect(early.take('second', 20)).toBe('new');
	});
	it('still works where the browser does not name the page a navigation opens', () => {
		const early = earlyAnswer<string>(1000);
		early.keep('', 'data', 0);
		expect(early.take('launch', 500)).toBe('data');
	});
});

describe('a weak network', () => {
	const DATE = 'Fri, 25 Dec 2026 20:00:00 GMT';
	const html = (text: string) => new Response(`<html lang="fr">${text}</html>`, { headers: { 'content-type': 'text/html', date: DATE } });
	const json = (text: string) => new Response(text, { headers: { 'content-type': 'application/json', date: DATE } });
	const later = (response: Response, ms: number) => new Promise<Response>((resolve) => setTimeout(() => resolve(response), ms));
	const tell = vi.fn();
	/** What the page gets, or `waiting` when nothing has come after 4 seconds. */
	async function ask(path: string, fresh: Promise<Response>, copies: Record<string, Response> = {}, from = '/plan') {
		fresh.catch(() => {});
		const answer = orSavedCopy({ url: at(path), referrer: from && at(from) }, fresh, async (address) => copies[address.replace(at(''), '')], 2500, tell);
		answer.catch(() => {});
		await vi.advanceTimersByTimeAsync(2500);
		const response = await Promise.race([answer, later(new Response('waiting'), 1500), vi.advanceTimersByTimeAsync(1500).then(() => new Promise<never>(() => {}))]);
		return response.type === 'error' ? 'error' : response.text();
	}
	const form = () => ({ '/forme': html('old'), '/forme/__data.json': json('old') });

	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => {
		vi.useRealTimers();
		tell.mockClear();
	});

	it('opens the copy past the wait, with its date', async () => {
		expect(await ask('/forme', later(html('new'), 60_000), form())).toBe(`<html data-copy="${DATE}" lang="fr">old</html>`);
		expect(await ask('/forme/__data.json?x-sveltekit-invalidated=01', later(json('new'), 60_000), { '/forme/__data.json?x-sveltekit-invalidated=01': json('old') })).toBe('old');
		expect(tell).toHaveBeenCalledExactlyOnceWith('/forme', DATE);
	});
	it('names a screen with its own parameters', async () => {
		await ask('/plan/__data.json?semaine=2030-01-07&x-sveltekit-invalidated=01', later(json('new'), 60_000), { '/plan/__data.json?semaine=2030-01-07&x-sveltekit-invalidated=01': json('old') });
		expect(tell).toHaveBeenCalledExactlyOnceWith('/plan?semaine=2030-01-07', DATE);
	});
	it('leaves a quick answer as it is, and says it is new', async () => {
		expect(await ask('/forme', later(html('new'), 100), form())).toBe('<html lang="fr">new</html>');
		expect(await ask('/forme/__data.json', later(json('new'), 100), form())).toBe('new');
		expect(tell.mock.calls).toEqual([['/forme']]);
	});
	it('opens the copy when the request fails, also with its date', async () => {
		expect(await ask('/forme', Promise.reject(new Error()), form())).toContain(`data-copy="${DATE}"`);
		expect(await ask('/forme/__data.json', Promise.reject(new Error()), form())).toBe('old');
		expect(tell).toHaveBeenCalledExactlyOnceWith('/forme', DATE);
	});
	it('keeps waiting for a page never saved', async () => {
		expect(await ask('/forme', later(html('new'), 60_000))).toBe('waiting');
		expect(await ask('/forme/__data.json', later(json('new'), 60_000))).toBe('waiting');
	});
	it('has the app load the whole page when only that one is saved', async () => {
		expect(await ask('/forme/__data.json', later(json('new'), 60_000), { '/forme': html('old') })).toBe('error');
	});
	it('never refreshes Today with old data while the network may still answer', async () => {
		const copies = { '/': html('old'), '/__data.json': json('old') };
		expect(await ask('/__data.json', later(json('new'), 60_000), copies, '/')).toBe('waiting');
		expect(await ask('/__data.json', later(json('new'), 60_000), copies, '')).toBe('waiting');
		// The whole page, only asked for here when the launch screen cannot open, carries its date.
		expect(await ask('/', later(html('new'), 60_000), copies)).toContain(`data-copy="${DATE}"`);
	});
	it('lets a refresh wait, on the screen it is already on', async () => {
		expect(await ask('/forme/__data.json', later(json('new'), 60_000), form(), '/forme')).toBe('waiting');
		expect(await ask('/forme/__data.json', later(json('new'), 3000), form(), '/forme')).toBe('new');
		expect(await ask('/forme/__data.json', Promise.reject(new Error()), form(), '/forme')).toBe('old');
	});
	it('opens Today through its launch screen from another one', async () => {
		expect(await ask('/__data.json', later(json('new'), 60_000), { '/': html('old'), '/__data.json': json('old') }, '/plan')).toBe('error');
	});
});

describe('a saved page with a mark', () => {
	it('drops the headers that no longer fit its content', async () => {
		const page = await changed(new Response('<html lang="fr">', { headers: { 'content-length': '16', 'content-encoding': 'gzip', date: 'x' } }), '<html data-saved ');
		expect(await page.text()).toBe('<html data-saved lang="fr">');
		expect([...page.headers.keys()].sort()).toEqual(['content-type', 'date']);
	});
});
