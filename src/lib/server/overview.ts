/** What the Day screen shows and what assistants read first: one source for both. */
import { addDays, daysBetween, weekStart } from '../dates.js';
import { isHilly } from '../terrain.js';
import type { Activity, Day, Fuel, Session } from '../types.js';
import { all } from './db.js';
import { averageHr, easeOf, easyCap, isEasyType, zoneTimes, type Ease } from './effort.js';
import { listIssues } from './issues.js';
import { daysBetweenDates, recoveryOn } from './recovery.js';
import { listRaces } from './races.js';
import { activitiesBetween, getWeek, isRated, isRun, isRunWalk, isStrength, matchActivities, sessionsBetween } from './sessions.js';

/** Steps mean nothing on a day the watch stayed in a drawer. */
export const wasWorn = (day: Pick<Day, 'rhr' | 'stress' | 'sleep_s'>) =>
	day.rhr !== null || day.stress !== null || day.sleep_s !== null;

/** What the runner said, else the watch when it was worn all day. */
export const knownSteps = (day: Day) => day.steps_manual ?? (wasWorn(day) && !day.worn_part ? day.steps : null);

export interface SessionView extends Session {
	activities: Activity[];
	zones: number[] | null;
	/** Easy sessions only, and not those broken up by walking: their average says nothing of the running. */
	easy: Ease | null;
	planned_gh: number | null;
}

/** Sessions of a period with their recordings, and the recordings that match no session. */
export function viewSessions(from: string, to: string) {
	const sessions = sessionsBetween(from, to);
	const activities = activitiesBetween(from, to);
	const sessionsByDay = Map.groupBy(sessions, (s) => s.date);
	const activitiesByDay = Map.groupBy(activities, (a) => a.date);
	const targets = all<Pick<Fuel, 'session_id' | 'planned_gh'>>(
		'select session_id, planned_gh from fuel join session on session.id = fuel.session_id where session.date between ? and ?',
		from, to
	);
	const planned = new Map(targets.map((f) => [f.session_id, f.planned_gh]));
	const cap = easyCap();
	const used = new Set<string>();
	const views = sessions.map((s): SessionView => {
		const matched = matchActivities(s, sessionsByDay.get(s.date)!, activitiesByDay.get(s.date) ?? []);
		matched.forEach((a) => used.add(a.id));
		const runs = matched.filter((a) => isRun(a.sport));
		return {
			...s,
			activities: matched,
			zones: zoneTimes(matched),
			easy: isEasyType(s.type) && !isRunWalk(s) ? easeOf(averageHr(runs), cap) : null,
			planned_gh: planned.get(s.id) ?? null
		};
	});
	return { sessions: views, extra: activities.filter((a) => !used.has(a.id)) };
}

export function weekSummary(date: string) {
	const start = weekStart(date);
	const { sessions, extra } = viewSessions(start, addDays(start, 6));
	const training = sessions.filter((s) => s.type !== 'Repos');
	const sum = (values: (number | null)[]) => values.reduce<number>((a, b) => a + (b ?? 0), 0);
	const extraRuns = extra.filter((a) => isRun(a.sport));
	const measured = [...sessions.flatMap((s) => s.activities), ...extra].filter((a) => isRun(a.sport) && a.distance_m);
	const [metres, seconds] = [sum(measured.map((a) => a.distance_m)), sum(measured.map((a) => a.duration_s))];
	const extraTime = extra.filter((a) => isRun(a.sport) || isStrength(a.sport));
	return {
		start,
		...getWeek(start),
		planned_min: sum(training.map((s) => s.planned_min)),
		done_min: sum(training.map((s) => (s.done ? s.actual_min : 0))) + Math.round(sum(extraTime.map((a) => a.duration_s)) / 60),
		done: training.filter((s) => s.done).length,
		total: training.length,
		km: Math.round((sum(training.map((s) => s.km)) + sum(extraRuns.map((a) => a.distance_m)) / 1000) * 10) / 10,
		gain_m: Math.round(sum(training.map((s) => s.gain_m)) + sum(extraRuns.map((a) => a.gain_m))),
		/** Seconds per kilometre, on a week flat enough for it to mean something. */
		pace_s: metres && !isHilly({ distance_m: metres, gain_m: sum(measured.map((a) => a.gain_m)) }) ? Math.round((seconds * 1000) / metres) : null,
		sessions,
		extra
	};
}

export function overview(date: string) {
	const week = weekSummary(date);
	const days = daysBetweenDates(addDays(date, -14), date);
	const day = days.find((d) => d.date === date);
	const inWeek = date >= week.start;
	return {
		date,
		day,
		days,
		recovery: recoveryOn(date),
		week,
		sessions: inWeek ? week.sessions.filter((s) => s.date === date) : [],
		extra: week.extra.filter((a) => a.date === date),
		unrated: sessionsBetween(addDays(date, -7), date).filter((s) => s.done && !isRated(s)),
		issues: listIssues(true),
		races: listRaces().filter((r) => r.date >= date).map((r) => ({ ...r, in_days: daysBetween(date, r.date) }))
	};
}
