import { isRun } from '../sports.js';
import type { Activity, EffortLevel, Session, SessionTag, Week } from '../types.js';
import { tidyCompanions } from './companions.js';
import { all, get, run } from './db.js';

type Row = Omit<Session, 'blocks' | 'companions' | 'original' | 'tags'> & { blocks: string; companions: string; original: string | null; tags: string };
/** The empty list is the default of these columns: no parse needed for it. */
const list = (json: string) => (json === '[]' ? [] : JSON.parse(json));
const parse = (row: Row): Session => ({
	...row,
	blocks: list(row.blocks),
	companions: list(row.companions),
	original: row.original && JSON.parse(row.original),
	tags: list(row.tags)
});

export const sessionsBetween = (from: string, to: string) =>
	all<Row>('select * from session where date between ? and ? order by date, position, id', from, to).map(parse);
export function getSession(id: number): Session | undefined {
	const row = get<Row>('select * from session where id = ?', id);
	return row && parse(row);
}
export const getWeek = (start: string) => get<Week>('select * from week where start = ?', start);
export const hasPlan = () => get('select 1 from session limit 1') !== undefined;

const ACTIVITY_COLUMNS = `id, source, source_id, date, start, name, sport, place, distance_m, duration_s, moving_s,
	gain_m, loss_m, hr, hr_max, speed, gap_speed, cadence, power, kcal, te, te_anaerobic, z1, z2, z3, z4, z5`;
export const activitiesBetween = (from: string, to: string) =>
	all<Activity>(`select ${ACTIVITY_COLUMNS} from activity where date between ? and ? order by start`, from, to);
export const getActivity = (id: string) =>
	get<Activity & { track: string | null }>(`select ${ACTIVITY_COLUMNS}, track from activity where id = ?`, id);

export { isRun };
export const isStrength = (sport: string) => /strength|cardio|yoga|pilates|core/.test(sport);
const isWalk = (sport: string) => /walking/.test(sport);
const isStairs = (sport: string) => /stair/.test(sport);
/** A long trail is sometimes recorded as a hike. */
const canBeHike = (type: Session['type']) => type === 'Sortie longue' || type === 'Course';
export const isRunWalk = ({ blocks }: Pick<Session, 'blocks'>) => blocks.some((b) => b.kind === 'run_walk');
/** Whether a recording of this sport adds its kilometres to this session. */
export const countsAsRun = ({ type, blocks }: Pick<Session, 'type' | 'blocks'>, sport: string) =>
	isRun(sport) || (isRunWalk({ blocks }) && isWalk(sport)) || (type === 'Escaliers' && isStairs(sport)) || (canBeHike(type) && /hiking/.test(sport));
export const isTraining = (sport: string) => isRun(sport) || isStrength(sport) || /cycling|biking|hiking|swimming|rowing|elliptical|stair/.test(sport);

/**
 * The activities of a day that belong to one of its sessions. Strength never goes into a run, nor a run into strength.
 * Without a run that day, a hike can stand for a long run or a race, any gentle sport for a recovery session, and
 * a walk of about the right length for a session that alternates running and walking.
 */
export function matchActivities<A extends Pick<Activity, 'sport' | 'duration_s'>>(session: Pick<Session, 'id' | 'type' | 'planned_min' | 'blocks'>, siblings: Pick<Session, 'id' | 'type'>[], activities: A[]): A[] {
	const training = activities.filter((a) => isTraining(a.sport));
	const active = siblings.filter((s) => s.type !== 'Repos');
	if (session.type === 'Repos') return [];
	const wantsStrength = session.type === 'Renfo';
	const sameKind = active.filter((s) => (s.type === 'Renfo') === wantsStrength);
	// Two runs on one day are told apart by their order.
	const withStairs = sameKind.some((s) => s.type === 'Escaliers');
	let kind = training.filter((a) => (wantsStrength ? isStrength(a.sport) : isRun(a.sport) || (withStairs && isStairs(a.sport))));
	if (!kind.length && !wantsStrength && sameKind.length === 1) {
		kind = training.filter((a) => (session.type === 'Récup' ? !isStrength(a.sport) : countsAsRun(session, a.sport)));
		if (!kind.length && isRunWalk(session)) {
			// Shorter, it is a stroll of the same day.
			const enough = (session.planned_min ?? 20) * 60 * 0.6;
			kind = activities.filter((a) => isWalk(a.sport) && a.duration_s >= enough).sort((a, b) => b.duration_s - a.duration_s).slice(0, 1);
		}
	}
	if (sameKind.length === 1) return kind;
	const index = sameKind.findIndex((s) => s.id === session.id);
	return index === sameKind.length - 1 ? kind.slice(index) : kind.slice(index, index + 1);
}

/** Said by a person, or counted on the strength screen: more than ticked by the watch. */
export const wasTold = (s: Session) => isRated(s) || s.logged_by !== null || !s.auto || s.blocks.some((b) => b.done_reps);

/** Marks the day's sessions as done from the watch. Never touches what a person entered, nor any rating. */
export function fillFromActivities(date: string) {
	const sessions = sessionsBetween(date, date);
	const activities = activitiesBetween(date, date);
	for (const session of sessions) {
		if (!session.auto) continue;
		const matched = matchActivities(session, sessions, activities);
		if (!matched.length) {
			// Ticked from recordings of the other kind alone, before the two were told apart.
			const others = Math.round(activities.filter((a) => isTraining(a.sport)).reduce((total, a) => total + a.duration_s, 0) / 60);
			if (session.done && others && session.actual_min === others) {
				if (!wasTold(session)) untick(session);
				// The runner did it, but the distance was that of a ride.
				else run('update session set km = null, gain_m = null where id = ?', session.id);
			}
			continue;
		}
		const runs = matched.filter((a) => a.distance_m && countsAsRun(session, a.sport));
		const sum = (pick: (a: Activity) => number | null) => runs.reduce((total, a) => total + (pick(a) ?? 0), 0);
		run(
			'update session set done = 1, actual_min = ?, km = ?, gain_m = ? where id = ?',
			Math.round(matched.reduce((total, a) => total + a.duration_s, 0) / 60),
			runs.length ? Math.round(sum((a) => a.distance_m) / 10) / 100 : null,
			runs.some((a) => a.gain_m !== null) ? Math.round(sum((a) => a.gain_m)) : null,
			session.id
		);
	}
}

const untick = ({ id }: Session) => run('update session set done = 0, actual_min = null, km = null, gain_m = null where id = ?', id);

/**
 * Removes a recording that no longer exists in the watch account. A session it alone had ticked is to do again.
 * One the runner told stays done, with its rating and its figures.
 */
export function removeActivity({ id, date }: Pick<Activity, 'id' | 'date'>) {
	const matchedOn = () => {
		const sessions = sessionsBetween(date, date);
		const activities = activitiesBetween(date, date);
		return sessions.filter((s) => matchActivities(s, sessions, activities).length);
	};
	const before = matchedOn();
	run('delete from activity where id = ?', id);
	const after = new Set(matchedOn().map((s) => s.id));
	for (const session of before) {
		if (after.has(session.id) || !session.done || wasTold(session)) continue;
		untick(session);
		// Done for good later, it deserves its ending.
		run('delete from reward where key = ?', `s${session.id}`);
	}
	fillFromActivities(date);
}

/**
 * After a session moved to another day. Its recording stays on the old one, and counts there: without another
 * on the new day, the watch's figures go. What the runner told stays, and so does a session they said was done.
 */
export function sessionMoved(id: number, to: string) {
	fillFromActivities(to);
	const session = getSession(id)!;
	if (!session.done || !session.auto) return;
	if (matchActivities(session, sessionsBetween(to, to), activitiesBetween(to, to)).length) return;
	if (wasTold(session)) return void run('update session set actual_min = null, km = null, gain_m = null where id = ?', id);
	untick(session);
	// Done for good later, it deserves its ending.
	run('delete from reward where key = ?', `s${id}`);
}

export interface Feedback {
	done?: boolean;
	rating?: number;
	effort?: EffortLevel;
	feeling?: string;
	context?: string;
	/** Codes from SESSION_TAGS. Added to the list unless overwrite; [] with overwrite empties it. */
	tags?: SessionTag[];
	/** Everyone who came along. Empty when the runner was alone after all. */
	companions?: string[];
	coach?: string;
	actual_min?: number;
	km?: number;
	gain_m?: number;
	blocks?: { index: number; done_reps?: number; done_minutes?: number; done_note?: string }[];
}
const FIGURES = ['actual_min', 'km', 'gain_m'] as const;
const FEEDBACK_FIELDS = ['rating', 'effort', 'feeling', 'context', 'coach', ...FIGURES] as const;
const AUTHORED_FIELDS = ['rating', 'feeling', 'context', 'coach', ...FIGURES] as const;

/**
 * Saves what the runner said about a session. A value given earlier is kept, and
 * reported back in `kept`, unless `overwrite` is set.
 */
export function logFeedback(session: Session, feedback: Feedback, author: string, overwrite = false) {
	const kept: string[] = [];
	const values: Record<string, string | number> = {};
	for (const field of FEEDBACK_FIELDS) {
		const value = feedback[field];
		if (value === undefined) continue;
		const fromWatch = session.auto === 1 && FIGURES.includes(field as (typeof FIGURES)[number]);
		if (session[field] !== null && session[field] !== value && !overwrite && !fromWatch) kept.push(field);
		else values[field] = value;
	}
	if (feedback.tags) {
		values.tags = JSON.stringify([...new Set([...(overwrite ? [] : session.tags), ...feedback.tags])]);
	}
	if (feedback.companions) {
		const companions = JSON.stringify(tidyCompanions(feedback.companions, overwrite));
		const before = JSON.stringify(session.companions);
		if (session.companions.length && companions !== before && !overwrite) kept.push('companions');
		else values.companions = companions;
	}
	const blocks = structuredClone(session.blocks);
	for (const { index, ...done } of feedback.blocks ?? []) {
		if (blocks[index]) Object.assign(blocks[index], done);
	}
	const edited = FIGURES.some((f) => f in values) || feedback.done === false;
	const addsWords = AUTHORED_FIELDS.some((field) => feedback[field] !== undefined);
	const loggedBy = wasTold(session) && !addsWords ? session.logged_by : author;
	run(
		`update session set ${Object.keys(values).map((c) => `${c} = ?, `).join('')}
		 blocks = ?, done = ?, auto = ?, logged_by = ? where id = ?`,
		...Object.values(values), JSON.stringify(blocks), feedback.done === false ? 0 : 1,
		edited ? 0 : session.auto, loggedBy, session.id
	);
	return { session: getSession(session.id)!, kept };
}

/** Rounds counted by the strength screen. Says nothing of how it felt. */
export function saveRounds(session: Session, rounds: { index: number; done_reps: number }[]) {
	const blocks = structuredClone(session.blocks);
	for (const { index, done_reps } of rounds) blocks[index].done_reps = done_reps;
	const done = session.done || rounds.some((r) => r.done_reps > 0) ? 1 : 0;
	run('update session set blocks = ?, done = ? where id = ?', JSON.stringify(blocks), done, session.id);
}

export const isRated = (s: Session) => s.rating !== null || s.feeling !== null;
