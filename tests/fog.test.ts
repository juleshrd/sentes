import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { flatMap, type Pixel } from '#lib/map/fog.js';
import { mercatorY, projection } from '#lib/route.js';

/** The points a path was made of: there is no canvas here. */
class Path {
	points: Pixel[] = [];
	moveTo(x: number, y: number) { this.points.push([x, y]); }
	lineTo(x: number, y: number) { this.points.push([x, y]); }
}
beforeEach(() => void vi.stubGlobal('Path2D', Path));
afterEach(() => void vi.unstubAllGlobals());

const HOME: [number, number][] = [[3.05, 50.63], [3.061, 50.641], [3.04, 50.6]];
const AWAY: [number, number][] = [[6.86, 45.92], [6.9, 45.8]];
/** Where a map centred on a place would show another, like MapLibre does. */
const map = ([lon0, lat0]: [number, number], zoom: number) => {
	const scale = (512 * 2 ** zoom) / 360;
	return ([lon, lat]: readonly [number, number, ...unknown[]]): Pixel => [195 + (lon - lon0) * scale, 400 + (mercatorY(lat0) - mercatorY(lat)) * scale];
};
function gap(place: (position: readonly [number, number, ...unknown[]]) => Pixel) {
	const flat = flatMap(HOME[0]);
	const [a, b, c, d, e, f] = flat.matrix(place);
	const drawn = (flat.pathOf([HOME, AWAY]) as unknown as Path).points.map(([x, y]) => [a * x + c * y + e, b * x + d * y + f]);
	return Math.max(...[...HOME, ...AWAY].map(place).map(([x, y], i) => Math.hypot(x - drawn[i][0], y - drawn[i][1])));
}

it.each([
	['at home', HOME[0], 12],
	['dragged and closer', HOME[1], 17],
	['far from where the paths start', AWAY[0], 16],
	['on the whole country', AWAY[1], 4]
] as [string, [number, number], number][])('puts paths built once where the map shows them: %s', (_, centre, zoom) => {
	expect(gap(map(centre, zoom))).toBeLessThan(0.01);
});

it('does so without a map, where positions are rounded', () => {
	expect(gap(projection(HOME.map(([lon, lat]) => [lon, lat, 0]), 390, 700, 40))).toBeLessThan(0.2);
});
