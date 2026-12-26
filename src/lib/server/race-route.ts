/** The course of a race: kept light, with what its elevation says. */
import { distanceBetween, simplify } from '../route.js';
import type { LinePoint, Race, RaceRoute } from '../types.js';
import { findClimbs } from './climbs.js';
import { get, upsert } from './db.js';
import { readGpx, readShort, type Course, type CoursePoint } from './gpx.js';

const TOLERANCE_M = 4;
/** One height every so often along the way: enough for the times, and for the drawing. */
const PROFILE_POINTS = 800;
const PROFILE_STEP_M = 50;
/** A place further than this from the course is not on it. */
const NEAR_M = 150;
/** The course may come back to the same place later on. */
const AGAIN_M = 1000;
/** Below this, a rise is only noise in the file. */
const NOISE_M = 3;

export function getRoute(raceId: number): RaceRoute | null {
	const row = get<{ data: string }>('select data from race_route where race_id = ?', raceId);
	return row ? JSON.parse(row.data) : null;
}
export const saveRoute = (raceId: number, route: RaceRoute) => upsert('race_route', 'race_id', { race_id: raceId, data: JSON.stringify(route) });

export function importGpx(race: Pick<Race, 'id' | 'distance_km'>, bytes: Uint8Array) {
	const course = readGpx(new TextDecoder(bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : 'utf-8').decode(bytes), race.distance_km && race.distance_km * 1000);
	saveRoute(race.id, buildRoute(course));
	return course;
}
export function importShort(race: Pick<Race, 'id'>, text: string) {
	const course = readShort(text);
	saveRoute(race.id, buildRoute(course));
	return course;
}

/** Averages the height over about 60 m of course: GPX heights often go up in steps. */
function heights(points: CoursePoint[]): number[] | null {
	const known = points.filter((p) => p.ele !== null);
	if (known.length < points.length * 0.9 || known.every((p) => p.ele === known[0].ele)) return null;
	let last = known[0].ele!;
	const filled = points.map((p) => (last = p.ele ?? last));
	let from = 0, to = 0, sum = 0;
	return points.map(({ distance }) => {
		while (to < points.length && points[to].distance <= distance + 30) sum += filled[to++];
		while (points[from].distance < distance - 30) sum -= filled[from++];
		return sum / (to - from);
	});
}

export function climbed(profile: readonly (readonly [number, number])[]): { gain: number; loss: number } {
	const total = { gain: 0, loss: 0 };
	/** Where the current rise or fall began, and how far it has got. */
	let from = profile[0]?.[1] ?? 0, to = from, rising: boolean | null = null, low = from, high = from;
	const close = () => {
		if (rising) total.gain += to - from;
		else total.loss += from - to;
	};
	for (const [, height] of profile) {
		if (rising === null) {
			[low, high] = [Math.min(low, height), Math.max(high, height)];
			if (height - low >= NOISE_M) [rising, from, to] = [true, low, height];
			else if (high - height >= NOISE_M) [rising, from, to] = [false, high, height];
		} else if (rising ? height > to : height < to) to = height;
		else if (Math.abs(height - to) >= NOISE_M) {
			close();
			[rising, from, to] = [!rising, to, height];
		}
	}
	if (rising !== null) close();
	return total;
}

export function buildRoute(course: Course): RaceRoute {
	const { points, places } = course;
	const length = points.at(-1)!.distance;
	const height = heights(points);
	const line = simplify(points.map((p): LinePoint => [Number(p.lon.toFixed(5)), Number(p.lat.toFixed(5)), Math.round(p.distance)]), TOLERANCE_M);

	const steps = Math.min(PROFILE_POINTS, Math.max(2, Math.round(length / PROFILE_STEP_M)));
	const profile: [number, number][] = [];
	if (height) {
		for (let i = 0, at = 0; i <= steps; i++) {
			const distance = (length * i) / steps;
			while (at < points.length - 2 && points[at + 1].distance < distance) at++;
			const [a, b] = [points[at], points[at + 1]];
			const share = Math.min(1, Math.max(0, (distance - a.distance) / (b.distance - a.distance || 1)));
			profile.push([Math.round(distance), Math.round((height[at] + (height[at + 1] - height[at]) * share) * 10) / 10]);
		}
	}
	const all = height && climbed(points.map((p, i) => [p.distance, height[i]] as const));
	return {
		name: course.name, line, profile,
		distance_m: Math.round(length),
		gain_m: all && Math.round(all.gain), loss_m: all && Math.round(all.loss),
		climbs: height ? findClimbs(points.map((p, i) => ({ time: 0, distance: p.distance, altitude: height[i], hr: null })), height).map(({ from_m, to_m, gain_m, grade }) => ({ from_m, to_m, gain_m, grade })) : [],
		places: places.map((place) => ({ name: place.name, at_m: passes(points, place) })).filter((p) => p.at_m.length).slice(0, 60)
	};
}

/** Where the course goes past a place, once for each time it does. */
function passes(points: CoursePoint[], place: { lat: number; lon: number }): number[] {
	const found: number[] = [];
	let best: { gap: number; at: number } | null = null, last = 0;
	for (const p of points) {
		const gap = distanceBetween(p, place);
		if (best && p.distance - last > AGAIN_M) {
			found.push(Math.round(best.at));
			best = null;
		}
		if (gap > NEAR_M) continue;
		last = p.distance;
		if (!best || gap < best.gap) best = { gap, at: p.distance };
	}
	if (best) found.push(Math.round(best.at));
	return found.slice(0, 20);
}
