/** Steps, distance and sleep over a week, a month, six months or a year. */
import { addDays, daysBetween, shiftYear, today } from '../dates.js';
import { bucketsOf, DAILY_VIEWS, eveningMinutes, isView, morningMinutes, spanOf, stepDate, type Span, type View } from '../history.js';
import type { Day, WakeStep } from '../types.js';
import { all, get } from './db.js';
import { knownSteps, wasWorn } from './overview.js';
import { computeRecovery, daysBetweenDates } from './recovery.js';
import { listWakeSteps, wakeTarget } from './wake.js';

/** A wake-up this late still counts as on time. */
const WAKE_GRACE_MIN = 10;
const SHORT_NIGHT_S = 7 * 3600;
/** Fewer days than this in the period before say nothing about a trend. */
const MIN_FOR_TREND = 3;
const MIN_RATED = 5;

const known = <T>(values: (T | null | undefined)[]) => values.filter((v): v is T => v !== null && v !== undefined);
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const mean = (values: (number | null)[]) => {
	const list = known(values);
	return list.length ? sum(list) / list.length : null;
};
/** Share of change between two means, or null when the older one rests on too little. */
function trend(now: (number | null)[], before: (number | null)[]) {
	const [a, b] = [mean(now), mean(before)];
	return a !== null && b && known(before).length >= MIN_FOR_TREND && known(now).length >= MIN_FOR_TREND ? (a - b) / b : null;
}

/**
 * Metres on foot over the day. The watch counts runs in; a run longer than the whole day means it missed some.
 * Corrected or partly worn days have no reliable total.
 */
export const knownDistance = (day: Day) =>
	day.distance_m !== null && wasWorn(day) && !day.worn_part && day.steps_manual === null ? Math.max(day.distance_m, day.run_m ?? 0) : null;

export function describeMovement(rows: Day[], date: string) {
	// The day under way would pull every average down.
	const full = rows.filter((d) => d.date < date);
	const goals = full.filter((d) => knownSteps(d) !== null && d.step_goal);
	const measured = full.filter((d) => knownDistance(d) !== null);
	return {
		steps: mean(full.map(knownSteps)),
		goal: mean(goals.map((d) => d.step_goal)),
		hits: goals.filter((d) => knownSteps(d)! >= d.step_goal!).length,
		goals: goals.length,
		distance: mean(measured.map(knownDistance)),
		run: mean(measured.map((d) => d.run_m ?? 0)),
		total: sum(known(rows.map(knownDistance))),
		total_run: sum(rows.map((d) => d.run_m ?? 0)),
		days: known(full.map(knownSteps)).length
	};
}

/** Metres on foot, down to the runs alone on days without a reliable total. */
const onFoot = (d: Day) => knownDistance(d) ?? d.run_m ?? 0;

export interface Totals { steps: number; distance: number; run: number }
const totalsOf = (rows: Day[]): Totals => ({ steps: sum(known(rows.map(knownSteps))), distance: sum(rows.map(onFoot)), run: sum(rows.map((d) => d.run_m ?? 0)) });

export const yearOnFoot = (date: string) => totalsOf(daysBetweenDates(spanOf('annee', date).from, date)).distance;

/** Below this share of days with the watch, the year before says nothing. */
const MIN_COVERED = 0.8;

/** What a year adds up to, month by month, against the same days one year earlier. */
function yearTotals(lived: Day[], before: Day[], buckets: Span[], months: Totals[], date: string) {
	const upTo = shiftYear(date < buckets.at(-1)!.to ? date : buckets.at(-1)!.to, -1);
	const previous = before.filter((d) => d.date <= upTo);
	const earlier = buckets.map(({ from, to }) => {
		const [a, b] = [shiftYear(from, -1), addDays(shiftYear(addDays(to, 1), -1), -1)];
		return totalsOf(before.filter((d) => d.date >= a && d.date <= b)).distance;
	});
	const expected = daysBetween(shiftYear(buckets[0].from, -1), upTo) + 1;
	const covered = previous.filter((d) => knownDistance(d) !== null).length >= expected * MIN_COVERED;
	const top = <T>(rows: T[], value: (row: T) => number) => rows.reduce<T | null>((best, row) => (value(row) > (best ? value(best) : 0) ? row : best), null);
	const bigMonth = top(buckets.map((b, i) => ({ ...b, distance: months[i].distance })), (m) => m.distance);
	const [bigDay, bigRun] = [top(lived, (d) => knownSteps(d) ?? 0), top(lived, (d) => d.run_m ?? 0)];
	return {
		before: covered && before.length ? { months: earlier, distance: totalsOf(previous).distance } : null,
		climb: sum(lived.map((d) => d.climb_m ?? 0)), run_s: sum(lived.map((d) => d.run_s ?? 0)), run_days: lived.filter((d) => d.run_m).length,
		best: {
			steps: bigDay && { date: bigDay.date, value: knownSteps(bigDay)! },
			run: bigRun && { date: bigRun.date, value: bigRun.run_m! },
			month: bigMonth && { date: bigMonth.from, value: bigMonth.distance }
		}
	};
}

/** One day as it is, the current one included. */
const movementOfDay = (d: Day | undefined) => ({
	steps: d ? knownSteps(d) : null, goal: d?.step_goal ?? null,
	distance: d ? knownDistance(d) : null, run: d?.run_m ?? null,
	hits: 0, goals: 0, worn_part: d?.worn_part === 1
});

const minutesOf = (d: Day, steps: WakeStep[]) => ({
	bed: d.bed && eveningMinutes(d.bed), wake: d.wake && morningMinutes(d.wake),
	target: ((time) => time && morningMinutes(time))(wakeTarget(d.date, steps))
});

export function describeSleep(rows: Day[], steps: WakeStep[]) {
	const nights = rows.filter((d) => d.sleep_s);
	const times = nights.map((d) => minutesOf(d, steps)).filter((m) => m.bed && m.wake) as { bed: number; wake: number; target: number | null }[];
	const aimed = times.filter((m) => m.target);
	const naps = known(rows.map((d) => d.nap_min)).filter((n) => n > 0);
	const bed = mean(times.map((m) => m.bed));
	return {
		nights: nights.length,
		sleep: mean(nights.map((d) => d.sleep_s)),
		score: mean(nights.map((d) => d.sleep_score)),
		deep: mean(nights.map((d) => d.deep_s)), rem: mean(nights.map((d) => d.rem_s)), light: mean(nights.map((d) => d.light_s)),
		short: nights.filter((d) => d.sleep_s! < SHORT_NIGHT_S).length,
		bed, wake: mean(times.map((m) => m.wake)),
		target: mean(aimed.map((m) => m.target)),
		/** How far bedtime usually lands from its own average. */
		spread: times.length >= MIN_FOR_TREND ? Math.sqrt(mean(times.map((m) => (m.bed - bed!) ** 2))!) : null,
		on_time: aimed.filter((m) => m.wake <= m.target! + WAKE_GRACE_MIN).length,
		aimed: aimed.length,
		naps: naps.length, nap: mean(naps)
	};
}

/** The period an address asks for, among those of the screen. `first` is the oldest day worth going back to. */
export function readPeriod(params: URLSearchParams, views: readonly View[], fallback: View, first: string | null) {
	const date = today();
	const asked = params.get('vue');
	const view = isView(asked) && views.includes(asked) ? asked : fallback;
	const at = params.get('au');
	const span = spanOf(view, view !== 'tout' && at && /^\d{4}-\d\d-\d\d$/.test(at) && at < date ? at : date, first);
	return {
		date, view, span, // Nothing comes before everything: an empty day stands for it.
		previous: view === 'tout' ? { from: addDays(span.from, -1), to: addDays(span.from, -1) } : spanOf(view, stepDate(span, view, -1)), buckets: bucketsOf(view, span),
		older: first && first < span.from ? stepDate(span, view, -1) : null,
		newer: span.to < date ? stepDate(span, view, 1) : null
	};
}

/** Reads the address, and gives the days of the period and of the one before. */
function open(params: URLSearchParams) {
	const { previous, ...period } = readPeriod(params, DAILY_VIEWS, 'semaine', firstDay());
	const { span } = period;
	const all = daysBetweenDates(previous.from, span.to);
	const inside = ({ from, to }: Span) => all.slice(lowerBound(all, from), upperBound(all, to));
	return { ...period, previous, inside, now: inside(span), before: inside(previous) };
}
const firstDay = () => get<{ date: string | null }>('select min(date) date from day where rhr is not null or stress is not null or sleep_s is not null')!.date;

export function movementHistory(params: URLSearchParams) {
	const { inside, now, before, buckets, previous: _, ...period } = open(params);
	const byDay = buckets[0].from === buckets[0].to;
	const lived = now.filter((d) => d.date <= period.date);
	const totals = buckets.map((span) => totalsOf(inside(span)));
	return {
		...period, byDay, totals, total: totalsOf(lived),
		summary: describeMovement(now, period.date),
		year: period.view === 'annee' || period.view === 'tout' ? yearTotals(lived, before, buckets, totals, period.date) : null,
		trends: {
			steps: trend(now.filter((d) => d.date < period.date).map(knownSteps), before.map(knownSteps)),
			distance: trend(now.filter((d) => d.date < period.date).map(knownDistance), before.map(knownDistance))
		},
		bars: buckets.map((span) => {
			if (byDay) return { ...span, ...movementOfDay(inside(span)[0]) };
			const { steps, goal, distance, run, hits, goals } = describeMovement(inside(span), period.date);
			return { ...span, steps, goal, distance, run, hits, goals, worn_part: false };
		})
	};
}

export function sleepHistory(params: URLSearchParams) {
	const { inside, now, before, buckets, previous: _, ...period } = open(params);
	const steps = listWakeSteps();
	return {
		...period, byDay: buckets[0].from === buckets[0].to,
		summary: describeSleep(now, steps),
		trend: trend(now.map((d) => d.sleep_s || null), before.map((d) => d.sleep_s || null)),
		bars: buckets.map((span) => ({ ...span, ...describeSleep(inside(span), steps) })),
		ratings: ratingsByNight()
	};
}

function lowerBound(rows: Day[], date: string) {
	let low = 0, high = rows.length;
	while (low < high) {
		const middle = (low + high) >> 1;
		if (rows[middle].date < date) low = middle + 1;
		else high = middle;
	}
	return low;
}

function upperBound(rows: Day[], date: string) {
	let low = 0, high = rows.length;
	while (low < high) {
		const middle = (low + high) >> 1;
		if (rows[middle].date <= date) low = middle + 1;
		else high = middle;
	}
	return low;
}

/** One figure a day (recovery, HRV, resting heart rate, VO2max), averaged when a bar covers more than a day. */
export function measureHistory(params: URLSearchParams, key: 'recovery' | 'hrv' | 'rhr' | 'vo2max') {
	const { inside, now, before, buckets, previous, ...period } = open(params);
	// Recovery compares each night with the thirty before it.
	const history = key === 'recovery' ? daysBetweenDates(addDays(previous.from, -30), period.span.to) : [];
	const cache = new Map<string, number | null>();
	const value = (d: Day): number | null => {
		if (key !== 'recovery') return d[key];
		if (cache.has(d.date)) return cache.get(d.date) ?? null;
		const from = lowerBound(history, addDays(d.date, -30));
		const to = lowerBound(history, d.date);
		const score = computeRecovery(d, history.slice(from, to))?.score ?? null;
		cache.set(d.date, score);
		return score;
	};
	const values = now.map(value);
	return {
		...period, byDay: buckets[0].from === buckets[0].to,
		mean: mean(values), trend: trend(values, before.map(value)),
		bars: buckets.map((span) => ({ ...span, value: mean(inside(span).map(value)) }))
	};
}

const NIGHTS = [
	{ key: 'good', from: 80, to: 101 },
	{ key: 'fair', from: 70, to: 80 },
	{ key: 'poor', from: 0, to: 70 }
] as const;

/** How sessions felt, by the sleep score of the night before. Over the whole log: one period holds too few. */
export function ratingsByNight() {
	const rows = all<{ score: number; rating: number }>(
		`select day.sleep_score score, session.rating from session join day using (date)
		 where session.done and session.rating is not null and day.sleep_score is not null`
	);
	if (rows.length < MIN_RATED) return null;
	return NIGHTS.map(({ key, from, to }) => {
		const ratings = rows.filter((r) => r.score >= from && r.score < to).map((r) => r.rating);
		return { key, sessions: ratings.length, rating: mean(ratings) };
	});
}

/** The last seven days, for the fitness screen. */
export function lastWeek(date: string) {
	const days = daysBetweenDates(addDays(date, -6), date);
	const spans = Array.from({ length: 7 }, (_, i) => addDays(date, i - 6)).map((d) => ({ from: d, to: d }));
	return {
		movement: { ...describeMovement(days, date), bars: spans.map((span) => ({ ...span, ...movementOfDay(days.find((d) => d.date === span.from)) })) },
		sleep: describeSleep(days, listWakeSteps())
	};
}
