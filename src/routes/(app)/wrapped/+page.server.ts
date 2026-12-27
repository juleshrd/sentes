import { redirect } from '@sveltejs/kit';
import { today } from '#lib/dates.js';
import { wrapped, wrappedMap, wrappedYears } from '#lib/server/wrapped.js';
import { syncIfStale } from '#lib/server/watch/sync.js';

export const load = ({ url }) => {
	syncIfStale(2);
	const years = wrappedYears();
	const now = today(), current = Number(now.slice(0, 4));
	// In January, the year to look back on is the one that just ended.
	const usual = now.slice(5, 7) === '01' && years.includes(current - 1) ? current - 1 : (years[0] ?? current);
	const asked = Number(url.searchParams.get('annee'));
	if (asked && !years.includes(asked)) redirect(303, '/wrapped');
	const year = asked || usual;
	const data = wrapped(year);
	/* Streamed: the story starts before the paths are worked out. */
	return { year, years, today: now, story: data, map: data ? wrappedMap(year).catch(() => null) : Promise.resolve(null) };
};
