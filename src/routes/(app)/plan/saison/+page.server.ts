import { daysBetween, today } from '#lib/dates.js';
import { listRaces } from '#lib/server/races.js';
import { seasonPhases, seasonWeeks } from '#lib/server/season.js';

export const load = () => {
	const date = today();
	const weeks = seasonWeeks();
	return {
		today: date, weeks, phases: seasonPhases(weeks),
		races: listRaces().map(({ id, name, date: day, distance_km, main }) => ({ id, name, date: day, distance_km, main, in_days: daysBetween(date, day) }))
	};
};
