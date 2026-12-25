/** The fitness screens: one line per measure, and the measure opened beside it. */
import { addDays, today, weekStart } from '../dates.js';
import type { Measure } from '../measures.js';
import { easyShare, isEasyType } from './effort.js';
import { lastWeek, measureHistory } from './history.js';
import { listIssues } from './issues.js';
import { viewSessions } from './overview.js';
import { daysBetweenDates, recoveryOn } from './recovery.js';
import { isRun, isStrength } from './sessions.js';

const WEEKS = 6;
const DAILY = { recuperation: 'recovery', vfc: 'hrv', 'fc-repos': 'rhr', vo2max: 'vo2max' } as const;
const isDaily = (measure: Measure): measure is keyof typeof DAILY => Object.hasOwn(DAILY, measure);

export function fitness() {
	const date = today();
	const start = addDays(weekStart(date), -7 * (WEEKS - 1));
	const { sessions, extra } = viewSessions(start, date);
	const weeks = Array.from({ length: WEEKS }, (_, i) => {
		const from = addDays(start, i * 7);
		const to = addDays(from, 6);
		const inWeek = <T extends { date: string }>(rows: T[]) => rows.filter((r) => r.date >= from && r.date <= to);
		const runs = [...inWeek(sessions).flatMap((s) => s.activities), ...inWeek(extra)].filter((a) => isRun(a.sport));
		const easy = inWeek(sessions).filter((s) => isEasyType(s.type)).flatMap((s) => s.activities).filter((a) => isRun(a.sport));
		return {
			start: from, km: runs.reduce((sum, a) => sum + (a.distance_m ?? 0), 0) / 1000, easy: easyShare(easy),
			strength: inWeek(sessions).filter((s) => s.done && s.type === 'Renfo').reduce((sum, s) => sum + (s.actual_min ?? s.planned_min ?? 0), 0)
				+ Math.round(inWeek(extra).filter((a) => isStrength(a.sport)).reduce((sum, a) => sum + a.duration_s, 0) / 60)
		};
	});
	const { movement, sleep } = lastWeek(date);
	return {
		date, weeks,
		days: daysBetweenDates(addDays(date, -29), date).map(({ date, hrv, hrv_low, hrv_high, rhr, vo2max, sleep_score }) => ({ date, hrv, hrv_low, hrv_high, rhr, vo2max, sleep_score })),
		recovery: recoveryOn(date), movement: { steps: movement.steps, bars: movement.bars.map((b) => b.steps) }, sleep: sleep.sleep,
		issues: listIssues()
	};
}

export const openMeasure = (measure: Measure, params: URLSearchParams) =>
	({ measure, history: isDaily(measure) ? measureHistory(params, DAILY[measure]) : null });
