import { addDays, daysBetween, today } from '#lib/dates.js';
import { bestRate, fuelGoal, fuelTests, needsFuel, nextLevel } from '#lib/server/nutrition.js';
import { progressOn, readEntries, weekToShare } from '#lib/server/rewards/index.js';
import { judge } from '#lib/server/race-estimate.js';
import { courseOf, estimateFor, hasSheet } from '#lib/server/race-sheet.js';
import { listRaces } from '#lib/server/races.js';

export const load = () => {
	const date = today();
	const races = listRaces().map((r) => ({ ...r, in_days: daysBetween(date, r.date), sheet: hasSheet(r.id) }));
	const coming = races.filter((r) => r.in_days >= 0);
	const main = coming.find((r) => r.main) ?? coming.at(0) ?? null;
	const tests = fuelTests();
	const [best, goal] = [bestRate(tests), fuelGoal()];
	const source = readEntries(date);
	// At the start of a week, the last one is still the one to show.
	const shareable = [date, addDays(date, -7)].map((d) => weekToShare(d, source)?.start).find(Boolean) ?? null;
	const estimate = main && estimateFor(main, date);
	const course = main && courseOf(main);
	return { ...progressOn(date, source), shareable, main,
		road: course?.road ?? false, stops_min: course?.stops_min ?? 0, verdict: main?.target_min && estimate ? judge(main.target_min, estimate) : null, estimate: estimate && { low: estimate.low, high: estimate.high, gain_known: estimate.gain_known }, best, next: tests.length || needsFuel(date) ? nextLevel(tests, goal) : null, others: coming.filter((r) => r !== main), past: races.filter((r) => r.in_days < 0).reverse() };
};
