import { expect, it } from 'vitest';
import { bounds, pointAt, simplify, slice, svgPath } from '#lib/route.js';
import type { LinePoint } from '#lib/types.js';

const line: LinePoint[] = [[7, 48, 0], [7.01, 48, 744], [7.01, 48.01, 1856]];

it('keeps the bends and drops what is in line', () => {
	const straight = Array.from({ length: 50 }, (_, i): LinePoint => [7 + i / 5000, 48, i * 15]);
	expect(simplify(straight, 3)).toHaveLength(2);
	expect(simplify([...straight, [7.0098, 48.01, 1900] as LinePoint], 3)).toHaveLength(3);
});
it('keeps an out-and-back whole', () => {
	const back: LinePoint[] = [[7, 48, 0], [7.01, 48, 744], [7, 48, 1488]];
	expect(simplify(back, 3)).toEqual(back);
});
it('finds a place from a distance', () => {
	expect(pointAt(line, 372)[0]).toBeCloseTo(7.005);
	expect(pointAt(line, -5)).toEqual([7, 48]);
	expect(pointAt(line, 9999)).toEqual([7.01, 48.01]);
	expect(slice(line, 372, 1300)).toHaveLength(3);
});
it('fits the drawing in its box', () => {
	expect(bounds(line)).toEqual([7, 48, 7.01, 48.01]);
	const numbers = svgPath(line, 160, 110, 10).match(/[\d.]+/g)!.map(Number);
	expect(Math.min(...numbers)).toBeGreaterThanOrEqual(10);
	expect(Math.max(...numbers)).toBeLessThanOrEqual(150);
});
