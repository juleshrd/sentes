/** Hides where an outing starts and ends before its route is made public: often the runner's home. */
import { mercatorY } from '../route.js';
import type { LinePoint } from '../types.js';

const HIDDEN_M = 250;
/** The hidden circle is off-centre, or the middle of the gap would give the address away. */
const SHIFT_M = 120;
const METRES_PER_DEGREE = 111_200;

/** The same shift for every outing from one place: comparing stories must not reveal more. */
function shifted([lon, lat]: LinePoint): [number, number] {
	const cell = Math.round(lon * 100) * 73_856_093 ^ Math.round(lat * 100) * 19_349_663;
	const noise = (n: number) => { const v = Math.sin(cell * n) * 43_758.5453; return v - Math.floor(v); };
	const angle = noise(1e-3) * 2 * Math.PI, metres = SHIFT_M * (0.4 + 0.6 * noise(7e-3));
	return [
		lon + (Math.cos(angle) * metres) / (METRES_PER_DEGREE * Math.cos((lat * Math.PI) / 180)),
		lat + (Math.sin(angle) * metres) / METRES_PER_DEGREE
	];
}

/** The parts of the route away from both ends, including where it passes by again. */
export function withoutEnds(line: LinePoint[]): LinePoint[][] {
	const centres = [shifted(line[0]), shifted(line.at(-1)!)];
	const scale = Math.cos((line[0][1] * Math.PI) / 180);
	const hidden = ([lon, lat]: LinePoint) => centres.some(([x, y]) =>
		Math.hypot((lon - x) * scale, lat - y) * METRES_PER_DEGREE < HIDDEN_M);
	const parts: LinePoint[][] = [[]];
	let previous: LinePoint | undefined;
	for (const point of line) {
		// The line is simplified: without steps in between, a long straight would cross the circle unseen.
		const steps = previous ? Math.max(1, Math.ceil((point[2] - previous[2]) / 20)) : 1;
		for (let i = 1; i <= steps; i++) {
			const t = i / steps;
			const at: LinePoint = previous && i < steps
				? [previous[0] + (point[0] - previous[0]) * t, previous[1] + (point[1] - previous[1]) * t, previous[2] + (point[2] - previous[2]) * t]
				: point;
			if (hidden(at)) { if (parts.at(-1)!.length) parts.push([]); }
			else parts.at(-1)!.push(at);
		}
		previous = point;
	}
	return parts.filter((part) => part.length > 1);
}

/** Pixels per degree and the middle of the route, for it to fill a box. */
export function frame(parts: LinePoint[][], width: number, height: number, most = Infinity) {
	const xs = parts.flat().map((p) => p[0]), ys = parts.flat().map((p) => mercatorY(p[1]));
	const [west, east, south, north] = [xs, ys].flatMap((v) => [v.reduce((a, b) => Math.min(a, b)), v.reduce((a, b) => Math.max(a, b))]);
	return { x: (west + east) / 2, y: (south + north) / 2, scale: Math.min(width / (east - west || 1e-9), height / (north - south || 1e-9), most) };
}
