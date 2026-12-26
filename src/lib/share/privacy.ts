/** Hides where an outing starts and ends before its route is made public: often the runner's home. */
import { bounds, mercatorY } from '../route.js';
import type { LinePoint } from '../types.js';

type Position = readonly [number, number, ...unknown[]];

const HIDDEN_M = 250;
/** The hidden circle is off-centre, or the middle of the gap would give the address away. */
const SHIFT_M = 120;
const METRES_PER_DEGREE = 111_200;

/** The same shift for every outing from one place: comparing stories must not reveal more. */
function shifted([lon, lat]: Position): [number, number] {
	const cell = Math.round(lon * 100) * 73_856_093 ^ Math.round(lat * 100) * 19_349_663;
	const noise = (n: number) => { const v = Math.sin(cell * n) * 43_758.5453; return v - Math.floor(v); };
	const angle = noise(1e-3) * 2 * Math.PI, metres = SHIFT_M * (0.4 + 0.6 * noise(7e-3));
	return [
		lon + (Math.cos(angle) * metres) / (METRES_PER_DEGREE * Math.cos((lat * Math.PI) / 180)),
		lat + (Math.sin(angle) * metres) / METRES_PER_DEGREE
	];
}

/** The parts of the route away from both ends, including where it passes by again. */
export const withoutEnds = (line: LinePoint[]): LinePoint[][] => withoutPlaces(line, [line[0], line.at(-1)!]);

/** Whether a point is close to one of the places to hide. */
export function hiddenNear(places: Position[]) {
	const centres = places.map((p) => ({ at: shifted(p), across: Math.cos((p[1] * Math.PI) / 180) }));
	return ([lon, lat]: Position) => centres.some(({ at: [x, y], across }) => Math.hypot((lon - x) * across, lat - y) * METRES_PER_DEGREE < HIDDEN_M);
}

/** The parts of a line away from every one of these places. */
export function withoutPlaces<T extends readonly [number, number, ...number[]]>(line: T[], places: Position[]): T[][] {
	const [west, south, east, north] = bounds(line);
	// A whole map has hundreds of starts: only those around this line matter.
	const margin = (HIDDEN_M + SHIFT_M) / METRES_PER_DEGREE, wide = margin / Math.cos((north * Math.PI) / 180);
	const hidden = hiddenNear(places.filter(([lon, lat]) => lon > west - wide && lon < east + wide && lat > south - margin && lat < north + margin));
	const scale = Math.cos((line[0][1] * Math.PI) / 180);
	const parts: T[][] = [[]];
	let previous: T | undefined;
	for (const point of line) {
		// The line is simplified: without steps in between, a long straight would cross the circle unseen.
		const from = previous;
		const steps = from ? Math.max(1, Math.ceil((Math.hypot((point[0] - from[0]) * scale, point[1] - from[1]) * METRES_PER_DEGREE) / 20)) : 1;
		for (let i = 1; i <= steps; i++) {
			const at = from && i < steps ? (point.map((v, k) => from[k]! + (v! - from[k]!) * (i / steps)) as unknown as T) : point;
			if (hidden(at)) { if (parts.at(-1)!.length) parts.push([]); }
			else parts.at(-1)!.push(at);
		}
		previous = point;
	}
	return parts.filter((part) => part.length > 1);
}

/** Pixels per degree and the middle of the route, for it to fill a box. */
export function frame(parts: Position[][], width: number, height: number, most = Infinity) {
	const xs = parts.flat().map((p) => p[0]), ys = parts.flat().map((p) => mercatorY(p[1]));
	const [west, east, south, north] = [xs, ys].flatMap((v) => [v.reduce((a, b) => Math.min(a, b)), v.reduce((a, b) => Math.max(a, b))]);
	return { x: (west + east) / 2, y: (south + north) / 2, scale: Math.min(width / (east - west || 1e-9), height / (north - south || 1e-9), most) };
}
