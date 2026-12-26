import { expect, it } from 'vitest';
import { screenMatrix, screenRefs } from '#lib/map/fog.js';

it('reads the geographic positions of three screen corners', () => {
	const seen: [number, number][] = [];
	const refs = screenRefs((x, y) => {
		seen.push([x, y]);
		return [7 + x / 1000, 48 + y / 1000];
	});
	expect(seen).toEqual([[0, 0], [1, 0], [0, 1]]);
	expect(refs).toEqual([[7, 48], [7.001, 48], [7, 48.001]]);
});

it('leaves points where they are when the map has not moved', () => {
	const project = (lon: number, lat: number): [number, number] => [(lon - 7) * 1000, (lat - 48) * 1000];
	const refs = screenRefs((x, y) => [7 + x / 1000, 48 + y / 1000]);
	const [a, b, c, d, e, f] = screenMatrix(refs, project);
	expect(a).toBeCloseTo(1);
	expect(b).toBeCloseTo(0);
	expect(c).toBeCloseTo(0);
	expect(d).toBeCloseTo(1);
	expect(e).toBeCloseTo(0);
	expect(f).toBeCloseTo(0);
});

it('moves points by the drag, without scaling them', () => {
	// The map was dragged 30 px right and 20 px down: everything moved with it.
	const refs = screenRefs((x, y) => [7 + x / 1000, 48 + y / 1000]);
	const [a, b, c, d, e, f] = screenMatrix(refs, (lon, lat) => [(lon - 7) * 1000 + 30, (lat - 48) * 1000 + 20]);
	expect(a).toBeCloseTo(1);
	expect(b).toBeCloseTo(0);
	expect(c).toBeCloseTo(0);
	expect(d).toBeCloseTo(1);
	expect(e).toBeCloseTo(30);
	expect(f).toBeCloseTo(20);
});

it('scales points around the middle when the map zoomed in', () => {
	// Zoomed in twice as close: distances from the centre double.
	const refs = screenRefs((x, y) => [7 + x / 1000, 48 + y / 1000]);
	const [a, b, c, d, e, f] = screenMatrix(refs, (lon, lat) => [(lon - 7) * 2000 - 500, (lat - 48) * 2000 - 400]);
	expect(a).toBeCloseTo(2);
	expect(b).toBeCloseTo(0);
	expect(c).toBeCloseTo(0);
	expect(d).toBeCloseTo(2);
	// A point that was at screen (0, 0) is now at (-500, -400).
	expect(e).toBeCloseTo(-500);
	expect(f).toBeCloseTo(-400);
	// A point that was at screen (250, 200) is now at (0, 0): 2 * 250 - 500, 2 * 200 - 400.
	expect(a * 250 + c * 200 + e).toBeCloseTo(0);
	expect(b * 250 + d * 200 + f).toBeCloseTo(0);
});

it('combines a drag and a zoom', () => {
	const refs = screenRefs((x, y) => [7 + x / 1000, 48 + y / 1000]);
	const [a, b, c, d, e, f] = screenMatrix(refs, (lon, lat) => [(lon - 7) * 3000 + 100, (lat - 48) * 3000 + 200]);
	expect(a).toBeCloseTo(3);
	expect(b).toBeCloseTo(0);
	expect(c).toBeCloseTo(0);
	expect(d).toBeCloseTo(3);
	expect(e).toBeCloseTo(100);
	expect(f).toBeCloseTo(200);
});
