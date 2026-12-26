import { expect, it } from 'vitest';
import { defaultFigures, figuresOf } from '#lib/share/figures.js';
import { hiddenNear, withoutEnds, withoutPlaces } from '#lib/share/privacy.js';
import { photoDecodeSize } from '#lib/share/story.js';
import type { LinePoint } from '#lib/types.js';

const M = 111_200;
const away = (p: LinePoint, [lon, lat]: LinePoint) => Math.hypot((p[0] - lon) * Math.cos((48 * Math.PI) / 180), p[1] - lat) * M;
/** Due north, `metres` long, with a point only where it turns. */
const north = (metres: number): LinePoint => [7, 48 + metres / M, metres];

it('hides both ends of a route, even between two distant points', () => {
	const line = [north(0), north(5000)];
	const parts = withoutEnds(line);
	expect(parts).toHaveLength(1);
	for (const point of parts[0]) for (const end of line) expect(away(point, end)).toBeGreaterThan(125);
	expect(parts[0].at(-1)![2] - parts[0][0][2]).toBeGreaterThan(4200);
});
it('hides the start when the route passes by it again', () => {
	const back: LinePoint = [7, 48 - 2000 / M, 8000];
	const parts = withoutEnds([north(0), north(3000), back]);
	expect(parts).toHaveLength(2);
	for (const point of parts.flat()) expect(away(point, north(0))).toBeGreaterThan(125);
});
it('hides every start of the map on every path, not only on the one that leaves from it', () => {
	const home = north(3000), line = [north(0), north(6000)];
	const parts = withoutPlaces(line, [home, [9, 40]]);
	expect(parts).toHaveLength(2);
	for (const point of parts.flat()) expect(away(point, home)).toBeGreaterThan(125);
	expect(hiddenNear([home])(home)).toBe(true);
	expect(hiddenNear([home])(north(0))).toBe(false);
});
it('shows nothing of an outing that stays around its start', () => {
	expect(withoutEnds([north(0), north(100), [7, 48, 200]])).toEqual([]);
});
it('shows the climbing on hills, the pace on the flat, and heart rate only on request', () => {
	const run = { sport: 'running', distance_m: 10_000, duration_s: 3600, gain_m: 30, speed: 2.78, hr: 150 };
	expect(defaultFigures(run)).toEqual(['distance', 'duration', 'pace']);
	expect(defaultFigures({ ...run, gain_m: 300 })).toEqual(['distance', 'duration', 'gain']);
	expect(figuresOf(run).map((f) => f.key)).toContain('hr');
	expect(figuresOf({ sport: 'strength_training', distance_m: null, duration_s: 1500, gain_m: null, speed: 0, hr: null }).map((f) => f.key)).toEqual(['duration']);
});
it('decodes a photo at the size the canvas needs, not its full size', () => {
	// A 48 MP photo: 183 MB decoded, where the canvas needs 8 MB.
	expect(photoDecodeSize(8000, 6000)).toEqual({ width: 2560, height: 1920 });
	// A tall photo keeps its room to pan vertically.
	expect(photoDecodeSize(3000, 8000)).toEqual({ width: 1080, height: 2880 });
	// A small photo is not upscaled.
	expect(photoDecodeSize(800, 600)).toEqual({ width: 800, height: 600 });
	// One that already fits keeps its size.
	expect(photoDecodeSize(2560, 1920)).toEqual({ width: 2560, height: 1920 });
});
