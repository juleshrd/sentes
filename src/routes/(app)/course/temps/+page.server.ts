import { today } from '#lib/dates.js';
import { classicTimes, getSurface, ranFiveKm } from '#lib/server/road.js';
import { isCurve, raceTimes } from '#lib/server/race-times.js';

export const load = ({ url }) => {
	const asked = url.searchParams.get('vue');
	const view = isCurve(asked) ? asked : 'semestre';
	return { view, date: today(), races: raceTimes(view), classics: classicTimes(), surface: getSurface(), five: ranFiveKm() };
};
