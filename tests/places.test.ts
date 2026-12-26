import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { all, resetForTests } from '#lib/server/db.js';
import { findPlaces } from '#lib/server/places.js';

// A vector tile written by hand: just enough to read one back.
const bytes = (...parts: (number | number[])[]) => parts.flat();
const block = (field: number, content: number[]) => bytes(field * 8 + 2, content.length, content);
const str = (field: number, text: string) => block(field, [...new TextEncoder().encode(text)]);
function tile(layer: string, props: Record<string, string | number>, type = 1, geometry = [9, 128, 32, 128, 32]) {
	const keys = Object.keys(props);
	const feature = bytes(block(2, keys.flatMap((_, i) => [i, i])), 3 * 8, type, block(4, geometry));
	return new Uint8Array(block(3, bytes(str(1, layer), block(2, feature), keys.flatMap((k) => str(3, k)),
		Object.values(props).flatMap((v) => block(4, typeof v === 'string' ? str(1, v) : [4 * 8, v])), 5 * 8, 128, 32)));
}

let clock = Date.now();
const LINES: [number, number][][] = [[[6.9, 48.05], [7.5, 48.05], [8.1, 48.05]]];

beforeEach(() => {
	// A day passes between tests, so a retry wait from one never delays the next.
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime((clock += 86_400_000));
	resetForTests();
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

it('skips a square that does not exist and goes on with the batch', async () => {
	const requested: string[] = [];
	vi.stubGlobal('fetch', async (input: string) => {
		const url = new URL(input);
		if (url.host === 'tiles.openfreemap.org') return Response.json({ tiles: ['https://tiles.example/{z}/{x}/{y}.pbf'] });
		requested.push(url.pathname);
		// The first square always fails; the others answer a valid tile.
		if (requested.length === 1) return new Response('no', { status: 404 });
		return new Response(tile('mountain_peak', { name: 'Mont Gris', class: 'peak', ele: 90 }));
	});
	await findPlaces(LINES);
	// The first square failed, but the batch went on: later squares were fetched and saved.
	expect(requested.length).toBeGreaterThan(1);
	expect(all<{ tile: string }>('select tile from place_tile').length).toBe(requested.length - 1);
});

it('skips a square that cannot be parsed and goes on with the batch', async () => {
	const requested: string[] = [];
	vi.stubGlobal('fetch', async (input: string) => {
		const url = new URL(input);
		if (url.host === 'tiles.openfreemap.org') return Response.json({ tiles: ['https://tiles.example/{z}/{x}/{y}.pbf'] });
		requested.push(url.pathname);
		// The first square answers garbage; the others answer a valid tile.
		if (requested.length === 1) return new Response(new Uint8Array([1, 2, 3]));
		return new Response(tile('mountain_peak', { name: 'Mont Gris', class: 'peak', ele: 90 }));
	});
	await findPlaces(LINES);
	expect(requested.length).toBeGreaterThan(1);
	expect(all<{ tile: string }>('select tile from place_tile').length).toBe(requested.length - 1);
});

it('leaves a bad square alone for a day', async () => {
	let requests = 0;
	vi.stubGlobal('fetch', async (input: string) => {
		if (new URL(input).host === 'tiles.openfreemap.org') return Response.json({ tiles: ['https://tiles.example/{z}/{x}/{y}.pbf'] });
		requests++;
		return new Response('no', { status: 404 });
	});
	await findPlaces(LINES);
	const first = requests;
	expect(first).toBeGreaterThan(1);
	await findPlaces(LINES);
	expect(requests).toBe(first);
	vi.setSystemTime((clock += 86_400_001));
	await findPlaces(LINES);
	expect(requests).toBe(2 * first);
});

it.each([429, 503])('stops the batch when the service answers %i, so it is not hammered', async (status) => {
	const requested: string[] = [];
	vi.stubGlobal('fetch', async (input: string) => {
		const url = new URL(input);
		if (url.host === 'tiles.openfreemap.org') return Response.json({ tiles: ['https://tiles.example/{z}/{x}/{y}.pbf'] });
		requested.push(url.pathname);
		return new Response('down', { status });
	});
	await findPlaces(LINES);
	// The first square failed: the batch stopped right there, nothing was saved.
	expect(requested.length).toBe(1);
	expect(all<{ tile: string }>('select tile from place_tile').length).toBe(0);
});

it('stops the batch when the network fails', async () => {
	const requested: string[] = [];
	vi.stubGlobal('fetch', async (input: string) => {
		const url = new URL(input);
		if (url.host === 'tiles.openfreemap.org') return Response.json({ tiles: ['https://tiles.example/{z}/{x}/{y}.pbf'] });
		requested.push(url.pathname);
		throw new TypeError('fetch failed');
	});
	await findPlaces(LINES);
	expect(requested.length).toBe(1);
	expect(all<{ tile: string }>('select tile from place_tile').length).toBe(0);
});
