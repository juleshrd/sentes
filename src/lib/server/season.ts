/** The whole plan, week by week: what was planned, what was done, in which phase. */
import { addDays, weekStart } from '../dates.js';
import type { Week } from '../types.js';
import { all, get } from './db.js';

export interface SeasonWeek { start: string; planned: number; done: number; phase: string | null }

export function seasonWeeks(): SeasonWeek[] {
	const { first, last } = get<{ first: string | null; last: string | null }>('select min(date) first, max(date) last from session')!;
	if (!first || !last) return [];
	const minutes = new Map(
		all<{ date: string; planned: number; done: number }>(
			`select date, coalesce(sum(planned_min), 0) planned, coalesce(sum(case when done then actual_min end), 0) done
			 from session where type != 'Repos' group by date`
		).map((r) => [r.date, r])
	);
	const phases = new Map(all<Week>('select * from week').map((w) => [w.start, w.phase]));
	const weeks: SeasonWeek[] = [];
	for (let start = weekStart(first); start <= last; start = addDays(start, 7)) {
		const days = Array.from({ length: 7 }, (_, i) => minutes.get(addDays(start, i)));
		weeks.push({
			start, phase: phases.get(start) ?? null,
			planned: days.reduce((sum, d) => sum + (d?.planned ?? 0), 0),
			done: days.reduce((sum, d) => sum + (d?.done ?? 0), 0)
		});
	}
	return weeks;
}

/** Weeks of the same phase in a row, with their biggest volume. */
export function seasonPhases(weeks: SeasonWeek[]) {
	const phases: { name: string; from: string; to: string; weeks: number; peak: number }[] = [];
	for (const w of weeks) {
		if (!w.phase) continue;
		const last = phases.at(-1);
		if (last?.name === w.phase && addDays(last.to, 1) === w.start) Object.assign(last, { to: addDays(w.start, 6), weeks: last.weeks + 1, peak: Math.max(last.peak, w.planned) });
		else phases.push({ name: w.phase, from: w.start, to: addDays(w.start, 6), weeks: 1, peak: w.planned });
	}
	return phases;
}
