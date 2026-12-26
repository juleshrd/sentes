import { t } from '../../i18n/index.js';
import { addDays } from '../../dates.js';
import type { DayStatus, Streak } from '../../rewards.js';
import { isDone, isPaused, isPlanned, type Pause, type PlanEntry } from './entry.js';

export const JOKERS_PER_MONTH = 2;
const MILESTONES = [7, 14, 30, 50, 75, 100, 150, 200, 250, 300, 365];
const nextMilestone = (count: number) => MILESTONES.find((m) => m > count) ?? (Math.floor(count / 100) + 1) * 100;

/**
 * Days in a row in the plan, up to `today`. Planned rest counts, illness and pain freeze the
 * count, and a missed day uses a joker. It is worked out from the data each time, so an
 * illness reported three days late, or a watch synced late, repairs it by itself.
 */
export function computeStreak(entries: PlanEntry[], pauses: Pause[], today: string): Streak | null {
	const planned = entries.filter((e) => e.type !== null).map((e) => e.date).sort();
	const first = planned.at(0);
	if (first === undefined || first > today) return null;
	const done = new Set(entries.filter(isDone).map((e) => e.date));
	const training = new Set(entries.filter(isPlanned).map((e) => e.date));
	// Days after the end of the plan are not rest: nothing asked for them.
	const last = planned.at(-1)! < today ? planned.at(-1)! : today;

	const days: Streak['days'] = [];
	const jokersUsed = new Map<string, number>();
	let count = 0;
	let best = 0;
	for (let date = first; date <= last; date = addDays(date, 1)) {
		const month = date.slice(0, 7);
		const used = jokersUsed.get(month) ?? 0;
		let status: DayStatus;
		if (done.has(date)) status = 'done';
		else if (isPaused(date, pauses)) status = 'paused';
		else if (!training.has(date)) status = 'rest';
		else if (date === today) status = 'pending';
		else if (used < JOKERS_PER_MONTH) status = 'joker';
		else status = 'missed';

		if (status === 'done' || status === 'rest') count++;
		if (status === 'joker') jokersUsed.set(month, used + 1);
		if (status === 'missed') count = 0;
		best = Math.max(best, count);
		days.push({ date, status });
	}
	return {
		count,
		best,
		jokers: JOKERS_PER_MONTH - (jokersUsed.get(today.slice(0, 7)) ?? 0),
		next: nextMilestone(count),
		milestone: MILESTONES.includes(count) ? count : null,
		days: days.slice(-7)
	};
}
