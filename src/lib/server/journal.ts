/** Everything that was done, once each: what the watch recorded, and what was told without it. */
import { tn } from '../i18n/index.js';
import { findExercise } from '../exercises.js';
import { FILTERS, MAIN_FILTERS, type Filter, type JournalEntry, type JournalMonth } from '../journal.js';
import { sportLabel, typeLabel } from '../labels.js';
import type { Activity, Session, SessionType } from '../types.js';
import { circuitsOf } from './circuits.js';
import { samePerson } from './companions.js';
import { listRaces } from './races.js';
import { shapesOf } from './routes.js';
import { activitiesBetween, isRated, isRun, isStrength, matchActivities, sessionsBetween } from './sessions.js';

type Item = Omit<JournalEntry, 'path' | 'waiting'> & { at: string; run: boolean; activity: Activity | null; companions: string[] };

const BY_TYPE: Partial<Record<SessionType, Filter>> = {
	Course: 'competitions', 'Sortie longue': 'sorties-longues', Qualité: 'qualite', Escaliers: 'escaliers'
};

function sportFilters(sport: string): Filter[] {
	if (isRun(sport)) return /treadmill|indoor/.test(sport) ? ['course-a-pied', 'tapis'] : ['course-a-pied'];
	if (isStrength(sport)) return ['renfo'];
	if (/stair/.test(sport)) return ['escaliers'];
	if (/hiking|walking/.test(sport)) return ['marche'];
	if (/swimming/.test(sport)) return ['natation'];
	if (/cycling|biking/.test(sport)) return ['velo'];
	return ['autres'];
}

function counted({ type, blocks }: Session): string | null {
	const kind = type === 'Renfo' ? 'strength' : type === 'Escaliers' ? 'climbs' : null;
	const done = blocks.filter((b) => b.kind === kind).reduce((total, b) => total + (b.done_reps ?? 0), 0);
	if (!done) return null;
	return kind === 'strength' ? tn(done, '{n} tour', '{n} tours') : tn(done, '{n} montée', '{n} montées');
}

const longest = (activities: Activity[]) =>
	activities.reduce<Activity | undefined>((best, a) => (best && best.duration_s >= a.duration_s ? best : a), undefined);

/** Told by the runner, or counted on the strength screen: not only ticked by the watch. */
const wasTold = (s: Session) => isRated(s) || s.logged_by !== null || !s.auto || s.blocks.some((b) => b.done_reps);

function readItems(): Item[] {
	const sessions = Map.groupBy(sessionsBetween('0000', '9999').filter((s) => s.type !== 'Repos'), (s) => s.date);
	const activities = Map.groupBy(activitiesBetween('0000', '9999'), (a) => a.date);
	const races = Map.groupBy(listRaces(), (r) => r.date);
	/** How many times each circuit was done, so that its cards show one exercise after the other. */
	const times = new Map<string, number>();
	const items: Item[] = [];

	function illustration(session: Session): string | null {
		const circuit = circuitsOf(session.blocks)[0]?.circuit;
		if (!circuit) return null;
		const known = [...new Set(circuit.exercises.flatMap((e) => findExercise(e.name)?.name ?? []))];
		const time = times.get(circuit.name) ?? 0;
		times.set(circuit.name, time + 1);
		return known.length ? known[time % known.length] : null;
	}

	for (const date of [...new Set([...sessions.keys(), ...activities.keys()])].sort()) {
		const planned = sessions.get(date) ?? [];
		const recorded = activities.get(date) ?? [];
		/** The one recording that stands for each session. A warm-up recorded apart stays by itself. */
		const owner = new Map<string, Session>();
		const told: { session: Session; figures: boolean }[] = [];
		for (const session of planned) {
			if (!session.done) continue;
			const matched = matchActivities(session, planned, recorded);
			const kind = matched.filter((a) => isStrength(a.sport) === (session.type === 'Renfo'));
			// A hike on the same day may be longer than the planned run.
			const main = longest(kind.filter((a) => isRun(a.sport))) ?? longest(kind);
			if (main) owner.set(main.id, session);
			// Figures the watch took from another sport are not those of this session.
			else if (!matched.length || wasTold(session)) told.push({ session, figures: !matched.length || !session.auto });
		}
		const raced = planned.some((s) => s.done && s.type === 'Course') ? undefined : races.get(date)?.[0];
		const race = raced && longest(recorded.filter((a) => isRun(a.sport)));

		for (const a of recorded) {
			const session = owner.get(a.id);
			const filters = new Set(sportFilters(a.sport));
			const type = session && BY_TYPE[session.type];
			if (type) filters.add(type);
			if (a === race) filters.add('competitions');
			items.push({
				key: a.id, href: session ? `/seance/${session.id}` : `/activite/${a.id}`, date, at: a.start,
				title: a === race ? raced!.name : (session?.title ?? sportLabel(a.sport) ?? a.name), place: a.place,
				seconds: a.duration_s, distance_m: a.distance_m, gain_m: a.gain_m, rating: session?.rating ?? null,
				count: session ? counted(session) : null, filters: [...filters],
				exercise: session?.type === 'Renfo' ? illustration(session) : null, run: isRun(a.sport), activity: a,
				companions: session?.companions ?? []
			});
		}
		for (const { session: s, figures } of told) {
			const run = s.type !== 'Renfo';
			const type = BY_TYPE[s.type];
			items.push({
				key: `s${s.id}`, href: `/seance/${s.id}`, date, at: `${date} 12:0${s.position}`, title: s.title || typeLabel(s.type), place: null,
				seconds: figures && s.actual_min ? s.actual_min * 60 : null, distance_m: figures && s.km ? s.km * 1000 : null, gain_m: figures ? s.gain_m : null,
				rating: s.rating, count: counted(s), filters: run ? ['course-a-pied', ...(type ? [type] : [])] : ['renfo'],
				exercise: run ? null : illustration(s), run, activity: null, companions: s.companions
			});
		}
	}
	return items.sort((a, b) => b.at.localeCompare(a.at));
}

/** The latest `limit` entries, by month, with how many there are for each filter. `companion` shows only what was done with them. */
export function journal(limit: number, filter: Filter | null = null, companion: string | null = null) {
	const items = readItems();
	const counts = (Object.keys(FILTERS) as Filter[])
		.map((id) => ({ id, count: items.filter((i) => i.filters.includes(id)).length }))
		.filter(({ id, count }) => count || id === filter || MAIN_FILTERS.includes(id));
	const kept = items.filter((i) => (!filter || i.filters.includes(filter)) && (!companion || i.companions.some((c) => samePerson(c, companion))));
	const shown = kept.slice(0, limit);
	const shapes = shapesOf(shown.flatMap((i) => i.activity ?? []));
	const inMonth = Map.groupBy(kept, (i) => i.date.slice(0, 7));

	const months = [...Map.groupBy(shown, (i) => i.date.slice(0, 7))].map(([month, list]): JournalMonth => {
		const all = inMonth.get(month)!;
		const sum = (value: (i: Item) => number | null) => all.reduce((total, i) => total + (value(i) ?? 0), 0);
		return {
			month,
			total: {
				sessions: all.length, seconds: sum((i) => i.seconds),
				run_m: sum((i) => (i.run ? i.distance_m : 0)), other_m: sum((i) => (i.run ? 0 : i.distance_m))
			},
			entries: list.map(({ at, run, activity, companions, ...entry }) => {
				const shape = shapes.get(entry.key);
				return { ...entry, path: shape?.path ?? null, waiting: shape?.missing === 'waiting' && !entry.filters.includes('natation') };
			})
		};
	});
	return { months, counts, total: items.length, matching: kept.length, more: kept.length > limit };
}
