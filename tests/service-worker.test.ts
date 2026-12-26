import { describe, expect, it } from 'vitest';
import { isProtectedPage, pagesToDrop, staleMapPaths } from '#lib/service-worker.js';

const SHELL = ['/', '/plan', '/forme', '/course'];
const SHEET = /^\/course\/\d+$/;

describe('protected pages', () => {
	it('keeps the four tabs and the race sheets', () => {
		for (const path of ['/', '/plan', '/forme', '/course', '/course/12', '/course/3']) {
			expect(isProtectedPage(path, SHELL, SHEET)).toBe(true);
		}
	});
	it('does not protect other pages', () => {
		for (const path of ['/seances', '/course/temps', '/course/12x', '/activite/5', '/carte']) {
			expect(isProtectedPage(path, SHELL, SHEET)).toBe(false);
		}
	});
});

describe('trimming saved pages', () => {
	it('drops nothing while the cache is under the limit', () => {
		const paths = ['/', '/plan', '/seances', '/activite/1', '/course/4'];
		expect(pagesToDrop(paths, SHELL, SHEET, 50)).toEqual([]);
	});
	it('never drops a tab or a race sheet, even beyond the limit', () => {
		const others = Array.from({ length: 60 }, (_, i) => `/activite/${i}`);
		const paths = [...SHELL, '/course/7', ...others];
		const dropped = pagesToDrop(paths, SHELL, SHEET, 50);
		expect(dropped).not.toContain('/');
		expect(dropped).not.toContain('/plan');
		expect(dropped).not.toContain('/course');
		expect(dropped).not.toContain('/course/7');
	});
	it('drops the oldest others first, and keeps the last ones', () => {
		const paths = Array.from({ length: 55 }, (_, i) => `/page/${i}`);
		expect(pagesToDrop(paths, SHELL, SHEET, 50)).toEqual(['/page/0', '/page/1', '/page/2', '/page/3', '/page/4']);
	});
	it('counts only the unprotected pages against the limit', () => {
		const others = Array.from({ length: 52 }, (_, i) => `/activite/${i}`);
		const paths = [...SHELL, '/course/1', '/course/2', ...others];
		expect(pagesToDrop(paths, SHELL, SHEET, 50)).toEqual(['/activite/0', '/activite/1']);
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
