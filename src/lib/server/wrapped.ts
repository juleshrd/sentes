/** The year looked back on: what was done, when, where, and the paths taken most. */
import { addDays, daysBetween, isoWeekday, weekStart } from '../dates.js';
import { busiest } from '../map/fog.js';
import { usual } from '../map/habits.js';
import { isRun } from '../sports.js';
import type { Wrapped, WrappedMap, WrappedOuting } from '../types.js';
import { samePerson } from './companions.js';
import { all } from './db.js';
import { endsOf, exploredFully, exploreOnly, nameNewPaths } from './explored.js';
import { habitsOf } from './habits.js';
import { findWays } from './places.js';

/** A walk or a hike is time on foot, but it does not count as running. */
const WALKS = ['hiking', 'walking', 'mountaineering'];
const KINDS = ['run', 'walk', 'strength', 'ride', 'swim', 'other'] as const;
const kindOf = (sport: string): (typeof KINDS)[number] =>
	isRun(sport) ? 'run' : WALKS.includes(sport) ? 'walk' : /strength|training|cardio|yoga|pilates/.test(sport) ? 'strength'
		: /cycling|biking|ride/.test(sport) ? 'ride' : /swim/.test(sport) ? 'swim' : 'other';
/** Below this, a fast pace is a sprint to the bus. */
const PACE_M = 5000;

type Row = WrappedOuting & { start: string; sport: string };

export const wrappedYears = () => all<{ year: string }>('select distinct substr(date, 1, 4) as year from activity order by 1 desc').map((r) => Number(r.year));

/** Days in a row, and weeks in a row, with something done. */
function runsOf(dates: string[], step: number) {
	let best = { length: 0, from: '', to: '' }, from = '', length = 0, last = '';
	for (const date of dates) {
		if (last && daysBetween(last, date) === step) length++;
		else [from, length] = [date, 1];
		last = date;
		if (length > best.length) best = { length, from, to: date };
	}
	return best;
}

const most = (rows: Row[], value: (r: Row) => number): WrappedOuting | null => {
	const best = rows.reduce<Row | null>((a, b) => (value(b) > (a ? value(a) : 0) ? b : a), null);
	if (!best) return null;
	const { id, date, place, distance_m, duration_s, gain_m } = best;
	return { id, date, place, distance_m, duration_s, gain_m };
};

export function wrapped(year: number): Wrapped | null {
	const [first, end] = [`${year}-01-01`, `${year}-12-31`];
	const rows = all<Row>(
		`select id, date, start, sport, place, distance_m, duration_s, gain_m from activity
		 where date between ? and ? order by start, id`, first, end
	);
	if (!rows.length) return null;
	const runs = rows.filter((r) => kindOf(r.sport) === 'run');
	const onFoot = rows.filter((r) => ['run', 'walk'].includes(kindOf(r.sport)));
	const sum = (list: Row[], value: (r: Row) => number | null) => list.reduce((total, r) => total + (value(r) ?? 0), 0);
	const dates = [...new Set(rows.map((r) => r.date))].sort();
	const days = dates.map((date) => ({ date, seconds: sum(rows.filter((r) => r.date === date), (r) => r.duration_s) }));
	const months = Array.from({ length: 12 }, (_, i) => {
		const list = rows.filter((r) => Number(r.date.slice(5, 7)) === i + 1);
		return { run_m: sum(list.filter((r) => kindOf(r.sport) === 'run'), (r) => r.distance_m), seconds: sum(list, (r) => r.duration_s), sessions: list.length };
	});
	const weekdays = Array.from({ length: 7 }, (_, i) => rows.filter((r) => isoWeekday(r.date) === i + 1).length);
	const hour = (r: Row) => Number(r.start.slice(11, 13));
	/** Morning, midday, afternoon, evening. */
	const times = [[4, 11], [11, 14], [14, 18], [18, 28]].map(([from, to]) => rows.filter((r) => (hour(r) < 4 ? hour(r) + 24 : hour(r)) >= from && (hour(r) < 4 ? hour(r) + 24 : hour(r)) < to).length);
	const clocked = (r: Row) => r.start.slice(11, 16);
	const towns = [...Map.groupBy(onFoot.filter((r) => r.place), (r) => r.place!)].map(([name, list]) => ({ name, count: list.length })).sort((a, b) => b.count - a.count);
	const paced = runs.filter((r) => (r.distance_m ?? 0) >= PACE_M && !/treadmill|indoor|virtual/.test(r.sport));

	const sessions = all<{ type: string; title: string; date: string; done: number; rating: number | null; companions: string }>(
		'select type, title, date, done, rating, companions from session where done and date between ? and ? order by date, id', first, end
	);
	const people: { name: string; count: number }[] = [];
	for (const name of sessions.flatMap((s) => JSON.parse(s.companions) as string[])) {
		const known = people.find((p) => samePerson(p.name, name));
		if (known) known.count++;
		else people.push({ name, count: 1 });
	}
	const ratings = sessions.flatMap((s) => (s.rating === null ? [] : [s.rating]));

	return {
		year,
		from: dates[0],
		sessions: rows.length,
		outings: onFoot.length,
		seconds: sum(rows, (r) => r.duration_s),
		run_m: sum(runs, (r) => r.distance_m),
		walk_m: sum(onFoot, (r) => r.distance_m) - sum(runs, (r) => r.distance_m),
		gain_m: sum(onFoot, (r) => r.gain_m),
		kinds: KINDS.map((kind) => ({ kind, count: rows.filter((r) => kindOf(r.sport) === kind).length })).filter((k) => k.count),
		days,
		streak: runsOf(dates, 1),
		weeks: runsOf([...new Set(dates.map(weekStart))], 7),
		months,
		weekdays,
		times,
		earliest: rows.filter((r) => hour(r) >= 4).map(clocked).sort()[0] ?? null,
		towns: towns.slice(0, 5),
		town_count: towns.length,
		longest: most(runs, (r) => r.distance_m ?? 0),
		climb: most(onFoot, (r) => r.gain_m ?? 0),
		endurance: most(onFoot, (r) => r.duration_s),
		fastest: most(paced, (r) => r.distance_m! / r.duration_s),
		people: people.sort((a, b) => b.count - a.count).slice(0, 4),
		rating: ratings.length >= 5 ? { average: ratings.reduce((a, b) => a + b, 0) / ratings.length, count: ratings.length, great: ratings.filter((r) => r >= 9).length } : null,
		races: sessions.filter((s) => s.type === 'Course').map(({ title, date }) => ({ title, date }))
	};
}

const routed = (from: string, to: string) => all<{ id: string }>(
	`select id from activity join route on activity_id = id
	 where date between ? and ? and ((is_run(sport) and not is_indoor(sport)) or sport in ('hiking', 'walking', 'mountaineering')) order by start, id`, from, to
).map((r) => r.id);

let memory: { key: string; map: Promise<WrappedMap | null> } | undefined;
/** Takes a moment on a long year: worked out once, and again after a new outing. */
export function wrappedMap(year: number): Promise<WrappedMap | null> {
	const ids = routed(`${year}-01-01`, `${year}-12-31`);
	const key = `${year} ${ids.length} ${ids.at(-1)}`;
	if (memory?.key !== key) {
		const map = workOut(year, ids);
		memory = { key, map };
		map.catch(() => (memory = undefined));
	}
	return memory.map;
}

async function workOut(year: number, ids: string[]): Promise<WrappedMap | null> {
	if (!ids.length) return null;
	const only = await exploreOnly(ids);
	const habits = habitsOf(only);
	void findWays(habits.favourites.flatMap((f) => f.lines));
	// New against everything run before, not only since January.
	const { discoveries } = await exploredFully();
	nameNewPaths();
	const mine = discoveries.filter((d) => d.date.startsWith(`${year}-`));
	const before = routed('0000-01-01', addDays(`${year}-01-01`, -1)).length;
	return {
		habits,
		view: usual(habits).length ? usual(habits).flat() : busiest(only.pieces.map((p) => p.line)).flat(),
		ends: endsOf(ids),
		/** In the first year of the history, everything would be new: nothing to say. */
		fresh_m: before ? mine.reduce((sum, d) => sum + d.fresh_m, 0) : null,
		distinct_m: only.total_m,
		places: mine.flatMap((d) => d.places).map((p) => p.name)
	};
}
