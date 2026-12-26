/** The ground decides what a run or a race shows first: the pace on the flat, the climb in the hills. */
import type { Track, TrackPoint } from './types.js';

/** Metres climbed per kilometre from which the climbing says more than the pace. */
const HILLY = 8;
export const isHilly = (a: { distance_m: number | null; gain_m: number | null }) =>
	Boolean(a.gain_m && a.distance_m && a.gain_m / (a.distance_m / 1000) >= HILLY);

/** What the runner says they mostly run on. Only used where no outing or race can tell. */
export const SURFACES = ['road', 'trail', 'both'] as const;
export type Surface = (typeof SURFACES)[number];

export const HALF_KM = 21.0975, MARATHON_KM = 42.195;
export const CLASSICS = [5, 10, HALF_KM, MARATHON_KM] as const;
/** As organisers write them: 21, 21.1, 42, 42.2… */
export const isClassic = (km: number) => CLASSICS.some((c) => Math.abs(km - c) <= 0.2);

/** Without a known climb, a classic distance is taken for a road race, unless the runner only runs trails. */
export const isRoadRace = (km: number, gain_m: number | null, surface: Surface | null) =>
	gain_m !== null ? !isHilly({ distance_m: km * 1000, gain_m }) : surface === 'road' || (surface !== 'trail' && isClassic(km));

/** Seconds at a distance, between the two points around it. */
export function timeAt(points: Pick<TrackPoint, 0 | 3>[], metres: number, from = 0): { index: number; seconds: number } {
	let i = Math.max(1, from);
	while (i < points.length - 1 && points[i][0] < metres) i++;
	const [a, b] = [points[i - 1], points[i]];
	const share = b[0] > a[0] ? Math.min(1, Math.max(0, (metres - a[0]) / (b[0] - a[0]))) : 1;
	return { index: i, seconds: a[3] + (b[3] - a[3]) * share };
}

export interface Split { from_km: number; to_km: number; pace_s: number; hr: number | null }
/** Shorter than this, what is left at the end is not worth a line. */
const LAST_M = 200;

/** Pace and heart rate for each kilometre, or each five on a run too long to read that way. */
export function splitsOf({ points }: Track): Split[] {
	const total = points.at(-1)![0];
	const step = total > 21_500 ? 5000 : 1000;
	const splits: Split[] = [];
	let at = timeAt(points, 0);
	for (let from = 0; total - from >= LAST_M; from += step) {
		const to = Math.min(total, from + step);
		const end = timeAt(points, to, at.index);
		const rates = points.slice(at.index, end.index + 1).flatMap((p) => p[2] ?? []);
		splits.push({
			from_km: from / 1000, to_km: to / 1000, pace_s: ((end.seconds - at.seconds) * 1000) / (to - from),
			hr: rates.length ? Math.round(rates.reduce((a, b) => a + b, 0) / rates.length) : null
		});
		at = end;
	}
	return splits;
}
