/** The training half of the fitness screens: volume, easy pace and strength. */
import { addDays, daysBetween, weekStart } from '../dates.js';
import { findExercise, MUSCLES, type Muscle } from '../exercises.js';
import { TRAINING_VIEWS, type Span, type View } from '../history.js';
import type { Activity } from '../types.js';
import { getCircuit } from './circuits.js';
import { all, get } from './db.js';
import { isEasyType } from './effort.js';
import { readPeriod } from './history.js';
import { type SessionView, viewSessions } from './overview.js';
import { isRun, isStrength, sessionsBetween } from './sessions.js';
import { heartZones, zoneBounds } from './zones.js';

const PERIOD = 28;
/** Weeks of the plan shown after the current one. */
const AHEAD = 4;
/** An average per week says nothing about a period that has just begun. */
const MIN_DAYS = 10;

type Outing = Pick<Activity, 'id' | 'date' | 'sport' | 'name' | 'distance_m' | 'duration_s' | 'gain_m' | 'hr' | 'hr_max' | 'speed' | 'gap_speed' | 'te_anaerobic'> & { past?: 1 };
interface Views { sessions: SessionView[]; extra: Outing[] }

const sum = (values: (number | null | undefined)[]) => values.reduce<number>((a, b) => a + (b ?? 0), 0);
const within = <T extends { date: string }>(rows: T[], from: string, to: string) => rows.filter((r) => r.date >= from && r.date <= to);
const earliest = (a: string, b: string) => (a < b ? a : b);
const latest = (a: string, b: string) => (a > b ? a : b);

/** Sessions with their recordings, and the outings of the time before the log. */
function load(from: string, to: string): Views {
	const { sessions, extra } = viewSessions(from, to);
	const kind = (date: string, strength: boolean) => `${date} ${strength}`;
	// A session told by the runner already counts: its old recording is the same outing.
	const told = new Set(sessions.filter((s) => s.done && !s.activities.length).map((s) => kind(s.date, s.type === 'Renfo')));
	const past = all<Outing>('select *, 1 past from past_activity where date between ? and ? and id not in (select id from activity) order by date', from, to);
	return { sessions, extra: [...past.filter((a) => !told.has(kind(a.date, isStrength(a.sport)))), ...extra] };
}

const firstTraining = () => get<{ date: string | null }>(
	"select min(date) date from (select min(date) date from activity union all select min(date) from past_activity union all select min(date) from session where done and type != 'Repos')"
)!.date;

function open(params: URLSearchParams) {
	const first = firstTraining();
	const { buckets, ...period } = readPeriod(params, TRAINING_VIEWS, 'trimestre', first);
	return { buckets, first, end: earliest(period.date, period.span.to), period };
}

/** What was done between two dates, with the watch or told without it. */
function volume({ sessions, extra }: Views, from: string, to: string) {
	const done = within(sessions, from, to).filter((s) => s.done && s.type !== 'Repos');
	const outings = [
		...done.filter((s) => s.type !== 'Renfo').map((s) => ({ km: s.km ?? 0, min: s.actual_min ?? 0, gain: s.gain_m ?? 0 })),
		...within(extra, from, to).filter((a) => isRun(a.sport)).map((a) => ({ km: (a.distance_m ?? 0) / 1000, min: a.duration_s / 60, gain: a.gain_m ?? 0 }))
	];
	const strength = sum(done.filter((s) => s.type === 'Renfo').map((s) => s.actual_min))
		+ sum(within(extra, from, to).filter((a) => isStrength(a.sport)).map((a) => a.duration_s)) / 60;
	return {
		km: sum(outings.map((o) => o.km)), gain: Math.round(sum(outings.map((o) => o.gain))),
		min: Math.round(sum(outings.map((o) => o.min)) + strength), runs: outings.length,
		longest_km: Math.max(0, ...outings.map((o) => o.km)), longest_min: Math.round(Math.max(0, ...outings.map((o) => o.min)))
	};
}

/** Distance, time and climb of a period, bar by bar, with what the plan still holds. */
export function volumeHistory(params: URLSearchParams) {
	const { buckets, first, end, period: { previous, ...period } } = open(params);
	const { date, view, span, newer } = period;
	const views = load(previous.from, span.to);
	const byDay = buckets[0].from === buckets[0].to;
	const ahead = view === 'trimestre' && !newer ? Array.from({ length: AHEAD }, (_, i) => ({ from: addDays(span.to, i * 7 + 1), to: addDays(span.to, i * 7 + 7) })) : [];
	const planned = sessionsBetween(date, ahead.at(-1)?.to ?? span.to).filter((s) => !s.done && s.type !== 'Repos');
	const bar = (b: Span) => ({ ...b, ...volume(views, b.from, b.to), planned: b.to < date ? 0 : sum(within(planned, b.from, b.to).map((s) => s.planned_min)) });
	const bars = buckets.map(bar);
	const later = ahead.map(bar);

	const now = volume(views, span.from, end);
	const start = latest(span.from, first ?? date);
	const days = daysBetween(start, end) + 1;
	const full = bars.filter((b) => b.to < date && first !== null && b.from >= first);
	const average = (value: (unit: Unit) => number) => ({ km: value('km'), min: value('min'), gain: value('gain') });
	return {
		...period, byDay, bars, ahead: later.some((b) => b.planned) ? later : [], now,
		before: first !== null && first <= previous.from ? volume(views, previous.from, earliest(previous.to, addDays(previous.from, daysBetween(span.from, end)))) : null,
		week: days >= MIN_DAYS ? average((unit) => (now[unit] / days) * 7) : null,
		mean: !byDay && full.length > 1 ? average((unit) => sum(full.map((b) => b[unit])) / full.length) : null
	};
}
export type Unit = 'km' | 'min' | 'gain';

/** The next long runs of the plan, and the longest outing of the last four weeks. */
export function longRuns(date: string) {
	return {
		longest_min: volume(load(addDays(date, 1 - PERIOD), date), addDays(date, 1 - PERIOD), date).longest_min,
		next: sessionsBetween(date, addDays(date, 60)).filter((s) => s.type === 'Sortie longue' && !s.done && s.planned_min).slice(0, 3)
			.map(({ id, date, planned_min }) => ({ id, date, min: planned_min! }))
	};
}

/** The effort the pace is brought back to, as a share of the heart-rate reserve. */
const EASY_EFFORT = 0.62;
/** Too far from that effort, the correction would weigh more than the run itself. */
const MAX_GAP = 0.13;
const MIN_RUN_S = 20 * 60;
/** Days between two points of the curve. */
const STEPS: Partial<Record<View, number>> = { mois: 7, annee: 28 };
const STEP = 14;
const MIN_RUNS = 3;

const isIndoor = (sport: string) => /treadmill|indoor|virtual/.test(sport);
/** A run that no session explains is taken as easy when nothing in it looks like a hard effort. */
const isSteady = (a: Outing) => a.hr !== null && (a.hr_max ?? a.hr) - a.hr <= 26 && (a.te_anaerobic ?? 0) < 0.5;
const isHilly = (a: Outing) => (a.gain_m ?? 0) > ((a.distance_m ?? 0) / 1000) * 15;

function easyRuns({ sessions, extra }: Views) {
	const planned = sessions.filter((s) => isEasyType(s.type)).flatMap((s) => s.activities.map((a) => ({ a: a as Outing, session: s as SessionView | null })));
	const others = extra.filter(isSteady).map((a) => ({ a, session: null }));
	return [...planned, ...others].filter(({ a }) => isRun(a.sport) && a.hr !== null).sort((x, y) => x.a.date.localeCompare(y.a.date));
}

const median = (values: number[]) => {
	const sorted = values.toSorted((a, b) => a - b);
	const middle = sorted.length >> 1;
	return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/** Seconds per kilometre at one and the same heart rate, and how each easy run sits against the ceiling of zone 2. */
export function easyHistory(params: URLSearchParams) {
	const { buckets, end, period: { previous: _, ...period } } = open(params);
	const { view, span } = period;
	const views = load(addDays(span.from, -PERIOD), end);
	const zones = heartZones();
	const max = zones?.max ?? get<{ hr: number | null }>("select max(hr_max) hr from activity where sport like '%running'")!.hr;
	const rest = zones?.resting ?? get<{ hr: number | null }>('select avg(rhr) hr from (select rhr from day where rhr is not null order by date desc limit 30)')!.hr;
	const found = easyRuns(views);
	const at = max && rest && max > rest ? Math.round((rest + EASY_EFFORT * (max - rest)) / 5) * 5 : null;
	const runs = at === null ? [] : found.flatMap(({ a }) => {
		const speed = a.gap_speed ?? a.speed;
		if (!speed || speed < 1 || a.duration_s < MIN_RUN_S || isIndoor(a.sport) || isHilly(a)) return [];
		if (Math.abs(a.hr! - at) > MAX_GAP * (max! - rest!)) return [];
		return [{ date: a.date, pace: (1000 / speed) * ((a.hr! - rest!) / (at - rest!)) }];
	});
	const step = STEPS[view] ?? STEP;
	const count = Math.floor(daysBetween(span.from, end) / step) + 1;
	const line = Array.from({ length: count }, (_, i) => addDays(end, (i - count + 1) * step)).flatMap((day) => {
		const recent = within(runs, addDays(day, 1 - PERIOD), day);
		return recent.length >= MIN_RUNS ? [{ date: day, pace: median(recent.map((r) => r.pace)) }] : [];
	});
	const ceiling = zones && zoneBounds(zones)[1].to;
	const easy = found.filter(({ a }) => a.date >= span.from).map(({ a, session }) => ({
		// Older outings have no page.
		href: a.past ? null : session ? `/seance/${session.id}` : `/activite/${a.id}`, date: a.date, hr: Math.round(a.hr!),
		title: session?.title ?? a.name, note: session?.feeling ?? null
	}));
	const over = ceiling === null ? [] : easy.filter((r) => r.hr > ceiling);
	return {
		...period, end, at, line, runs: runs.filter((r) => r.date >= span.from), ceiling, total: easy.length, over: over.length,
		// One by one over a month, counted by bar beyond.
		each: view === 'mois' ? easy.map(({ date, hr }) => ({ date, hr })) : null,
		bars: buckets.map((b) => {
			const [all, high] = [within(easy, b.from, b.to).length, within(over, b.from, b.to).length];
			return { ...b, under: all - high, over: high };
		}),
		worst: over.flatMap((r) => (r.href ? [{ ...r, href: r.href }] : [])).sort((a, b) => b.hr - a.hr).slice(0, 3)
	};
}

/** The muscles of a session's circuits. Null when none of its exercises is known. */
function worked(session: Pick<SessionView, 'blocks'>): Set<Muscle> | null {
	const names = session.blocks.flatMap((b) => (b.circuit ? (getCircuit(b.circuit)?.exercises ?? []) : []));
	const muscles = new Set(names.flatMap((e) => findExercise(e.name)?.works ?? []));
	return muscles.size ? muscles : null;
}
const ROWS = {
	core: (m: Set<Muscle> | null) => m?.has('core'),
	legs: (m: Set<Muscle> | null) => m && (m.has('thighs') || m.has('calves')),
	other: (m: Set<Muscle> | null) => !m || !(m.has('core') || m.has('thighs') || m.has('calves'))
};
/** Weeks of the plan shown after the current period. */
const STRENGTH_AHEAD = 3;

export function strengthHistory(params: URLSearchParams) {
	const { buckets, first, end, period: { previous: _, ...period } } = open(params);
	const { date, view, span, newer } = period;
	const start = weekStart(span.from);
	const weeks = view === 'mois' ? Array.from({ length: Math.ceil((daysBetween(start, span.to) + 1) / 7) }, (_, i) => ({ from: addDays(start, i * 7), to: addDays(start, i * 7 + 6) })) : buckets;
	const ahead = !newer && (view === 'mois' || view === 'trimestre') ? STRENGTH_AHEAD : 0;
	const columns = [...weeks, ...Array.from({ length: ahead }, (_, i) => ({ from: addDays(weeks.at(-1)!.to, i * 7 + 1), to: addDays(weeks.at(-1)!.to, i * 7 + 7) }))];

	const { sessions, extra } = load(columns[0].from, columns.at(-1)!.to);
	const planned = sessions.filter((s) => s.type === 'Renfo');
	const list = [
		...planned.map((s) => ({ date: s.date, done: !!s.done, min: s.actual_min ?? s.planned_min ?? 0, muscles: worked(s) })),
		...extra.filter((a) => isStrength(a.sport)).map((a) => ({ date: a.date, done: true, min: Math.round(a.duration_s / 60), muscles: null }))
	];
	const rows = (Object.keys(ROWS) as (keyof typeof ROWS)[]).map((key) => ({
		key, cells: columns.map(({ from, to }) => {
			const inside = within(list, from, to).filter((s) => ROWS[key](s.muscles));
			const open = inside.filter((s) => !s.done);
			return { done: inside.length - open.length, planned: open.filter((s) => s.date >= date).length, missed: open.filter((s) => s.date < date).length };
		})
	})).filter((row) => row.cells.some((c) => c.done || c.planned || c.missed));
	const done = within(list, span.from, end).filter((s) => s.done);
	const known = done.some((s) => s.muscles);
	const days = daysBetween(latest(span.from, first ?? date), end) + 1;
	return {
		...period, columns, rows, sessions: done.length, min: sum(done.map((s) => s.min)),
		week: days >= MIN_DAYS ? (done.length / days) * 7 : null,
		legs: known ? done.filter((s) => ROWS.legs(s.muscles)).length : null,
		muscles: known ? (Object.keys(MUSCLES) as Muscle[]).map((key) => ({ key, sessions: done.filter((s) => s.muscles?.has(key)).length })).sort((a, b) => b.sessions - a.sessions) : [],
		next: newer ? [] : sessionsBetween(date, addDays(date, PERIOD)).filter((s) => s.type === 'Renfo' && !s.done).slice(0, 2).map((s) => ({
			id: s.id, date: s.date, title: s.title, min: s.planned_min, rounds: s.blocks.find((b) => b.circuit)?.reps ?? null
		}))
	};
}

/** The three lines of the list, on their usual period. */
export function trainingSummary() {
	const usual = new URLSearchParams();
	const [volume, easy, strength] = [volumeHistory(usual), easyHistory(usual), strengthHistory(new URLSearchParams({ vue: 'mois' }))];
	return {
		km: volume.bars.at(-1)!.km, km_week: volume.week?.km ?? null, km_bars: volume.bars.map((b) => b.km),
		at: easy.at, pace: easy.line.at(-1)?.pace ?? null, pace_line: easy.line.map((p) => p.pace),
		strength: strength.sessions, legs: strength.legs
	};
}
