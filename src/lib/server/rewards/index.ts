/** What makes the end of a session satisfying. See docs/recompenses.md for the choices behind it. */
import { addDays, daysBetween, today, weekStart } from '../../dates.js';
import { locale } from '../../i18n/index.js';
import type { FactKind, Reward, Skill, Streak, WeekCount } from '../../rewards.js';
import type { Total } from '../../share/figures.js';
import { isIndoor } from '../../sports.js';
import type { Activity, Session, Track } from '../../types.js';
import { all, dataVersion, get, run } from '../db.js';
import { averageHr } from '../effort.js';
import { syncStatus } from '../watch/sync.js';
import { listIssues } from '../issues.js';
import { fuelTests } from '../nutrition.js';
import { viewSessions } from '../overview.js';
import { flatRuns } from '../recording.js';
import { listRaces } from '../races.js';
import { getActivity, isRated, isRun, isStrength, isTraining, matchActivities } from '../sessions.js';
import { isDone, isPlanned, type Entry, type Pause, type PlanEntry } from './entry.js';
import { pickFacts, pickTip } from './facts.js';
import { raceReplay } from './race.js';
import { computeSkills, goalsOf } from './skills.js';
import { computeStreak } from './streak.js';
import { countWeek } from './week.js';

/** An older session is not worth a surprise any more. */
const FRESH_DAYS = 3;
const PROFILE_POINTS = 60;

/**
 * Keeps the last result of a read derived from the database, as long as no write has moved it.
 * The whole history is re-read only when something changed, not on every visit.
 * `compute` runs without awaiting, so nothing can write between its reads and the version kept.
 */
function memo<A extends unknown[], R>(compute: (...args: A) => R, key: (...args: A) => string) {
	let held: { version: number; key: string; value: R } | undefined;
	return (...args: A): R => {
		const version = dataVersion();
		const k = key(...args);
		if (held?.version === version && held.key === k) return held.value;
		const value = compute(...args);
		// A read can write (filling old best times): keep the version as it stands after.
		held = { version: dataVersion(), key: k, value };
		return value;
	};
}

export interface RecordedEntry extends Entry { session: Session | null; activities: Activity[] }
export interface Source { entries: RecordedEntry[]; pauses: Pause[] }

const readPauses = (): Pause[] => listIssues().filter((i) => i.kind === 'illness' || i.kind === 'pain');

/** The whole plan, with what was done outside it. */
function computeEntries(date: string): Source {
	// The plan's first day, or the watch's for someone who has no plan yet.
	const first = get<{ date: string | null }>('select coalesce((select min(date) from session), (select min(date) from activity)) date')!.date;
	const last = get<{ date: string | null }>('select max(date) date from session')!.date ?? date;
	const end = addDays(weekStart(date), 6);
	const source: Source = { entries: [], pauses: [] };
	source.pauses = readPauses();
	if (!first) return source;

	const { sessions, extra } = viewSessions(first, last > end ? last : end);
	const bests = new Map(flatRuns(first, end).map((a) => [a.id, a.best]));
	const fuels = new Map(fuelTests().map((f) => [f.session_id, f]));
	for (const s of sessions) {
		const runs = s.activities.filter((a) => isRun(a.sport));
		const key = `s${s.id}`;
		source.entries.push({
			session: s, activities: s.activities,
			key, date: s.date, at: s.activities[0]?.start ?? `${s.date} 12:0${s.position}`,
			type: s.type, strength: s.type === 'Renfo', planned_min: s.planned_min,
			done: Boolean(s.done), minutes: s.actual_min, km: s.km, gain_m: s.gain_m,
			hr: averageHr(runs.length ? runs : s.activities), easy: s.easy,
			best: s.type === 'Qualité' || s.type === 'Course' ? (runs.map((a) => bests.get(a.id)).find(Boolean) ?? null) : null,
			indoor: runs.some((a) => isIndoor(a.sport)), fuel: fuels.get(s.id) ?? null,
			goals: goalsOf(s, fuels.get(s.id) ?? null)
		});
	}
	for (const a of extra.filter((a) => isTraining(a.sport))) {
		const key = `a${a.id}`;
		source.entries.push({
			session: null, activities: [a],
			key, date: a.date, at: a.start, type: null, strength: isStrength(a.sport), planned_min: null,
			done: true, minutes: Math.round(a.duration_s / 60), km: isRun(a.sport) && a.distance_m ? a.distance_m / 1000 : null,
			gain_m: isRun(a.sport) ? a.gain_m : null, hr: a.hr, easy: null, best: null,
			indoor: isIndoor(a.sport), fuel: null, goals: []
		});
	}
	source.entries.sort((a, b) => a.at.localeCompare(b.at));
	return source;
}

/** The whole plan, with what was done outside it. Kept while the data does not move. */
export const readEntries = memo(computeEntries, (date: string) => `${locale()} ${date}`);

/** The same, with only what levels, streak and week look at: Today opens often, and each year makes the plan longer. */
function readPlan(since = ''): (PlanEntry & { recorded: boolean })[] {
	const sessions = all<Pick<Session, 'id' | 'date' | 'position' | 'type' | 'planned_min' | 'actual_min' | 'done'> & { blocks: string }>(
		'select id, date, position, type, planned_min, actual_min, done, blocks from session where date >= ? order by date, position, id', since
	);
	const activities = all<Pick<Activity, 'id' | 'date' | 'start' | 'sport' | 'duration_s'>>(
		'select id, date, start, sport, duration_s from activity where date >= max(?, coalesce((select min(date) from session), \'\')) order by start', since
	);
	const sessionsByDay = Map.groupBy(sessions, (s) => s.date), activitiesByDay = Map.groupBy(activities, (a) => a.date);
	const fuels = new Map(fuelTests().map((f) => [f.session_id, f]));
	const used = new Set<string>();
	const planned = sessions.map((row) => {
		const s = { ...row, blocks: (row.blocks === '[]' ? [] : JSON.parse(row.blocks)) as Session['blocks'] };
		const matched = matchActivities(s, sessionsByDay.get(s.date)!, activitiesByDay.get(s.date) ?? []);
		matched.forEach((a) => used.add(a.id));
		return {
			key: `s${s.id}`, date: s.date, at: matched[0]?.start ?? `${s.date} 12:0${s.position}`, type: s.type,
			done: Boolean(s.done), minutes: s.actual_min, recorded: matched.length > 0,
			goals: goalsOf(s, fuels.get(s.id) ?? null)
		};
	});
	const outside = activities.filter((a) => !used.has(a.id) && isTraining(a.sport)).map((a) => (
		{ key: `a${a.id}`, date: a.date, at: a.start, type: null, done: true, minutes: Math.round(a.duration_s / 60), recorded: true, goals: [] }
	));
	return [...planned, ...outside];
}

function recording(activities: Activity[]) {
	for (const a of activities) {
		const track = JSON.parse(getActivity(a.id)?.track ?? 'null') as Track | null;
		if (track && track.points.length >= 2) return track;
	}
	return null;
}

function elevations({ points }: Track): number[] {
	const step = (points.length - 1) / (Math.min(PROFILE_POINTS, points.length) - 1);
	return Array.from({ length: Math.min(PROFILE_POINTS, points.length) }, (_, i) => Math.round(points[Math.round(i * step)][1]));
}

const lastKinds = (key: string) =>
	JSON.parse(get<{ kinds: string }>('select kinds from reward where key != ? order by seen_at desc limit 1', key)?.kinds ?? '[]') as FactKind[];

/** The preparation `date` belongs to: after the last main race, up to the next one. */
function skillsOn(entries: PlanEntry[], pauses: Pause[], date: string): Skill[] {
	const races = listRaces();
	const main = races.filter((r) => r.main).map((r) => r.date).sort();
	const from = main.filter((d) => d < date).at(-1) ?? '';
	const to = main.find((d) => d >= date) ?? races.map((r) => r.date).sort().at(-1) ?? '';
	return computeSkills(entries.filter((e) => e.date > from && (to < date || e.date <= to)), pauses, date);
}

/** What the runner earned with one session, as it stood just after it. */
function buildReward(entry: RecordedEntry, { entries, pauses }: Source): Reward {
	const position = entries.indexOf(entry);
	const earlier = entries.slice(0, position);
	// What came later was still ahead: planned, not done.
	const then = [...earlier, entry, ...entries.slice(position + 1).filter((e) => e.type !== null).map((e) => ({ ...e, done: false }))];
	const inPlan = isPlanned(entry) && isDone(entry);
	const before = inPlan ? skillsOn(then.map((e) => (e === entry ? { ...e, done: false } : e)), pauses, entry.date) : [];
	const had = new Set(before.flatMap((s) => s.levels.filter((l) => l.passed).map((l) => `${s.key} ${l.id}`)));
	const skills = inPlan ? skillsOn(then, pauses, entry.date).map((s) => ({
		...s, levels: s.levels.map((l) => ({ ...l, fresh: l.passed && !had.has(`${s.key} ${l.id}`) }))
	})) : [];
	const upcoming = listRaces().filter(r => r.date >= entry.date);
	const race = upcoming.find(r => r.main) ?? upcoming[0];
	const { session, activities } = entry;
	// When a warm-up was recorded separately, keep the line and the highlights on the same run.
	const runs = entry.type === 'Course'
		? activities.filter((a) => isRun(a.sport)).sort((a, b) => (b.distance_m ?? 0) - (a.distance_m ?? 0)).slice(0, 1)
		: activities;
	const track = entry.strength ? null : recording(runs);
	const timed = entry.type === 'Course' && session?.auto && activities.length > 1 ? runs[0] : null;

	return {
		key: entry.key, type: entry.type,
		minutes: timed ? Math.round(timed.duration_s / 60) : entry.minutes,
		km: timed ? (timed.distance_m ? timed.distance_m / 1000 : null) : entry.km,
		gain_m: timed ? timed.gain_m : entry.gain_m, hr: timed ? timed.hr : entry.hr,
		date: entry.date, title: session?.title ?? activities[0].name, coach: session?.coach ?? null,
		sessionId: session?.id ?? null,
		activityId: [...runs].sort((a, b) => (b.distance_m ?? 0) - (a.distance_m ?? 0) || b.duration_s - a.duration_s)[0]?.id ?? null, rated: session ? isRated(session) : false,
		profile: track ? elevations(track) : null,
		raceReplay: session?.type === 'Course' ? raceReplay(session, runs[0], track) : null,
		skills, before: Object.fromEntries(before.map((s) => [s.key, s.fill])), week: countWeek(then, pauses, entry.date, entry.date),
		streak: computeStreak(then, pauses, entry.date),
		facts: pickFacts(entry, earlier, lastKinds(entry.key)),
		tip: pickTip(entry),
		race: race ? { name: race.name, in_days: daysBetween(entry.date, race.date) } : null
	};
}

/** For the Day screen: the levels, the streak, and a recent session not celebrated yet. */
function computeRewardsOn(date: string): { skills: Skill[]; count: WeekCount; streak: Streak | null; reward: Reward | null } {
	const from = addDays(date, -FRESH_DAYS);
	const recent = readPlan(from);
	const seen = new Set(all<{ key: string }>('select key from reward').map((r) => r.key));
	// Told to the assistant before the watch synced: the figures will be here in a moment.
	const { connected } = syncStatus();
	const waiting = (e: (typeof recent)[number]) => connected && e.date === date && !e.recorded;
	const pending = recent.filter(e => e.date <= date && isDone(e) && !seen.has(e.key) && !waiting(e))
		.sort((a, b) => a.at.localeCompare(b.at));
	// Start with the latest day, preserving the order of multiple sessions on that day.
	const fresh = pending.find(e => e.date === pending.at(-1)?.date);
	// A recap needs the whole history in full, records included: it is then read once, for everything.
	const source = fresh && readEntries(date);
	const entries = source?.entries ?? readPlan(), pauses = source?.pauses ?? readPauses();
	return {
		skills: skillsOn(entries, pauses, date),
		count: countWeek(entries, pauses, date, date),
		streak: computeStreak(entries, pauses, date),
		reward: source ? buildReward(source.entries.find((e) => e.key === fresh.key)!, source) : null
	};
}

/** The same, kept while the data does not move: Today opens often, and the history only changes on a write. */
export const rewardsOn = memo(computeRewardsOn, (date: string) => `${locale()} ${date}`);

/** The reward of one session, to see it again. */
export function rewardFor(key: string, date: string): Reward | null {
	const source = readEntries(date);
	const entry = source.entries.find((e) => e.key === key && isDone(e));
	return entry ? buildReward(entry, source) : null;
}

/** The week of `date`: what it adds up to, and the levels at its end. Null before its first session. */
export function weekToShare(date: string, source?: Source): { start: string; skills: Skill[]; total: Total } | null {
	const { entries, pauses } = source ?? readEntries(date);
	const start = weekStart(date);
	const end = addDays(start, 6);
	const now = today();
	const sessions = entries.filter((e) => isPlanned(e) && isDone(e) && e.date >= start && e.date <= end);
	if (!sessions.length) return null;
	const skills = skillsOn(entries, pauses, end < now ? end : now)
		.map((s) => ({ ...s, levels: s.levels.map((l) => ({ ...l, fresh: l.passed && l.date >= start })) }));
	if (!skills.length) return null;
	const sum = (value: (e: RecordedEntry) => number | null) => sessions.reduce((total, e) => total + (value(e) ?? 0), 0);
	return { start, skills, total: {
		sessions: sessions.length, seconds: sum((e) => e.minutes) * 60,
		distance_m: sum((e) => e.km) * 1000, gain_m: Math.round(sum((e) => e.gain_m))
	} };
}

/** For the Race screen: every level, and the races to live again. */
export function progressOn(date: string, source?: Source) {
	const { entries, pauses } = source ?? readEntries(date);
	const finishes = entries.flatMap(e => e.session?.type === 'Course' && isDone(e) && e.date <= date
		? [{ id: e.session.id, title: e.session.title, date: e.date }] : []);
	return { skills: skillsOn(entries, pauses, date), finishes: finishes.reverse() };
}

export function markSeen(key: string, kinds: string[]) {
	run(
		'insert into reward (key, kinds, seen_at) values (?, ?, ?) on conflict (key) do nothing',
		key, JSON.stringify(kinds), Date.now()
	);
}
