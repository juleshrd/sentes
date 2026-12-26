/** The fitness screens: one line per measure, and the measure opened beside it. */
import { addDays, today } from '../dates.js';
import type { Measure } from '../measures.js';
import { recurringFeelings } from './feelings.js';
import { lastWeek, measureHistory, yearOnFoot } from './history.js';
import { listIssues } from './issues.js';
import { daysBetweenDates, recoveryOn } from './recovery.js';
import { easyHistory, longRuns, strengthHistory, trainingSummary, volumeHistory } from './training.js';

const DAILY = { recuperation: 'recovery', vfc: 'hrv', 'fc-repos': 'rhr', vo2max: 'vo2max' } as const;
const isDaily = (measure: Measure): measure is keyof typeof DAILY => Object.hasOwn(DAILY, measure);

export function fitness() {
	const date = today();
	const { movement, sleep } = lastWeek(date);
	return {
		date, training: trainingSummary(),
		days: daysBetweenDates(addDays(date, -29), date).map(({ date, hrv, hrv_low, hrv_high, rhr, vo2max, sleep_score }) => ({ date, hrv, hrv_low, hrv_high, rhr, vo2max, sleep_score })),
		recovery: recoveryOn(date), movement: { steps: movement.steps, bars: movement.bars.map((b) => b.steps) }, sleep: sleep.sleep,
		walked_m: yearOnFoot(date), issues: listIssues(), feelings: recurringFeelings(date)
	};
}

/** The history of the measure being looked at, and of no other. */
export const openMeasure = (measure: Measure, params: URLSearchParams) => ({
	measure,
	history: isDaily(measure) ? measureHistory(params, DAILY[measure]) : null,
	volume: measure === 'kilometres' ? { ...volumeHistory(params), long: longRuns(today()) } : null,
	easy: measure === 'endurance-facile' ? easyHistory(params) : null,
	strength: measure === 'renfo' ? strengthHistory(params) : null
});
