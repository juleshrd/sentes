import { beforeEach, expect, it } from 'vitest';
import { resetForTests, run } from '#lib/server/db.js';
import { journal } from '#lib/server/journal.js';
import { saveCircuit } from '#lib/server/circuits.js';
import { addSession } from '#lib/server/plan.js';
import { saveRace } from '#lib/server/races.js';
import { fillFromActivities, getSession, logFeedback } from '#lib/server/sessions.js';
import { activity } from './helpers.js';

const DAY = '2030-01-07';
const gym = { sport: 'strength_training', name: 'Musculation', distance_m: null, gain_m: null, duration_s: 1440 };
const entries = (...args: Parameters<typeof journal>) => journal(...args).months.flatMap((m) => m.entries);
const told = (id: number, feedback = {}) => logFeedback(getSession(id)!, { rating: 8, ...feedback }, 'Claude');

beforeEach(() => resetForTests());

it('lists a planned session and its recording once', () => {
	const run = addSession({ date: DAY, type: 'Sortie longue', title: 'Sortie longue 1 h' });
	const strength = addSession({ date: DAY, type: 'Renfo', title: 'Renfo A' });
	addSession({ date: DAY, type: 'EF', title: 'Pas faite' });
	activity({ id: 'r', date: DAY });
	activity({ id: 'g', date: DAY, start: `${DAY} 18:00`, ...gym });
	told(run);
	told(strength);
	expect(entries(10)).toMatchObject([
		{ key: 'g', title: 'Renfo A', href: `/seance/${strength}`, filters: ['renfo'], rating: 8 },
		{ key: 'r', title: 'Sortie longue 1 h', href: `/seance/${run}`, filters: ['course-a-pied', 'sorties-longues'], waiting: true }
	]);
	expect(entries(10, 'renfo').map((e) => e.key)).toEqual(['g']);
});

it('keeps what was told without a watch, and every other sport', () => {
	saveCircuit({ name: 'Renfo A', rounds: 3, rest_s: 30, exercises: [{ name: 'Planche', seconds: 45 }, { name: 'Squat', reps: 10 }] });
	const blocks = [{ kind: 'strength' as const, label: 'Renfo A', circuit: 'Renfo A', reps: 3 }];
	const first = addSession({ date: DAY, type: 'Renfo', title: 'Renfo A', blocks });
	const second = addSession({ date: '2030-01-09', type: 'Renfo', title: 'Renfo A', blocks });
	told(first, { actual_min: 25, blocks: [{ index: 0, done_reps: 2 }] });
	told(second);
	activity({ id: 'swim', date: '2030-01-08', sport: 'lap_swimming', name: 'Pool Swim', distance_m: 1000 });
	activity({ id: 'odd', date: '2030-01-06', sport: 'fencing', name: 'Escrime', distance_m: null });
	expect(entries(10)).toMatchObject([
		{ key: `s${second}`, exercise: 'Squat', seconds: null },
		{ key: 'swim', title: 'Natation', filters: ['natation'], waiting: false },
		{ key: `s${first}`, exercise: 'Planche', seconds: 1500, count: '2 tours' },
		{ key: 'odd', title: 'Escrime', filters: ['autres'] }
	]);
});

it('does not give a run’s figures to a strength session', () => {
	const strength = addSession({ date: DAY, type: 'Renfo', title: 'Renfo A' });
	activity({ id: 'r', date: DAY });
	fillFromActivities(DAY);
	// Ticked by the watch only: nothing says it was done.
	expect(entries(10).map((e) => e.key)).toEqual(['r']);
	told(strength);
	expect(entries(10)).toMatchObject([{ key: `s${strength}`, seconds: null, distance_m: null }, { key: 'r', title: 'Course à pied' }]);
});

it('finds competitions in the plan and among the races, without the warm-up', () => {
	const race = addSession({ date: DAY, type: 'Course', title: 'Trail du Lac' });
	activity({ id: 'warm', date: DAY, duration_s: 600, distance_m: 1500 });
	activity({ id: 'race', date: DAY, start: `${DAY} 09:00`, duration_s: 9000 });
	fillFromActivities(DAY);
	saveRace({ name: 'Trail du Lac', date: DAY });
	saveRace({ name: 'Ancienne course', date: '2029-10-01' });
	activity({ id: 'old', date: '2029-10-01' });
	expect(entries(10, 'competitions')).toMatchObject([
		{ key: 'race', title: 'Trail du Lac', href: `/seance/${race}` },
		{ key: 'old', title: 'Ancienne course', href: '/activite/old' }
	]);
});

it('gives the planned run to the run, not to a longer hike', () => {
	const run = addSession({ date: DAY, type: 'EF', title: 'EF 40 min' });
	activity({ id: 'hike', date: DAY, start: `${DAY} 14:00`, sport: 'hiking', duration_s: 11_000 });
	activity({ id: 'r', date: DAY });
	told(run);
	expect(entries(10)).toMatchObject([{ key: 'hike', title: 'Randonnée', filters: ['marche'], rating: null }, { key: 'r', title: 'EF 40 min' }]);
});

it('filters the journal by a session tag', () => {
	const heavy = addSession({ date: DAY, type: 'EF', title: 'Heavy' });
	const fresh = addSession({ date: '2030-01-08', type: 'EF', title: 'Fresh' });
	told(heavy, { tags: ['legs_heavy'] });
	told(fresh, { tags: ['legs_fresh'] });
	expect(journal(10, null, null, 'legs_heavy')).toMatchObject({ matching: 1, total: 2 });
	expect(entries(10, null, null, 'legs_heavy').map((e) => e.title)).toEqual(['Heavy']);
	expect(entries(10, null, null, 'legs_fresh').map((e) => e.title)).toEqual(['Fresh']);
});

it('counts every filter and gives whole months whatever the page', () => {
	for (let d = 1; d <= 5; d++) activity({ id: String(d), date: `2030-01-0${d}` });
	activity({ id: 'g', date: '2030-01-05', ...gym });
	const { months, counts, more } = journal(2);
	expect(more).toBe(true);
	expect(months).toHaveLength(1);
	expect(months[0].entries).toHaveLength(2);
	expect(months[0].total).toEqual({ sessions: 6, seconds: 5 * 2700 + 1440, run_m: 40_000, other_m: 0 });
	expect(counts).toEqual([{ id: 'course-a-pied', count: 5 }, { id: 'renfo', count: 1 }, { id: 'competitions', count: 0 }]);
	run('delete from activity');
	expect(journal(2)).toMatchObject({ months: [], total: 0, more: false });
});
