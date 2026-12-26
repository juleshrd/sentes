/** The races to come, side by side: what each would take today, and how that changed. */
import { today } from '../dates.js';
import { CURVES, estimateCurve, estimateOn, listOutings, type Curve } from './race-estimate.js';
import { courseOf, estimateFor } from './race-sheet.js';
import { listRaces } from './races.js';

export const isCurve = (value: string | null): value is Curve => value !== null && value in CURVES;

export function raceTimes(view: Curve, day = today()) {
	const outings = listOutings(day);
	return listRaces().filter((race) => race.date >= day).map((race) => {
		const course = courseOf(race);
		const estimate = estimateFor(race, day, course, outings);
		return {
			id: race.id, name: race.name, date: race.date, km: course?.km ?? null, gain_m: course?.gain_m ?? null, target_min: race.target_min,
			estimate: estimate && { low: estimate.low, mid: estimate.mid, high: estimate.high, change_min: estimate.change_min, gain_known: estimate.gain_known },
			missing: estimate ? null : !course ? 'distance' as const : estimateOn(day, { km: course.km, gain_m: course.gain_m ?? 0 }, outings) ? 'short' as const : 'outings' as const,
			line: estimate && course ? estimateCurve(day, course, outings, view).map(({ date, mid, exact }) => ({ date, mid, pace_s: (exact * 60) / course.km })) : []
		};
	});
}
