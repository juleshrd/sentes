import { addDays, weekStart } from '../../dates.js';
import type { Cairn, Stone } from '../../rewards.js';
import { isDone, isPaused, isPlanned, type Entry, type Pause } from './entry.js';

const BIGGEST_STONE_MIN = 240;
const UNKNOWN_MIN = 30;

function stoneOf(entry: Entry): Stone {
	const minutes = Math.min(entry.minutes ?? Infinity, entry.planned_min ?? Infinity);
	return {
		key: entry.key,
		type: entry.type!,
		size: Math.min(1, Math.sqrt((Number.isFinite(minutes) ? minutes : UNKNOWN_MIN) / BIGGEST_STONE_MIN))
	};
}

/**
 * The week that holds `date`, as it stands on `today`: one stone per planned session done.
 * A session missed while ill or in pain leaves the target. One still to come stays in it.
 */
export function computeCairn(entries: Entry[], pauses: Pause[], date: string, today: string): Cairn {
	const start = weekStart(date);
	const end = addDays(start, 6);
	const sessions = entries
		.filter((e) => isPlanned(e) && e.date >= start && e.date <= end)
		.sort((a, b) => a.at.localeCompare(b.at));
	const stones = sessions.filter(isDone).map(stoneOf);
	const excused = sessions.filter((e) => !isDone(e) && e.date < today && isPaused(e.date, pauses));
	const target = sessions.length - excused.length;
	return { start, stones, target, complete: target > 0 && stones.length === target };
}
