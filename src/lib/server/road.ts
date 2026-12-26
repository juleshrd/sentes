/**
 * Times on the road, from 5 km to the marathon. They start from one performance: a race, or an
 * effort held as hard as one. An easy run says nothing about how fast a 10 km would go.
 *
 * From one distance to another, time grows as distance to a power that depends on weekly mileage:
 * close to 1.06 up to 10 km, more and more beyond as mileage goes down. The formula is Ricelo-Pace
 * (github.com/rictau/ricelo-pace, MIT), fitted on the 2,303 runners of Vickers and Vertosick (2016).
 * On runners it had not seen, it misses a marathon by 11 minutes on average: the range says so.
 */
import { addDays, daysBetween, today } from '../dates.js';
import { CLASSICS, HALF_KM, isRoadRace, MARATHON_KM, type Surface } from '../terrain.js';
import type { Race } from '../types.js';
import { all, get, getSetting, setSetting } from './db.js';
import { BEST_M, flatRuns, type FlatRun } from './recording.js';
import { heartZones } from './zones.js';

export const getSurface = () => (getSetting('surface') ?? null) as Surface | null;
export const setSurface = (surface: Surface) => setSetting('surface', surface);

/** Days during which a performance still speaks for the runner. */
const FRESH = 180;
/** What a time loses in worth with age: about this share per quarter. */
const AGEING = 0.02;
/** Good race days and bad ones, at the same fitness. */
const RACE_DAY = 0.025;
/** What each step in distance adds to the doubt, and what the marathon adds on its own. */
const STEP = 0.03, MARATHON = 0.045;
/** Four times out of five. */
const WIDTH = 1.28;
/** Beyond a marathon, nothing here was checked. */
export const LONGEST_KM = 45;

export interface Effort { date: string; name: string; km: number; min: number; race: boolean }
export interface RoadHistory { efforts: Effort[]; days: { date: string; km: number; longest: number }[] }

/** Every performance and the mileage up to `day`, far enough back to draw a year. */
export function roadHistory(day = today()): RoadHistory {
	const from = addDays(day, -365 - FRESH);
	const races = all<Race>('select * from race where date between ? and ?', from, day);
	const surface = getSurface();
	const raceOn = new Map(races.map((r) => [r.date, r]));
	const raceDays = new Set(all<{ date: string }>("select date from session where type = 'Course' and done = 1 and date between ? and ?", from, day).map((s) => s.date));
	// Zone 4 is where a pace stops being easy to hold.
	const hard = heartZones()?.floors[3] ?? null;
	const efforts: Effort[] = [];
	const runs = flatRuns(from, day);
	const longest = new Map<string, FlatRun>();
	for (const a of runs) if (a.distance_m > (longest.get(a.date)?.distance_m ?? 0)) longest.set(a.date, a);
	const official = (r: Race) => r.result_min && r.distance_km && r.distance_km <= LONGEST_KM && isRoadRace(r.distance_km, r.gain_m, surface);
	for (const a of runs) {
		const race = raceOn.get(a.date);
		if (longest.get(a.date) === a && (race || raceDays.has(a.date))) {
			if (race && official(race)) continue;
			// A watch often measures a little more than the course.
			const km = race?.distance_km && Math.abs(a.distance_m / 1000 / race.distance_km - 1) < 0.04 ? race.distance_km : a.distance_m / 1000;
			if (km >= 3 && km <= LONGEST_KM) efforts.push({ date: a.date, name: race?.name ?? a.name, km, min: a.duration_s / 60, race: true });
			continue;
		}
		if (hard === null) continue;
		for (const metres of BEST_M) {
			const best = a.best[metres];
			if (metres >= 5000 && best?.[1] && best[1] >= hard) efforts.push({ date: a.date, name: a.name, km: metres / 1000, min: best[0] / 60, race: false });
		}
	}
	for (const r of races) if (official(r)) efforts.push({ date: r.date, name: r.name, km: r.distance_km!, min: r.result_min!, race: true });
	const days = all<{ date: string; km: number; longest: number }>(
		`select date, sum(distance_m) / 1000 km, max(distance_m) / 1000 longest from activity
		 where date between ? and ? and is_run(sport) and distance_m > 0 group by date`, addDays(from, -70), day
	);
	return { efforts, days };
}

/** Whether the runner covered 5 km in one outing lately. Before that, asking for a fast 5 km makes no sense. */
export const ranFiveKm = (day = today()) =>
	get('select 1 from activity where date between ? and ? and is_run(sport) and distance_m >= 4900 limit 1', addDays(day, -FRESH), day) !== undefined;

/** Weekly mileage as the formula wants it: the six biggest of the last ten weeks, so that a taper does not count. */
export function weeklyKm(day: string, { days }: Pick<RoadHistory, 'days'>): number {
	const weeks = Array<number>(10).fill(0);
	for (const d of days) {
		const age = daysBetween(d.date, day);
		if (age >= 0 && age < 70) weeks[Math.floor(age / 7)] += d.km;
	}
	return weeks.sort((a, b) => b - a).slice(0, 6).reduce((a, b) => a + b, 0) / 6;
}

const GAMMA = 2.8427, SPAN = Math.log(MARATHON_KM / 5);
const reach = (km: number) => (km <= 5 ? 0 : km < MARATHON_KM ? (SPAN / (GAMMA + 1)) * (Math.log(km / 5) / SPAN) ** (GAMMA + 1) : SPAN / (GAMMA + 1) + Math.log(km / MARATHON_KM));
/** Minutes over `to` km, from those over `from` km. */
export const convert = (min: number, from: number, to: number, weekly: number) =>
	min * Math.exp(1.06 * Math.log(to / from) + (reach(to) - reach(from)) * Math.max(0, 0.5413 - 0.1002 * Math.log(Math.max(10, weekly))));

/** What the runner would do on that day. Null without a recent performance. */
export function roadOn(day: string, km: number, history: RoadHistory) {
	const weekly = weeklyKm(day, history);
	const recent = history.days.filter((d) => d.date <= day && daysBetween(d.date, day) < 112).reduce((most, d) => Math.max(most, d.longest), 0);
	let best: { min: number; off: number; from: Effort; cost: number } | null = null;
	for (const effort of history.efforts) {
		const age = daysBetween(effort.date, day);
		if (age < 0 || age > FRESH) continue;
		const min = convert(effort.min, effort.km, km, weekly);
		const doubt = [RACE_DAY, STEP * Math.log(km / effort.km), AGEING * (age / 90), km > 30 && effort.km < 30 ? MARATHON : 0, km > 30 && recent < 28 ? 0.02 : 0];
		const off = Math.hypot(...doubt);
		// The best one, unless it is much older or much further in length.
		const cost = Math.log(min) + off / 2;
		if (!best || cost < best.cost) best = { min, off, from: effort, cost };
	}
	if (!best) return null;
	const { min, off, from } = best;
	return {
		min, from, longest_km: Math.round(recent),
		low: min * Math.exp(-WIDTH * off - (from.race ? 0 : 0.02)), high: min * Math.exp(WIDTH * off)
	};
}

/** To the ten seconds on a 5 km, to five minutes on a marathon. */
export function roundRoad(min: number): number {
	const step = min < 30 ? 1 / 6 : min < 75 ? 0.5 : min < 150 ? 1 : 5;
	return Math.round((Math.round(min / step) * step) * 100) / 100;
}

export interface RoadRecord { min: number; date: string; id: string | null; name: string }
/** The best time over each classic distance: races first, then any stretch of a flat run. */
function records(day: string): (RoadRecord | null)[] {
	const surface = getSurface();
	const races = all<Race>('select * from race where date <= ? and result_min is not null and distance_km is not null', day).filter((r) => isRoadRace(r.distance_km!, r.gain_m, surface));
	const runs = flatRuns('0000-01-01', day);
	const best = CLASSICS.map((km) => {
		const found: RoadRecord[] = races.filter((r) => Math.abs(r.distance_km! - km) <= 0.2).map((r) => ({ min: r.result_min!, date: r.date, id: null, name: r.name }));
		for (const a of runs) {
			const best = a.best[km * 1000];
			if (best) found.push({ min: best[0] / 60, date: a.date, id: a.id, name: a.name });
		}
		return found.length ? found.reduce((a, b) => (b.min < a.min ? b : a)) : null;
	});
	// Slower than the pace held over a longer distance: the real one was run elsewhere, unseen.
	return best.map((r, i) => (r && best.slice(i + 1).some((longer, j) => longer && longer.min / CLASSICS[i + 1 + j] < r.min / CLASSICS[i]) ? null : r));
}

export type ClassicTime = ReturnType<typeof classicTimes>[number];
/** The four distances every road runner compares, race or no race planned. */
export function classicTimes(day = today(), history = roadHistory(day)) {
	const best = records(day);
	return CLASSICS.map((km, i) => {
		const now = roadOn(day, km, history);
		return {
			km, name: km === HALF_KM ? 'half' as const : km === MARATHON_KM ? 'marathon' as const : null,
			estimate: now && { low: roundRoad(now.low), mid: roundRoad(now.min), high: roundRoad(now.high), pace_s: Math.round((now.min * 60) / km), longest_km: now.longest_km },
			from: now?.from ?? null, record: best[i]
		};
	});
}
