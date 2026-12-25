/** The day the runner is living: past midnight, it goes on until they sleep. */
import { addDays, today } from '../dates.js';
import { stillUp } from '../moment.js';
import { get } from './db.js';
import { activitiesBetween, sessionsBetween } from './sessions.js';
import { wakeTarget } from './wake.js';

/** `minutes` counts from the midnight that began `date`, so it goes past 1440 for someone still up. */
export function runnerDay(now = new Date()): { date: string; minutes: number } {
	const date = today(now);
	const minutes = now.getHours() * 60 + now.getMinutes();
	const up = stillUp({
		now: minutes, wake: wakeTarget(date),
		slept: !!get<{ sleep_s: number | null }>('select sleep_s from day where date = ?', date)?.sleep_s,
		done: sessionsBetween(date, date).some((s) => s.done && s.type !== 'Repos') || activitiesBetween(date, date).some((a) => !/walking/.test(a.sport))
	});
	return up ? { date: addDays(date, -1), minutes: minutes + 1440 } : { date, minutes };
}
