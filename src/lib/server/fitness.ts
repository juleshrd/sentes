/** The fitness screens: one line per measure, and the measure opened beside it. */
import { addDays, today, weekStart } from '../dates.js';
import type { Measure } from '../measures.js';
import { lastWeek, measureHistory, yearOnFoot } from './history.js';
import { listIssues } from './issues.js';
import { viewSessions } from './overview.js';
import { daysBetweenDates, recoveryOn } from './recovery.js';
import { easyPace, strengthWork, trainingWeeks, WEEKS } from './training.js';

const DAILY = { recuperation: 'recovery', vfc: 'hrv', 'fc-repos': 'rhr', vo2max: 'vo2max' } as const;
const isDaily = (measure: Measure): measure is keyof typeof DAILY => Object.hasOwn(DAILY, measure);

export function fitness() {
	const date = today();
	// The easy pace of twelve weeks ago looks at the four weeks before it.
	const views = viewSessions(addDays(weekStart(date), -7 * (WEEKS + 4)), addDays(weekStart(date), 6));
	const { movement, sleep } = lastWeek(date);
	return {
		date, training: trainingWeeks(views, date), easy: easyPace(views, date), strength: strengthWork(views, date),
		days: daysBetweenDates(addDays(date, -29), date).map(({ date, hrv, hrv_low, hrv_high, rhr, vo2max, sleep_score }) => ({ date, hrv, hrv_low, hrv_high, rhr, vo2max, sleep_score })),
		recovery: recoveryOn(date), movement: { steps: movement.steps, bars: movement.bars.map((b) => b.steps) }, sleep: sleep.sleep,
		walked_m: yearOnFoot(date), issues: listIssues()
	};
}

export const openMeasure = (measure: Measure, params: URLSearchParams) =>
	({ measure, history: isDaily(measure) ? measureHistory(params, DAILY[measure]) : null });
