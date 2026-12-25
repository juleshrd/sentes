/** What makes the end of a session satisfying. See docs/recompenses.md for the choices behind it. */
import { addDays, daysBetween, today, weekStart } from '../../dates.js';
import type { Cairn, FactKind, Reward, Streak } from '../../rewards.js';
import type { Total } from '../../share/figures.js';
import type { Activity, Session, Track, Week } from '../../types.js';
import { all, get, run } from '../db.js';
import { easyShare } from '../effort.js';
import { syncStatus } from '../watch/sync.js';
import { listIssues } from '../issues.js';
import { fuelTests } from '../nutrition.js';
import { viewSessions } from '../overview.js';
import { listRaces } from '../races.js';
import { getActivity, isRated, isRun, isStrength, isTraining } from '../sessions.js';
import { computeCairn } from './cairn.js';
import { isDone, type Entry, type Pause } from './entry.js';
import { pickFacts, pickTip } from './facts.js';
import { raceReplay } from './race.js';
import { computeStreak } from './streak.js';

/** An older session is not worth a surprise any more. */
const FRESH_DAYS = 3;
const PROFILE_POINTS = 60;

interface RecordedEntry extends Entry { session: Session | null; activities: Activity[] }
interface Source { entries: RecordedEntry[]; pauses: Pause[] }

function heartRate(activities: Activity[]): number | null {
	const measured = activities.filter((a) => a.hr !== null);
	const seconds = measured.reduce((total, a) => total + a.duration_s, 0);
	return seconds ? measured.reduce((total, a) => total + a.hr! * a.duration_s, 0) / seconds : null;
}

/** The whole plan up to the end of the week of `date`, with what was done outside it. */
function readEntries(date: string): Source {
	// The plan's first day, or the watch's for someone who has no plan yet.
	const first = get<{ date: string | null }>('select coalesce((select min(date) from session), (select min(date) from activity)) date')!.date;
	const source: Source = { entries: [], pauses: [] };
	source.pauses = listIssues().filter((i) => i.kind === 'illness' || i.kind === 'pain');
	if (!first) return source;

	const { sessions, extra } = viewSessions(first, addDays(weekStart(date), 6));
	const fuels = new Map(fuelTests().map((f) => [f.session_id, f]));
	for (const s of sessions) {
		const runs = s.activities.filter((a) => isRun(a.sport));
		const key = `s${s.id}`;
		source.entries.push({
			session: s, activities: s.activities,
			key, date: s.date, at: s.activities[0]?.start ?? `${s.date} 12:0${s.position}`,
			type: s.type, strength: s.type === 'Renfo', planned_min: s.planned_min,
			done: Boolean(s.done), minutes: s.actual_min, km: s.km, gain_m: s.gain_m,
			hr: heartRate(runs.length ? runs : s.activities), easy_share: s.easy_share,
			indoor: runs.some((a) => /treadmill|indoor/.test(a.sport)), fuel: fuels.get(s.id) ?? null
		});
	}
	for (const a of extra.filter((a) => isTraining(a.sport))) {
		const key = `a${a.id}`;
		source.entries.push({
			session: null, activities: [a],
			key, date: a.date, at: a.start, type: null, strength: isStrength(a.sport), planned_min: null,
			done: true, minutes: Math.round(a.duration_s / 60), km: isRun(a.sport) && a.distance_m ? a.distance_m / 1000 : null,
			gain_m: isRun(a.sport) ? a.gain_m : null, hr: a.hr, easy_share: isRun(a.sport) ? easyShare([a]) : null,
			indoor: /treadmill|indoor/.test(a.sport), fuel: null
		});
	}
	source.entries.sort((a, b) => a.at.localeCompare(b.at));
	return source;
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

/** What the runner earned with one session, as it stood just after it. */
function buildReward(entry: RecordedEntry, { entries, pauses }: Source): Reward {
	const position = entries.indexOf(entry);
	const earlier = entries.slice(0, position);
	// What came later was still ahead: planned, not done.
	const then = [...earlier, entry, ...entries.slice(position + 1).filter((e) => e.type !== null).map((e) => ({ ...e, done: false }))];
	const cairn = computeCairn(then, pauses, entry.date, entry.date);
	const stone = cairn.stones.find((s) => s.key === entry.key) ?? null;
	const upcoming = listRaces().filter(r => r.date >= entry.date);
	const race = upcoming.find(r => r.main) ?? upcoming[0];
	const { session, activities } = entry;
	// When a warm-up was recorded separately, keep the line and the highlights on the same run.
	const runs = entry.type === 'Course'
		? activities.filter((a) => isRun(a.sport)).sort((a, b) => (b.distance_m ?? 0) - (a.distance_m ?? 0)).slice(0, 1)
		: activities;
	const track = entry.strength ? null : recording(runs);
	const timed = entry.type === 'Course' && session?.auto && activities.length > 1 ? runs[0] : null;

	const end = addDays(cairn.start, 6);
	const weeks = [...Map.groupBy(then.filter(e => e.type && e.date <= end), e => weekStart(e.date))]
		.map(([start, days]) => ({ start, complete: computeCairn(days, pauses, start, entry.date).complete }));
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
		stone, cairn, completed: stone !== null && cairn.complete,
		streak: computeStreak(then, pauses, entry.date),
		facts: pickFacts(entry, earlier, lastKinds(entry.key)),
		tip: pickTip(entry),
		path: { weeks, race: race ? { name: race.name, in_days: daysBetween(entry.date, race.date) } : null }
	};
}

/** For the Day screen: the week's cairn, the streak, and a recent session not celebrated yet. */
export function rewardsOn(date: string): { cairn: Cairn; streak: Streak | null; reward: Reward | null } {
	const source = readEntries(date);
	const seen = new Set(all<{ key: string }>('select key from reward').map((r) => r.key));
	// Told to the assistant before the watch synced: the figures will be here in a moment.
	const { connected } = syncStatus();
	const waiting = (e: RecordedEntry) => connected && e.date === date && !e.activities.length;
	const from = addDays(date, -FRESH_DAYS);
	const pending = source.entries.filter(e => e.date >= from && e.date <= date && isDone(e) && !seen.has(e.key) && !waiting(e));
	// Start with the latest day, preserving the order of multiple sessions on that day.
	const fresh = pending.find(e => e.date === pending.at(-1)?.date);
	return {
		cairn: computeCairn(source.entries, source.pauses, date, date),
		streak: computeStreak(source.entries, source.pauses, date),
		reward: fresh ? buildReward(fresh, source) : null
	};
}

/** The reward of one session, to see it again. */
export function rewardFor(key: string, date: string): Reward | null {
	const source = readEntries(date);
	const entry = source.entries.find((e) => e.key === key && isDone(e));
	return entry ? buildReward(entry, source) : null;
}

/** The cairn of the week of `date`, with what its sessions add up to. Null before the first stone. */
export function weekToShare(date: string): { cairn: Cairn; total: Total } | null {
	const { entries, pauses } = readEntries(date);
	const cairn = computeCairn(entries, pauses, date, today());
	if (!cairn.stones.length) return null;
	const laid = new Set(cairn.stones.map((s) => s.key));
	const sessions = entries.filter((e) => laid.has(e.key));
	const sum = (value: (e: RecordedEntry) => number | null) => sessions.reduce((total, e) => total + (value(e) ?? 0), 0);
	return { cairn, total: {
		sessions: sessions.length, seconds: sum((e) => e.minutes) * 60,
		distance_m: sum((e) => e.km) * 1000, gain_m: Math.round(sum((e) => e.gain_m))
	} };
}

/** Completed weeks are collected with their actual stones, even when the plan changes phase. */
export function collectionOn(date: string) {
	const { entries, pauses } = readEntries(date);
	const weeks = new Map(all<Week>('select * from week').map(w => [w.start, w]));
	const races = listRaces();
	const groups = Map.groupBy(entries.filter(e => e.type !== null), e => weekStart(e.date));
	const cairns = [];
	for (const [start, days] of groups) {
		const cairn = computeCairn(days, pauses, start, date);
		if (!cairn.complete) continue;
		const race = races.find(r => r.main && r.date >= start) ?? races.find(r => r.date >= start);
		cairns.push({ cairn, phase: weeks.get(start)?.phase, goal: weeks.get(start)?.goal, race: race?.name });
	}
	const finishes = entries.flatMap(e => e.session?.type === 'Course' && isDone(e) && e.date <= date
		? [{ id: e.session.id, title: e.session.title, date: e.date }] : []);
	return { cairns: cairns.reverse(), finishes: finishes.reverse() };
}

export function markSeen(key: string, kinds: string[]) {
	run(
		'insert into reward (key, kinds, seen_at) values (?, ?, ?) on conflict (key) do nothing',
		key, JSON.stringify(kinds), Date.now()
	);
}
