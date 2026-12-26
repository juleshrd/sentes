/** Geometry of a route, shared by the server and the map. */
import type { LinePoint } from './types.js';

const RAD = Math.PI / 180;
const EARTH_M = 6_371_000;
/** Latitude on the map's vertical axis, in the same unit as a degree of longitude. */
export const mercatorY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) / RAD;

/** Metres between two positions. */
export function distanceBetween(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
	const h = Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lon - a.lon) * RAD) / 2) ** 2;
	return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Drops the points that stray less than `tolerance` metres from the line (Douglas-Peucker). */
export function simplify<T extends readonly [number, number, ...unknown[]]>(points: T[], tolerance: number): T[] {
	if (points.length < 3) return points;
	const scale = Math.cos(points[0][1] * RAD);
	const xy = points.map(([lon, lat]) => [lon * RAD * EARTH_M * scale, lat * RAD * EARTH_M]);
	const keep = new Uint8Array(points.length);
	keep[0] = keep[points.length - 1] = 1;
	const stack = [[0, points.length - 1]];
	while (stack.length) {
		const [from, to] = stack.pop()!;
		const [ax, ay] = xy[from];
		const dx = xy[to][0] - ax, dy = xy[to][1] - ay;
		const length = dx * dx + dy * dy;
		let far = 0, index = -1;
		for (let i = from + 1; i < to; i++) {
			const px = xy[i][0] - ax, py = xy[i][1] - ay;
			const t = length ? Math.min(1, Math.max(0, (px * dx + py * dy) / length)) : 0;
			const gap = Math.hypot(px - t * dx, py - t * dy);
			if (gap > far) [far, index] = [gap, i];
		}
		if (far > tolerance) {
			keep[index] = 1;
			stack.push([from, index], [index, to]);
		}
	}
	return points.filter((_, i) => keep[i]);
}

/** Where the runner was after `distance` metres. */
export function pointAt(line: LinePoint[], distance: number): [number, number] {
	let low = 0, high = line.length - 1;
	if (distance <= line[low][2]) return [line[low][0], line[low][1]];
	if (distance >= line[high][2]) return [line[high][0], line[high][1]];
	while (high - low > 1) {
		const middle = (low + high) >> 1;
		if (line[middle][2] <= distance) low = middle;
		else high = middle;
	}
	const [a, b] = [line[low], line[high]];
	const t = (distance - a[2]) / (b[2] - a[2] || 1);
	return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

export const slice = (line: LinePoint[], from: number, to: number): [number, number][] => [
	pointAt(line, from),
	...line.filter((p) => p[2] > from && p[2] < to).map((p): [number, number] => [p[0], p[1]]),
	pointAt(line, to)
];

/** [west, south, east, north] */
export function bounds(points: (readonly [number, number, ...unknown[]])[]): [number, number, number, number] {
	const box: [number, number, number, number] = [180, 90, -180, -90];
	for (const [lon, lat] of points) {
		box[0] = Math.min(box[0], lon);
		box[1] = Math.min(box[1], lat);
		box[2] = Math.max(box[2], lon);
		box[3] = Math.max(box[3], lat);
	}
	return box;
}

/** Project both the route and any recorded landmarks into the same box. */
export function projection(line: LinePoint[], width: number, height: number, padding: number) {
	const [west, south, east, north] = bounds(line);
	const top = mercatorY(north), bottom = mercatorY(south);
	const scale = Math.min((width - 2 * padding) / (east - west || 1e-9), (height - 2 * padding) / (top - bottom || 1e-9));
	const left = (width - (east - west) * scale) / 2, above = (height - (top - bottom) * scale) / 2;
	return ([lon, lat]: readonly [number, number, ...unknown[]]): [number, number] => [
		Number((left + (lon - west) * scale).toFixed(1)), Number((above + (top - mercatorY(lat)) * scale).toFixed(1))
	];
}

export function svgPath(line: LinePoint[], width: number, height: number, padding: number): string {
	const project = projection(line, width, height, padding);
	return `M${line.map(point => project(point).join(' ')).join('L')}`;
}

/** Whether to offer the French survey's map, which stops at the borders. */
export function isInFrance(line: LinePoint[]): boolean {
	const [west, south, east, north] = bounds(line);
	return west > -5.3 && east < 9.7 && south > 41.3 && north < 51.2;
}
