import { addDays, daysBetween, today } from '#lib/dates.js';
import { bestRate, fuelGoal, fuelTests, nextLevel } from '#lib/server/nutrition.js';
import { progressOn, weekToShare } from '#lib/server/rewards/index.js';
import { estimateFor, hasSheet } from '#lib/server/race-sheet.js';
import { listRaces } from '#lib/server/races.js';

export const load = () => {
	const date = today();
	const races = listRaces().map((r) => ({ ...r, in_days: daysBetween(date, r.date), sheet: hasSheet(r.id) }));
	const coming = races.filter((r) => r.in_days >= 0);
	const main = coming.find((r) => r.main) ?? coming.at(0) ?? null;
	const tests = fuelTests();
	const [best, goal] = [bestRate(tests), fuelGoal()];
	// At the start of a week, the last one is still the one to show.
	const shareable = [date, addDays(date, -7)].map((d) => weekToShare(d)?.start).find(Boolean) ?? null;
	const estimate = main && estimateFor(main, date);
	return { ...progressOn(date), shareable, main, estimate: estimate && { low: estimate.low, high: estimate.high, gain_known: estimate.gain_known }, best, next: nextLevel(tests, goal), others: coming.filter((r) => r !== main), past: races.filter((r) => r.in_days < 0).reverse() };
};
