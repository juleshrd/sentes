/**
 * The time a race would take today, from what the runner really did.
 *
 * Each outing says how long the race would take: its own time, stretched to the length of the race.
 * Outings close to the race in length, recent ones and races weigh more. The range comes from how
 * much these answers disagree, and from how far the race goes beyond what was run. Nothing is
 * stored: any day of the past can be worked out again, which is how the change over time is drawn.
 */
import { addDays, daysBetween } from '../dates.js';
import { isIndoor } from '../sports.js';
import type { Race } from '../types.js';
import { all } from './db.js';
import { LONGEST_KM, roadHistory, roadOn, roundRoad, type RoadHistory } from './road.js';
import { isRun } from './sessions.js';

/** 100 m of climb cost about as much as one more flat kilometre. */
const CLIMB = 100;
/**
 * Time grows faster than distance: twice as long takes 2^1.08 as much time. Riegel's usual 1.06
 * holds up to a half marathon and is too fast beyond (Vickers and Vertosick, 2016).
 */
const FATIGUE = 1.08;
/** How wrong that figure can be for one runner: it widens the range with each step beyond what was run. */
const FATIGUE_ERROR = 0.06;
/** How wrong the cost of climbing can be, for a race hillier or flatter than the outings. */
const CLIMB_ERROR = 0.25;
/** Spread of one outing around what the runner can do, before their own is known. */
const SPREAD = 0.06;
const RACE_SPREAD = 0.04;
/** The further an outing is from the race in length, the less it says. */
const DISTANCE = 0.3;
/*
 * Heart rate is left out on purpose: correcting each outing for it made the times of past long runs
 * no easier to find.
 */
/** Fitness wanders by about that much over a year. */
const DRIFT = 0.12;
/** Four outings out of five fall within this many standard deviations. */
const WIDTH = 1.28;

const MIN_RUN_S = 40 * 60;
const MIN_OUTINGS = 5;
/** Shorter races are run much harder than any easy run, which would say nothing about them. */
const MIN_RACE_MIN = 90;
const YEARS = 3;

/** Planned at an aid station when nobody said otherwise. */
export const AID_STOP_MIN = 4;
/** Without a list of aid stations, one is expected about every 12 km. */
export const usualStops = (km: number, each: number) => Math.floor(km / 12) * each;

export interface Outing { id: string; date: string; name: string; km: number; gain_m: number; /** Time spent moving. */ min: number; race: boolean }

/** What the watch recorded, and the races it did not see. */
export function listOutings(day: string): Outing[] {
	const races = all<Race>('select * from race where date <= ?', day);
	const recorded = all<{ id: string; date: string; name: string; sport: string; distance_m: number; gain_m: number | null; min: number; title: string | null; type: string | null }>(
		`select a.id, a.date, a.name, a.sport, a.distance_m, a.gain_m, coalesce(a.moving_s, a.duration_s) / 60.0 min, s.title, s.type
		from activity a left join session s on s.id = (select id from session where date = a.date and done = 1 and type not in ('Renfo', 'Repos') order by (type = 'Course') desc, position limit 1)
		where a.date between ? and ? and a.distance_m > 0 and a.duration_s >= ?`, addDays(day, -365 * YEARS), day, MIN_RUN_S
	).filter((a) => isRun(a.sport) && !isIndoor(a.sport));
	const longest = new Map<string, (typeof recorded)[number]>();
	for (const a of recorded) if (a.distance_m > (longest.get(a.date)?.distance_m ?? 0)) longest.set(a.date, a);
	const raceOn = new Map(races.map((r) => [r.date, r]));
	return [
		...recorded.map((a) => {
			const main = longest.get(a.date) === a;
			const race = main ? raceOn.get(a.date) : undefined;
			return {
				id: a.id, date: a.date, name: race?.name ?? (main && a.title ? a.title : a.name), km: a.distance_m / 1000, gain_m: a.gain_m ?? 0, min: a.min,
				race: Boolean(race) || (main && a.type === 'Course')
			};
		}),
		...races.flatMap((r) => (r.result_min && r.distance_km && !longest.has(r.date) ? [{
			id: `race-${r.id}`, date: r.date, name: r.name, km: r.distance_km, gain_m: r.gain_m ?? 0, race: true,
			min: Math.max(r.result_min * 0.8, r.result_min - usualStops(r.distance_km, AID_STOP_MIN))
		}] : []))
	];
}

const effortKm = (o: { km: number; gain_m: number }) => o.km + o.gain_m / CLIMB;

/** Moving minutes: the middle, and how far off it may be, as a share. */
export function estimateOn(day: string, course: { km: number; gain_m: number }, outings: Outing[]) {
	const known = outings.flatMap((o) => {
		if (o.date > day) return [];
		const age = daysBetween(o.date, day);
		return age <= 365 * YEARS ? [{ outing: o, age }] : [];
	});
	if (known.filter(({ outing, age }) => outing.race || age <= 120).length < MIN_OUTINGS) return null;
	const length = effortKm(course);
	const said = known.map(({ outing: o, age }) => {
		const effort = effortKm(o);
		const beyond = Math.log(length / effort);
		const years = age / 365;
		const variance = (o.race ? RACE_SPREAD : SPREAD) ** 2 + DRIFT ** 2 * years + (DISTANCE * beyond) ** 2;
		return { value: Math.log(o.min) + FATIGUE * beyond, weight: 1 / variance, beyond, slope: o.gain_m / CLIMB / effort };
	});
	const mean = (of: (s: (typeof said)[number]) => number) => said.reduce((sum, s) => sum + of(s) * s.weight, 0) / said.reduce((sum, s) => sum + s.weight, 0);
	// A run far slower than the others was a stroll with friends: it does not show what they can do.
	const first = mean((s) => s.value);
	for (const s of said) {
		const slower = s.value - first;
		if (slower > 0.1) s.weight *= (0.1 / slower) ** 2;
	}
	const middle = mean((s) => s.value);
	const total = said.reduce((sum, s) => sum + s.weight, 0);
	const count = total ** 2 / said.reduce((sum, s) => sum + s.weight ** 2, 0);
	// Their own spread, starting from the usual one as if four outings had shown it.
	const spread2 = (4 * SPREAD ** 2 + count * mean((s) => (s.value - middle) ** 2)) / (4 + count);
	const climb = course.gain_m / CLIMB / length - mean((s) => s.slope);
	const off = Math.sqrt(spread2 + spread2 / count + (FATIGUE_ERROR * mean((s) => s.beyond)) ** 2 + (CLIMB_ERROR * climb) ** 2);
	return { min: Math.exp(middle), off, outings: said.length };
}

/** Days covered by each view of the curve, and between two of its points. */
export const CURVES = { mois: { days: 28, step: 2 }, semestre: { days: 182, step: 14 }, annee: { days: 364, step: 28 } } as const;
export type Curve = keyof typeof CURVES;
const CHANGE = 28;
/** To five minutes at best, and less finely for a long race: more would pretend to know. */
const rounded = (minutes: number, whole: number) => {
	const step = whole < 360 ? 5 : whole < 720 ? 10 : 15;
	return Math.round(minutes / step) * step;
};

export interface RaceCourse { km: number; gain_m: number | null; stops_min: number; /** Flat enough for a pace to mean something. */ road?: boolean }
export type RaceEstimate = NonNullable<ReturnType<typeof estimateRace>>;

/** Minutes, stops included, as they would have been told on that day. */
function tellOn(day: string, { km, gain_m, stops_min }: RaceCourse, outings: Outing[], road: RoadHistory | null) {
	if (road) {
		const run = roadOn(day, km, road);
		const at = (min: number) => roundRoad(min + stops_min);
		return run && { date: day, low: at(run.low), mid: at(run.min), high: at(run.high), exact: run.min + stops_min };
	}
	const found = estimateOn(day, { km, gain_m: gain_m ?? 0 }, outings);
	if (!found || found.min < MIN_RACE_MIN) return null;
	const at = (z: number) => rounded(found.min * Math.exp(z * WIDTH * found.off) + stops_min, found.min);
	return { date: day, low: at(-1), mid: at(0), high: at(1), exact: found.min + stops_min };
}

/** The performances to start from on a road race, when there is one. Without, the outings say what they can. */
const roadFor = (day: string, course: RaceCourse, history?: RoadHistory) => {
	if (!course.road || course.km > LONGEST_KM) return null;
	history ??= roadHistory(day);
	return roadOn(day, course.km, history) && history;
};

export function estimateCurve(day: string, course: RaceCourse, outings: Outing[], view: Curve, history?: RoadHistory) {
	const road = roadFor(day, course, history);
	const { days, step } = CURVES[view];
	return Array.from({ length: days / step + 1 }, (_, i) => tellOn(addDays(day, i * step - days), course, outings, road)).filter((p) => p !== null);
}

export function estimateRace(day: string, course: RaceCourse, outings = listOutings(day), history?: RoadHistory) {
	const road = roadFor(day, course, history);
	const now = tellOn(day, course, outings, road);
	if (!now) return null;
	const start = addDays(day, -CHANGE);
	const before = tellOn(start, course, outings, road);
	/** What each recent outing changes: the estimate with it, less the one without. */
	const recent = road ? [] : outings.filter((o) => o.date > start && o.date <= day);
	const moved = recent.map((o) => {
		const without = tellOn(day, course, outings.filter((other) => other !== o), null);
		return { id: o.id, date: o.date, name: o.name, km: Math.round(o.km * 10) / 10, min: without ? Math.round(now.exact - without.exact) : 0 };
	}).filter((o) => o.min).sort((a, b) => Math.abs(b.min) - Math.abs(a.min)).slice(0, 3);
	const longest = outings.filter((o) => daysBetween(o.date, day) <= 365).reduce<Outing | null>((a, b) => (!a || effortKm(b) > effortKm(a) ? b : a), null);
	return {
		low: now.low, mid: now.mid, high: now.high, stops_min: course.stops_min, gain_known: course.gain_m !== null,
		before: before && { date: before.date, low: before.low, mid: before.mid, high: before.high },
		/** Minutes gained (below zero) or lost since then, before any rounding. */
		change_min: before && Math.round(now.exact - before.exact), moved,
		/** The performance it starts from. Null when it comes from all the outings. */
		from: road && roadOn(day, course.km, road)!.from,
		longest: longest && { name: longest.name, date: longest.date, km: Math.round(longest.km * 10) / 10, gain_m: Math.round(longest.gain_m), min: Math.round(longest.min) }
	};
}

/** The chosen time against the range. */
export function judge(target_min: number, { low, mid, high }: { low: number; mid: number; high: number }) {
	return target_min < low ? 'too_fast' as const : target_min < mid * 0.97 ? 'bold' as const : target_min <= high ? 'realistic' as const : 'safe' as const;
}
