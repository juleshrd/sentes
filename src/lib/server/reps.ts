/** The repetitions of an interval session as they were run, from the laps of the watch. */
import { paceSeconds } from '../format.js';
import { isHilly } from '../terrain.js';
import type { Activity, Block, RepSet } from '../types.js';
import { all } from './db.js';
import type { Lap } from './watch/fit.js';

/** FIT's own codes. */
const REST = 1, WARM_UP = 2, COOL_DOWN = 3, RECOVERY = 4;
const BY_DISTANCE = 2;
/** How far a lap may be from what was planned: a button is pressed by hand. */
const NEAR = 0.15;

export function lapsOf(activities: Pick<Activity, 'id'>[]): Map<string, Lap[]> {
	return new Map(all<{ id: string; laps: string }>(
		'select id, laps from activity where laps is not null and id in (select value from json_each(?))', JSON.stringify(activities.map((a) => a.id))
	).map((a) => [a.id, JSON.parse(a.laps)]));
}

/** One set per interval block whose laps are all but certain. Nothing is guessed from the pace. */
export function matchReps(blocks: Block[], laps: Lap[]): RepSet[] {
	const structured = laps.some((l) => l.intensity === REST || l.intensity === RECOVERY);
	// Without rests told apart, laps cut by the watch every kilometre are no repetitions.
	const work = laps.filter((l) => (structured ? ![REST, RECOVERY, WARM_UP, COOL_DOWN].includes(l.intensity ?? 0) : l.trigger !== BY_DISTANCE) && l.distance_m > 0 && l.seconds > 0);
	const sets: RepSet[] = [];
	let next = 0;
	for (const [index, b] of blocks.entries()) {
		if (b.kind !== 'interval' || !b.reps || b.reps < 2 || !(b.metres || b.minutes)) continue;
		const fits = (l: Lap) => (b.metres ? Math.abs(l.distance_m / b.metres - 1) : Math.abs(l.seconds / 60 / b.minutes! - 1)) <= NEAR;
		const found: Lap[] = [];
		let i = next;
		for (; i < work.length && found.length < b.reps; i++) if (fits(work[i])) found.push(work[i]);
		if (found.length < 2) continue;
		next = i;
		const seconds = found.reduce((sum, l) => sum + l.seconds, 0);
		const beats = found.filter((l) => l.hr !== null);
		sets.push({
			block: index, target_s: b.pace ? paceSeconds(b.pace) : null,
			reps: found.map((l) => ({ pace_s: (l.seconds * 1000) / l.distance_m, seconds: Math.round(l.seconds), metres: Math.round(l.distance_m), hr: l.hr })),
			pace_s: (seconds * 1000) / found.reduce((sum, l) => sum + l.distance_m, 0),
			hr: beats.length ? Math.round(beats.reduce((sum, l) => sum + l.hr! * l.seconds, 0) / beats.reduce((sum, l) => sum + l.seconds, 0)) : null
		});
	}
	return sets;
}

/** On a slope, a pace compares with nothing: only the flat, or a pace that was asked for. */
export function repsOf(blocks: Block[], activities: Activity[]): RepSet[] {
	if (!blocks.some((b) => b.kind === 'interval')) return [];
	const laps = lapsOf(activities);
	for (const a of activities) {
		const sets = matchReps(blocks, laps.get(a.id) ?? []).filter((s) => s.target_s !== null || !isHilly(a));
		if (sets.length) return sets;
	}
	return [];
}
