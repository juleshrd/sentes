/** Where the runner goes all the time: how trodden each path is, and the ones they take most. */
import { gradeOf, stepsFor } from '../map/habits.js';
import { mercatorY, simplify } from '../route.js';
import type { Habits } from '../types.js';
import { DEGREE_M, Index, type Explored, type Kept, type PointStore } from './explored.js';
import { findWays, knownPlaces, knownWays, placesVersion, tilesOf, type Way } from './places.js';

const STEP_M = 10;
/** Points each side to even out counts: crossing a path is not following it. */
const AROUND = 7;
/** A path becomes a favourite from this many outings, over this length. */
const OFTEN = 3, LONG_M = 200;
const MOST = 5;
/** Looked for before the pieces of one street are put together. */
const CANDIDATES = 12;
/** Along one favourite, counts vary a little: down to this share of its busiest point. */
const SAME = 0.6;
const JOINED_M = 45;
const ON_WAY_M = 30, NEAR_M = 300;

type Point = Kept & { evened: number };
const lonLat = ({ x, y }: Kept): [number, number] => [
	Number((x / DEGREE_M).toFixed(5)), Number(((360 / Math.PI) * Math.atan(Math.exp((y / DEGREE_M) * (Math.PI / 180))) - 90).toFixed(5))
];

function evenOut(store: PointStore, trail: { start: number; count: number }): Point[] {
	const points: Point[] = [];
	for (let i = 0; i < trail.count; i++) {
		const index = trail.start + i;
		const near: number[] = [];
		for (let j = Math.max(0, i - AROUND); j <= Math.min(trail.count - 1, i + AROUND); j++) near.push(store.passes[trail.start + j]);
		near.sort((a, b) => a - b);
		points.push({
			x: store.x[index], y: store.y[index], stretch: store.stretch(index),
			outing: store.outing[index], at: store.at[index], passes: store.passes[index], last: store.last[index],
			evened: near[Math.floor(near.length / 2)]
		});
	}
	return points;
}

/** Metres from a point to a line, on the flat map. */
function gap(p: Kept, line: [number, number][]) {
	let best = Infinity;
	for (let i = 1; i < line.length; i++) {
		const [a, b] = [line[i - 1], line[i]];
		const dx = b[0] - a[0], dy = b[1] - a[1];
		const at = Math.min(1, Math.max(0, ((p.x - a[0]) * dx + (p.y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
		best = Math.min(best, Math.hypot(a[0] + dx * at - p.x, a[1] + dy * at - p.y));
	}
	return best / p.stretch;
}

/** The name most of a path goes by. */
function nameOf(points: Point[], ways: Way[]): string | null {
	const flat = ways.map((w) => ({ name: w.name, line: w.line.map(([lon, lat]): [number, number] => [lon * DEGREE_M, mercatorY(lat) * DEGREE_M]) }));
	const votes = new Map<string, number>();
	// A point every 50 m is enough to tell.
	const asked = points.filter((_, i) => i % 5 === 0);
	for (const p of asked) {
		let best = ON_WAY_M, name = '';
		for (const w of flat) {
			const d = gap(p, w.line);
			if (d < best) [best, name] = [d, w.name];
		}
		if (name) votes.set(name, (votes.get(name) ?? 0) + 1);
	}
	const [name, count] = [...votes].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
	// Otherwise a street that is only crossed could name a long way through the woods.
	return count >= Math.max(2, asked.length * 0.15) ? name : null;
}

export function readHabits({ pieces, store }: Explored) {
	const trails = pieces.map((p) => evenOut(store, p.trail));
	const steps = stepsFor(trails.flat().map((p) => p.evened));
	const paths = trails.flatMap((trail) => {
		const parts: { grade: number; points: Point[] }[] = [];
		for (const p of trail) {
			const grade = gradeOf(p.evened, steps), last = parts.at(-1);
			if (last?.grade === grade) last.points.push(p);
			// Starts where the one before ends, for no gap between them.
			else parts.push({ grade, points: last ? [last.points.at(-1)!, p] : [p] });
		}
		return parts.filter((p) => p.points.length > 1)
			.map(({ points }) => ({ line: simplify(points.map(lonLat), 4), passes: points.at(-1)!.evened, length_m: (points.length - 1) * STEP_M }));
	});

	// From the busiest point, follow the path as far as it stays about as busy; then again from what is left.
	const index = new Index<Point>();
	const points = trails.flat().filter((p) => p.evened >= OFTEN * SAME);
	for (const p of points) index.add(p);
	const taken = new Set<Point>();
	const favourites: { passes: number; points: Point[] }[] = [];
	for (const start of points.sort((a, b) => b.evened - a.evened)) {
		if (favourites.length === CANDIDATES || start.evened < OFTEN) break;
		if (taken.has(start)) continue;
		taken.add(start);
		const found = [start];
		for (const p of found) for (const q of index.around(p.x, p.y, JOINED_M * p.stretch)) {
			if (taken.has(q) || q.evened < start.evened * SAME) continue;
			taken.add(q);
			found.push(q);
		}
		if (found.length * STEP_M >= LONG_M) favourites.push({ passes: start.evened, points: found });
	}
	return { paths, favourites, steps };
}

/** Points gathered from several outings, back into lines. */
function linesOf(points: Point[]): [number, number][][] {
	const lines: Point[][] = [];
	for (const p of [...points].sort((a, b) => a.outing - b.outing || a.at - b.at)) {
		const last = lines.at(-1)?.at(-1);
		if (last?.outing === p.outing && p.at - last.at <= 2 * STEP_M) lines.at(-1)!.push(p);
		else lines.push([p]);
	}
	return lines.filter((l) => l.length > 1).map((l) => simplify(l.map(lonLat), 4));
}

let memory: { explored: Explored; version: number; result: Habits } | undefined;
export function habits(explored: Explored): Habits {
	if (memory?.explored !== explored || memory.version !== placesVersion()) memory = { explored, version: placesVersion(), result: habitsOf(explored) };
	void findWays(memory.result.favourites.flatMap((f) => f.lines));
	return memory.result;
}

/** Without the memory: for a map that is not the whole one. */
export function habitsOf(explored: Explored): Habits {
	const { paths, favourites, steps } = readHabits(explored);
	const lines = favourites.map((f) => linesOf(f.points));
	const ways = knownWays(tilesOf(lines.flat(2))), places = knownPlaces();
	const named = favourites.map(({ passes, points }, i) => {
			const near = places.map((p) => ({ name: p.name, away: Math.min(...points.map((q) => Math.hypot(p.lon * DEGREE_M - q.x, mercatorY(p.lat) * DEGREE_M - q.y) / q.stretch)) }))
				.sort((a, b) => a.away - b.away)[0];
			return { passes, length_m: points.length * STEP_M, lines: lines[i], name: nameOf(points, ways), near: near && near.away < NEAR_M ? near.name : null };
	});
	// A quieter crossroads cuts a street in two: it is still one favourite.
	const whole = new Map<string, (typeof named)[number]>();
	named.forEach((f, i) => {
		const key = f.name ?? f.near ?? String(i), same = whole.get(key);
		if (same) Object.assign(same, { length_m: same.length_m + f.length_m, lines: [...same.lines, ...f.lines] });
		else whole.set(key, f);
	});
	return { steps, paths, favourites: [...whole.values()].slice(0, MOST) };
}
