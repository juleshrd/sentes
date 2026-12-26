import { describe, expect, it } from 'vitest';
import { earlyAnswer, isDataOf, isProtectedPage, pagesToDrop, staleMapPaths } from '#lib/service-worker.js';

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
