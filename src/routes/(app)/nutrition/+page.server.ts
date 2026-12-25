import { today } from '#lib/dates.js';
import { bestRate, fuelGoal, fuelTests, nextLevel, productRecords } from '#lib/server/nutrition.js';

export const load = () => {
	const tests = fuelTests();
	const goal = fuelGoal();
	return {
		goal,
		best: bestRate(tests),
		next: nextLevel(tests, goal),
		upcoming: tests.find((t) => !t.done && t.date >= today() && t.planned_gh !== null) ?? null,
		done: tests.filter((t) => t.done && (t.gh !== null || t.gut !== null || t.items.length)).reverse(),
		products: productRecords(tests)
	};
};
