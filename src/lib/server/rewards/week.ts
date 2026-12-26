import { addDays, weekStart } from '../../dates.js';
import type { WeekCount } from '../../rewards.js';
import { isDone, isPaused, isPlanned, type Pause, type PlanEntry } from './entry.js';

/**
 * The week that holds `date`, as it stands on `today`: planned sessions done, out of how many.
 * A session missed while ill or in pain leaves the target. One still to come stays in it.
 */
export function countWeek(entries: PlanEntry[], pauses: Pause[], date: string, today: string): WeekCount {
	const start = weekStart(date);
	const end = addDays(start, 6);
	const sessions = entries.filter((e) => isPlanned(e) && e.date >= start && e.date <= end);
	const done = sessions.filter(isDone).length;
	const excused = sessions.filter((e) => !isDone(e) && e.date < today && isPaused(e.date, pauses)).length;
	const target = sessions.length - excused;
	return { start, done, target, complete: target > 0 && done === target };
}
