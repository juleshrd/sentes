/** The training half of the fitness screens: volume, easy pace and strength. */
import { addDays, weekStart } from '../dates.js';
import { findExercise, MUSCLES, type Muscle } from '../exercises.js';
import type { Activity } from '../types.js';
import { getCircuit } from './circuits.js';
import { get } from './db.js';
import { isEasyType } from './effort.js';
import type { SessionView, viewSessions } from './overview.js';
import { isRun, isStrength, sessionsBetween } from './sessions.js';
import { heartZones, zoneBounds } from './zones.js';

export const WEEKS = 12;
const AHEAD = 4;
const PERIOD = 28;
type Views = ReturnType<typeof viewSessions>;

const sum = (values: (number | null | undefined)[]) => values.reduce<number>((a, b) => a + (b ?? 0), 0);
const within = <T extends { date: string }>(rows: T[], from: string, to: string) => rows.filter((r) => r.date >= from && r.date <= to);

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

export function trainingWeeks(views: Views, date: string) {
	const current = weekStart(date);
	const first = get<{ date: string | null }>("select min(date) date from (select date from activity union all select date from session where done and type != 'Repos')")!.date ?? date;
	const started = weekStart(first);
	const weeks = Array.from({ length: WEEKS }, (_, i) => addDays(current, (i - WEEKS + 1) * 7))
		.filter((start) => start >= started || start === current)
		.map((start) => ({ start, ...volume(views, start, addDays(start, 6)) }));
	const planned = sessionsBetween(date, addDays(current, AHEAD * 7 + 6)).filter((s) => !s.done && s.type !== 'Repos');
	const minutes = (from: string, to: string) => sum(within(planned, from, to).map((s) => s.planned_min));
	const full = weeks.slice(0, -1);
	const mean = (key: 'km' | 'min' | 'gain') => (full.length > 1 ? sum(full.map((w) => w[key])) / full.length : null);
	const ahead = Array.from({ length: AHEAD }, (_, i) => addDays(current, (i + 1) * 7)).map((start) => ({ start, min: minutes(start, addDays(start, 6)) }));
	return {
		weeks, mean: { km: mean('km'), min: mean('min'), gain: mean('gain') },
		left_min: minutes(date, addDays(current, 6)), ahead: ahead.some((w) => w.min) ? ahead : [],
		now: volume(views, addDays(date, 1 - PERIOD), date),
		before: started <= addDays(date, 1 - 2 * PERIOD) ? volume(views, addDays(date, 1 - 2 * PERIOD), addDays(date, -PERIOD)) : null,
		long_runs: sessionsBetween(date, addDays(date, 60)).filter((s) => s.type === 'Sortie longue' && !s.done && s.planned_min).slice(0, 3)
			.map(({ id, date, planned_min }) => ({ id, date, min: planned_min! }))
	};
}

/** The effort the pace is brought back to, as a share of the heart-rate reserve. */
const EASY_EFFORT = 0.62;
/** Too far from that effort, the correction would weigh more than the run itself. */
const MAX_GAP = 0.13;
const MIN_RUN_S = 20 * 60;
const STEP = 14;
const POINTS = 7;
const MIN_RUNS = 3;

const isIndoor = (sport: string) => /treadmill|indoor|virtual/.test(sport);
/** A run that no session explains is taken as easy when nothing in it looks like a hard effort. */
const isSteady = (a: Activity) => a.hr !== null && (a.hr_max ?? a.hr) - a.hr <= 26 && (a.te_anaerobic ?? 0) < 0.5;
const isHilly = (a: Activity) => (a.gain_m ?? 0) > ((a.distance_m ?? 0) / 1000) * 15;

function easyRuns({ sessions, extra }: Views) {
	const planned = sessions.filter((s) => isEasyType(s.type)).flatMap((s) => s.activities.map((a) => ({ a, session: s as SessionView | null })));
	const others = extra.filter(isSteady).map((a) => ({ a, session: null }));
	return [...planned, ...others].filter(({ a }) => isRun(a.sport) && a.hr !== null).sort((x, y) => x.a.start.localeCompare(y.a.start));
}

const median = (values: number[]) => {
	const sorted = values.toSorted((a, b) => a - b);
	const middle = sorted.length >> 1;
	return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/** Seconds per kilometre at one and the same heart rate, and how each easy run sits against the ceiling of zone 2. */
export function easyPace(views: Views, date: string) {
	const zones = heartZones();
	const max = zones?.max ?? get<{ hr: number | null }>("select max(hr_max) hr from activity where sport like '%running'")!.hr;
	const rest = zones?.resting ?? get<{ hr: number | null }>('select avg(rhr) hr from (select rhr from day where rhr is not null order by date desc limit 30)')!.hr;
	const all = easyRuns(views);
	const at = max && rest && max > rest ? Math.round((rest + EASY_EFFORT * (max - rest)) / 5) * 5 : null;
	const runs = at === null ? [] : all.flatMap(({ a }) => {
		const speed = a.gap_speed ?? a.speed;
		if (!speed || speed < 1 || a.duration_s < MIN_RUN_S || isIndoor(a.sport) || isHilly(a)) return [];
		if (Math.abs(a.hr! - at) > MAX_GAP * (max! - rest!)) return [];
		return [{ date: a.date, pace: (1000 / speed) * ((a.hr! - rest!) / (at - rest!)) }];
	});
	const line = Array.from({ length: POINTS }, (_, i) => addDays(date, (i - POINTS + 1) * STEP)).map((day) => {
		const recent = within(runs, addDays(day, 1 - PERIOD), day);
		return { date: day, pace: recent.length >= MIN_RUNS ? median(recent.map((r) => r.pace)) : null };
	});
	const from = addDays(date, (1 - POINTS) * STEP);
	const ceiling = zones && zoneBounds(zones)[1].to;
	const recent = all.filter(({ a }) => a.date > addDays(date, -PERIOD));
	return {
		at, from, line, runs: runs.filter((r) => r.date >= from), now: line.at(-1)!.pace, before: line.at(-5)!.pace,
		ceiling, recent: recent.map(({ a, session }) => ({
			href: session ? `/seance/${session.id}` : `/activite/${a.id}`, date: a.date, hr: Math.round(a.hr!),
			title: session?.title ?? a.name, note: session?.feeling ?? null
		}))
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
export type StrengthMark = 'done' | 'missed' | 'planned' | null;

export function strengthWork({ sessions, extra }: Views, date: string) {
	const current = weekStart(date);
	const from = addDays(current, -21);
	const loose = extra.filter((a) => isStrength(a.sport)).map((a) => ({ date: a.date, done: true, min: Math.round(a.duration_s / 60), muscles: null as Set<Muscle> | null }));
	const past = sessions.filter((s) => s.type === 'Renfo' && s.date <= date);
	const coming = sessionsBetween(addDays(date, 1), addDays(current, AHEAD * 7 + 6)).filter((s) => s.type === 'Renfo');
	const list = [...[...past, ...coming].map((s) => ({ date: s.date, done: !!s.done, min: s.actual_min ?? s.planned_min ?? 0, muscles: worked(s) })), ...loose];
	const weeks = Array.from({ length: 4 + AHEAD }, (_, i) => addDays(from, i * 7));
	const rows = (Object.keys(ROWS) as (keyof typeof ROWS)[]).map((key) => ({
		key, marks: weeks.map((start): StrengthMark => {
			const inWeek = within(list, start, addDays(start, 6)).filter((s) => ROWS[key](s.muscles));
			return inWeek.some((s) => s.done) ? 'done' : inWeek.some((s) => s.date >= date) ? 'planned' : inWeek.length ? 'missed' : null;
		})
	})).filter((row) => row.marks.some(Boolean));
	const recent = within(list, addDays(date, 1 - PERIOD), date).filter((s) => s.done);
	return {
		weeks, rows, current, sessions: recent.length, min: sum(recent.map((s) => s.min)),
		legs: recent.some((s) => s.muscles) ? recent.filter((s) => ROWS.legs(s.muscles)).length : null,
		muscles: recent.some((s) => s.muscles) ? (Object.keys(MUSCLES) as Muscle[]).map((key) => ({ key, sessions: recent.filter((s) => s.muscles?.has(key)).length })).sort((a, b) => b.sessions - a.sessions) : [],
		next: [...past.filter((s) => s.date === date && !s.done), ...coming].slice(0, 2).map((s) => ({
			id: s.id, date: s.date, title: s.title, min: s.planned_min, rounds: s.blocks.find((b) => b.circuit)?.reps ?? null
		}))
	};
}
