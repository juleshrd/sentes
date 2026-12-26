/** What is kept of an original file: the profile, the laps, the best times over the usual distances, the route. */
import type { Track } from '../types.js';
import { isHilly } from '../terrain.js';
import { buildTrack } from './climbs.js';
import { all, run, transaction } from './db.js';
import { saveRoute } from './routes.js';
import type { Lap, Sample } from './watch/fit.js';

/** Metres. Fixed keys: they are stored. */
export const BEST_M = [1000, 5000, 10_000, 21_097.5, 42_195] as const;
/** Seconds, then average heart rate. */
export type Best = Record<string, [seconds: number, hr: number | null]>;
/** Faster than the world record over a kilometre: the GPS jumped. */
const TOO_FAST = 7.7;

/** The fastest stretch of each distance. Elapsed time: a pause counts, as in a race. */
export function bestTimes(points: { distance: number; time: number; hr: number | null }[]): Best {
	const best: Best = {};
	// Running totals, so that the average of a stretch costs nothing.
	const rates = [0], counts = [0];
	for (const [i, p] of points.entries()) {
		rates.push(rates[i] + (p.hr ?? 0));
		counts.push(counts[i] + (p.hr === null ? 0 : 1));
	}
	for (const metres of BEST_M) {
		let found: { seconds: number; from: number; to: number } | null = null;
		for (let from = 0, to = 0; from < points.length; from++) {
			while (to < points.length && points[to].distance - points[from].distance < metres) to++;
			if (to === points.length) break;
			const [a, b] = [points[to - 1], points[to]];
			const end = a.time + ((b.time - a.time) * (points[from].distance + metres - a.distance)) / (b.distance - a.distance || 1);
			const seconds = end - points[from].time;
			if (metres / seconds <= TOO_FAST && (!found || seconds < found.seconds)) found = { seconds, from, to };
		}
		if (!found) continue;
		const beats = counts[found.to + 1] - counts[found.from];
		best[metres] = [Math.round(found.seconds), beats ? Math.round((rates[found.to + 1] - rates[found.from]) / beats) : null];
	}
	return best;
}

export function saveRecording(id: string, samples: Sample[], laps: Lap[]) {
	const track = buildTrack(samples);
	run('update activity set track = ?, laps = ?, best = ? where id = ?',
		track && JSON.stringify(track), laps.length > 1 ? JSON.stringify(laps) : null, JSON.stringify(bestTimes(samples)), id);
	saveRoute(id, samples);
}

/** Outings that came in before best times were kept: their profile is precise enough, to a second or two. */
function fillBest() {
	const waiting = all<{ id: string; track: string }>('select id, track from activity where best is null and track is not null');
	if (!waiting.length) return;
	transaction(() => {
		for (const { id, track } of waiting) {
			const points = (JSON.parse(track) as Track).points.map(([distance, , hr, time]) => ({ distance, hr, time }));
			run('update activity set best = ? where id = ?', JSON.stringify(bestTimes(points)), id);
		}
	});
}

export interface FlatRun { id: string; date: string; name: string; distance_m: number; duration_s: number; best: Best }

/** Outdoor runs on the flat: downhill, a time says nothing. */
export function flatRuns(from: string, to: string): FlatRun[] {
	fillBest();
	return all<Omit<FlatRun, 'best'> & { best: string; gain_m: number | null }>(
		`select id, date, name, distance_m, duration_s, gain_m, best from activity
		 where best is not null and best != '{}' and date between ? and ? and sport like '%running%'
		 and sport not like '%treadmill%' and sport not like '%indoor%' order by start`, from, to
	).filter((a) => !isHilly(a)).map(({ gain_m: _, ...a }) => ({ ...a, best: JSON.parse(a.best) }));
}
