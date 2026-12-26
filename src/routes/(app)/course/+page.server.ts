import { addDays, daysBetween, today, weekStart } from '#lib/dates.js';
import { all, get } from '#lib/server/db.js';
import { bestRate, fuelGoal, fuelTests, nextLevel } from '#lib/server/nutrition.js';
import { progressOn, weekToShare } from '#lib/server/rewards/index.js';
import { hasSheet } from '#lib/server/race-sheet.js';
import { listRaces } from '#lib/server/races.js';

export const load = () => {
	const date = today();
	const races = listRaces().map((r) => ({ ...r, in_days: daysBetween(date, r.date), sheet: hasSheet(r.id) }));
	const coming = races.filter((r) => r.in_days >= 0);
	const main = coming.find((r) => r.main) ?? coming.at(0) ?? null;
	const tests = fuelTests();
	const [best, goal] = [bestRate(tests), fuelGoal()];
	let progress = null;
	if (main) {
		const from = addDays(date, -180);
		const longest = get<{ done: number | null }>("select max(actual_min) done from session where done and type in ('Sortie longue', 'EF', 'Course') and date >= ?", from)!.done;
		// The race itself is not a training peak.
		const planned = get<{ peak: number | null }>("select max(planned_min) peak from session where type = 'Sortie longue' and date < ?", main.date)!.peak;
		const weeks = new Map<string, { done: number; planned: number }>();
		for (const s of all<{ date: string; done: number; planned: number }>(
			`select date, sum(case when done then coalesce(actual_min, 0) else 0 end) done, sum(coalesce(planned_min, 0)) planned
			 from session where type not in ('Repos', 'Course') and date < ? group by date`, main.date
		)) {
			const w = weeks.get(weekStart(s.date)) ?? { done: 0, planned: 0 };
			weeks.set(weekStart(s.date), { done: w.done + s.done, planned: w.planned + s.planned });
		}
		progress = {
			longest: { now: longest ?? 0, target: planned ?? 0 },
			week: { now: Math.max(0, ...[...weeks.values()].map((w) => w.done)), target: Math.max(0, ...[...weeks.values()].map((w) => w.planned)) },
			fuel: { now: best ?? 0, target: goal }
		};
	}
	// At the start of a week, the last one is still the one to show.
	const shareable = [date, addDays(date, -7)].map((d) => weekToShare(d)?.start).find(Boolean) ?? null;
	return { ...progressOn(date), shareable, main, progress, best, next: nextLevel(tests, goal), others: coming.filter((r) => r !== main), past: races.filter((r) => r.in_days < 0).reverse() };
};
