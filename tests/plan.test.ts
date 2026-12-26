import { beforeEach, describe, expect, it } from 'vitest';
import { findExercise } from '#lib/exercises.js';
import { circuitsOf, saveCircuit } from '#lib/server/circuits.js';
import { all, resetForTests, run as sql } from '#lib/server/db.js';
import { openIssue } from '#lib/server/issues.js';
import { fuelTests, getFuel, saveFuel } from '#lib/server/nutrition.js';
import { viewSessions, weekSummary } from '#lib/server/overview.js';
import { addSession, decide, PlanError, propose, pendingProposals, proposalWarnings, type Change } from '#lib/server/plan.js';
import { constraints, listFacts, remember, signals } from '#lib/server/profile.js';
import { markSeen } from '#lib/server/rewards/index.js';
import { fillFromActivities, getSession, logFeedback, saveRounds } from '#lib/server/sessions.js';
import { exportAll, exportSchema, importAll } from '#lib/server/transfer.js';
import { activity } from './helpers.js';

beforeEach(resetForTests);
const run = (date: string, over = {}) => addSession({ date, type: 'EF', title: 'Endurance', planned_min: 40, ...over });

describe('watch data', () => {
	it('fills in a session but never the rating', () => {
		const id = run('2030-01-07');
		activity({ id: 'a', date: '2030-01-07' });
		fillFromActivities('2030-01-07');
		expect(getSession(id)).toMatchObject({ done: 1, actual_min: 45, km: 8, gain_m: 60, rating: null, feeling: null });
	});

	it('completes a rating given before the recording arrived', () => {
		const id = run('2030-01-07');
		logFeedback(getSession(id)!, { rating: 8.5, feeling: 'Régalé' }, 'Claude');
		activity({ id: 'a', date: '2030-01-07' });
		fillFromActivities('2030-01-07');
		expect(getSession(id)).toMatchObject({ done: 1, km: 8, actual_min: 45, rating: 8.5, feeling: 'Régalé' });
	});

	it('never overwrites what the runner entered', () => {
		const id = run('2030-01-07');
		logFeedback(getSession(id)!, { km: 9, actual_min: 50 }, 'Claude');
		activity({ id: 'a', date: '2030-01-07' });
		fillFromActivities('2030-01-07');
		expect(getSession(id)).toMatchObject({ km: 9, actual_min: 50 });
	});

	it('keeps a run and a strength session of the same day apart', () => {
		const easy = run('2030-01-07');
		const strength = addSession({ date: '2030-01-07', type: 'Renfo', title: 'Gainage' });
		activity({ id: 'run', date: '2030-01-07' });
		activity({ id: 'gym', date: '2030-01-07', sport: 'strength_training', distance_m: null, gain_m: null, duration_s: 1440 });
		fillFromActivities('2030-01-07');
		expect(getSession(easy)).toMatchObject({ actual_min: 45, km: 8 });
		expect(getSession(strength)).toMatchObject({ actual_min: 24, km: null });
	});

	it('takes a walk for a session that alternates running and walking, not for a run', () => {
		const blocks = [{ kind: 'run_walk' as const, label: 'Course et marche', reps: 8, minutes: 1, rest_min: 2 }];
		const runWalk = run('2030-01-07', { planned_min: 34, blocks });
		const easy = run('2030-01-08', { planned_min: 34 });
		const later = run('2030-01-09', { planned_min: 34, blocks });
		const both = run('2030-01-10', { planned_min: 34, blocks });
		const walk = { sport: 'walking', distance_m: 3300, duration_s: 34 * 60, hr: 120 };
		activity({ id: 'a', date: '2030-01-07', ...walk });
		activity({ id: 'b', date: '2030-01-08', ...walk });
		activity({ id: 'dog', date: '2030-01-09', ...walk, duration_s: 12 * 60 });
		activity({ id: 'c', date: '2030-01-10', ...walk });
		activity({ id: 'd', date: '2030-01-10', distance_m: 3500, duration_s: 33 * 60 });
		for (const day of ['07', '08', '09', '10']) fillFromActivities(`2030-01-${day}`);
		expect(getSession(runWalk)).toMatchObject({ done: 1, actual_min: 34, km: 3.3 });
		expect(getSession(easy)!.done).toBe(0);
		expect(getSession(later)!.done).toBe(0);
		expect(getSession(both)).toMatchObject({ done: 1, actual_min: 33, km: 3.5 });
		expect(weekSummary('2030-01-07')).toMatchObject({ done: 2, km: 6.8 });
	});

	it('leaves an unplanned strength session out of the planned run', () => {
		const easy = run('2030-01-07');
		activity({ id: 'run', date: '2030-01-07' });
		activity({ id: 'gym', date: '2030-01-07', sport: 'strength_training', distance_m: null, gain_m: null, duration_s: 1440 });
		fillFromActivities('2030-01-07');
		expect(getSession(easy)).toMatchObject({ done: 1, actual_min: 45, km: 8 });
		expect(viewSessions('2030-01-07', '2030-01-07').extra.map((a) => a.id)).toEqual(['gym']);
		expect(weekSummary('2030-01-07').done_min).toBe(69);
	});

	it('unticks a run that only a strength recording had ticked', () => {
		const easy = run('2030-01-07');
		sql('update session set done = 1, actual_min = 24 where id = ?', easy);
		activity({ id: 'gym', date: '2030-01-07', sport: 'strength_training', distance_m: null, gain_m: null, duration_s: 1440 });
		fillFromActivities('2030-01-07');
		expect(getSession(easy)).toMatchObject({ done: 0, actual_min: null });
	});

	it('takes a ride for a ride: the easy run is still to do, and no kilometre is added', () => {
		const easy = run('2030-01-07');
		activity({ id: 'bike', date: '2030-01-07', sport: 'road_biking', distance_m: 42_000, duration_s: 5400 });
		fillFromActivities('2030-01-07');
		expect(getSession(easy)).toMatchObject({ done: 0, km: null });
		expect(viewSessions('2030-01-07', '2030-01-07').extra.map((a) => a.id)).toEqual(['bike']);
		expect(weekSummary('2030-01-07')).toMatchObject({ km: 0, done: 0 });
		activity({ id: 'run', date: '2030-01-07' });
		fillFromActivities('2030-01-07');
		expect(getSession(easy)).toMatchObject({ done: 1, km: 8, actual_min: 45 });
	});

	it('repairs a run that a ride had ticked, and keeps what was told', () => {
		const ticked = run('2030-01-07');
		const told = run('2030-01-08');
		logFeedback(getSession(told)!, { rating: 7 }, 'Claude');
		sql('update session set done = 1, actual_min = 90, km = 42 where id in (?, ?)', ticked, told);
		for (const date of ['2030-01-07', '2030-01-08']) {
			activity({ id: date, date, sport: 'cycling', distance_m: 42_000, duration_s: 5400 });
			fillFromActivities(date);
		}
		expect(getSession(ticked)).toMatchObject({ done: 0, km: null });
		expect(getSession(told)).toMatchObject({ done: 1, km: null, rating: 7 });
	});

	it('accepts a ride as active recovery, without its kilometres', () => {
		const id = run('2030-01-07', { type: 'Récup' });
		activity({ id: 'bike', date: '2030-01-07', sport: 'cycling', distance_m: 15_000, duration_s: 2400 });
		fillFromActivities('2030-01-07');
		expect(getSession(id)).toMatchObject({ done: 1, actual_min: 40, km: null, gain_m: null });
	});

	it('never adds a hike to a run, but takes it for a long run on a day without one', () => {
		const easy = run('2030-01-07');
		const long = run('2030-01-08', { type: 'Sortie longue' });
		const both = run('2030-01-09', { type: 'Sortie longue' });
		const missed = run('2030-01-10');
		for (const date of ['2030-01-07', '2030-01-09']) activity({ id: `run-${date}`, date });
		for (const date of ['2030-01-07', '2030-01-08', '2030-01-09', '2030-01-10']) {
			activity({ id: `hike-${date}`, date, start: `${date} 14:00`, sport: 'hiking', distance_m: 5000, duration_s: 4000 });
			fillFromActivities(date);
		}
		expect(getSession(easy)).toMatchObject({ km: 8, actual_min: 45 });
		expect(getSession(long)).toMatchObject({ done: 1, km: 5 });
		expect(getSession(both)).toMatchObject({ km: 8 });
		expect(getSession(missed)!.done).toBe(0);
	});

	it('counts the way to the stairs and the stairs themselves', () => {
		const id = run('2030-01-07', { type: 'Escaliers' });
		activity({ id: 'run', date: '2030-01-07' });
		activity({ id: 'stairs', date: '2030-01-07', start: '2030-01-07 09:00', sport: 'stair_climbing', distance_m: null, duration_s: 1200 });
		fillFromActivities('2030-01-07');
		expect(getSession(id)).toMatchObject({ actual_min: 65, km: 8 });
	});

	it('shows a run on a rest day as unplanned', () => {
		run('2030-01-07', { type: 'Repos' });
		activity({ id: 'a', date: '2030-01-07' });
		expect(viewSessions('2030-01-07', '2030-01-07').extra.map((a) => a.id)).toEqual(['a']);
	});

	it('matches runs by day and order, and nutrition by session', () => {
		run('2030-01-07');
		run('2030-01-07', { planned_gh: 40 });
		run('2030-01-08', { planned_gh: 0 });
		activity({ id: 'late', date: '2030-01-07', start: '2030-01-07 17:00' });
		activity({ id: 'early', date: '2030-01-07' });
		activity({ id: 'extra', date: '2030-01-09' });
		const { sessions, extra } = viewSessions('2030-01-07', '2030-01-09');
		expect(sessions).toMatchObject([
			{ activities: [{ id: 'early' }], planned_gh: null },
			{ activities: [{ id: 'late' }], planned_gh: 40 },
			{ activities: [], planned_gh: 0 }
		]);
		expect(extra.map((a) => a.id)).toEqual(['extra']);
	});
});

describe('feedback', () => {
	it('keeps an earlier value and says so, unless asked to overwrite', () => {
		const id = run('2030-01-07');
		logFeedback(getSession(id)!, { rating: 8.5 }, 'Claude');
		const second = logFeedback(getSession(id)!, { rating: 6, feeling: 'Lourd' }, 'Mistral');
		expect(second.kept).toEqual(['rating']);
		expect(second.session).toMatchObject({ rating: 8.5, feeling: 'Lourd' });
		expect(logFeedback(getSession(id)!, { rating: 6 }, 'Claude', true).session.rating).toBe(6);
	});

	it('records what was done, block by block', () => {
		const id = run('2030-01-07', { blocks: [{ kind: 'climbs', label: 'Montées', reps: 6 }] });
		const { session } = logFeedback(getSession(id)!, { blocks: [{ index: 0, done_reps: 7 }] }, 'Claude');
		expect(session.blocks[0]).toMatchObject({ reps: 6, done_reps: 7 });
	});
});

describe('proposals', () => {
	it('changes nothing until accepted, then keeps the first version and the reason', () => {
		const id = run('2030-01-12', { planned_gh: 30 });
		const p = propose('Maladie', [{ op: 'update', session_id: id, set: { date: '2030-01-19', planned_min: 30, planned_gh: 40 } }], 'Claude');
		expect(getSession(id)!.date).toBe('2030-01-12');
		decide(p.id, true);
		expect(getSession(id)).toMatchObject({ date: '2030-01-19', planned_min: 30, reason: 'Maladie', original: { date: '2030-01-12', planned_min: 40 } });
		expect(getFuel(id)!.planned_gh).toBe(40);
		expect(() => decide(p.id, true)).toThrow(PlanError);
	});

	it('shifts only what is not done', () => {
		const done = run('2030-01-07');
		logFeedback(getSession(done)!, { rating: 7 }, 'Claude');
		const todo = run('2030-01-08');
		decide(propose('Course déplacée', [{ op: 'shift', from: '2030-01-07', to: '2030-01-13', days: 7 }], 'Claude').id, true);
		expect(getSession(done)!.date).toBe('2030-01-07');
		expect(getSession(todo)!.date).toBe('2030-01-15');
	});

	it('applies all of it or nothing', () => {
		const a = run('2030-01-07');
		const b = run('2030-01-08');
		const p = propose('x', [{ op: 'delete', session_id: a }, { op: 'delete', session_id: b }], 'Claude');
		logFeedback(getSession(b)!, { rating: 7 }, 'Claude');
		expect(() => decide(p.id, true)).toThrow(PlanError);
		expect(getSession(a)).toBeDefined();
		expect(pendingProposals()).toHaveLength(1);
	});

	it('leaves a session done since then as it is, and the rest of the plan too', () => {
		const a = run('2030-01-07');
		const b = run('2030-01-08');
		const p = propose('x', [{ op: 'update', session_id: b, set: { title: 'Autre' } }, { op: 'update', session_id: a, set: { date: '2030-01-09', type: 'Repos' } }], 'Claude');
		activity({ id: 'a', date: '2030-01-07' });
		fillFromActivities('2030-01-07');
		expect(() => decide(p.id, true)).toThrow(PlanError);
		expect(getSession(a)).toMatchObject({ date: '2030-01-07', type: 'EF', done: 1 });
		expect(getSession(b)!.title).toBe('Endurance');
		expect(decide(p.id, false).status).toBe('refused');
	});

	it('still corrects a session that was already done when the change was proposed', () => {
		const id = run('2030-01-07');
		logFeedback(getSession(id)!, { rating: 7 }, 'Claude');
		decide(propose('x', [{ op: 'update', session_id: id, set: { type: 'Qualité' } }], 'Claude').id, true);
		expect(getSession(id)).toMatchObject({ type: 'Qualité', rating: 7 });
	});

	it('counts the recording once when a done session moves to an empty day', () => {
		const id = run('2030-01-07');
		activity({ id: 'a', date: '2030-01-07' });
		fillFromActivities('2030-01-07');
		markSeen(`s${id}`, []);
		expect(weekSummary('2030-01-07')).toMatchObject({ km: 8, done_min: 45 });
		decide(propose('x', [{ op: 'update', session_id: id, set: { date: '2030-01-09' } }], 'Claude').id, true);
		expect(getSession(id)).toMatchObject({ date: '2030-01-09', done: 0, actual_min: null, km: null, gain_m: null });
		expect(all('select key from reward')).toEqual([]);
		expect(weekSummary('2030-01-07')).toMatchObject({ km: 8, done_min: 45 });
	});

	it('takes the new day recording when a done session moves onto it', () => {
		const id = run('2030-01-07');
		activity({ id: 'a', date: '2030-01-07' });
		fillFromActivities('2030-01-07');
		activity({ id: 'b', date: '2030-01-09', distance_m: 10_000, duration_s: 3000 });
		decide(propose('x', [{ op: 'update', session_id: id, set: { date: '2030-01-09' } }], 'Claude').id, true);
		expect(getSession(id)).toMatchObject({ date: '2030-01-09', done: 1, actual_min: 50, km: 10 });
		expect(weekSummary('2030-01-07')).toMatchObject({ km: 18, done_min: 95 });
	});

	it('keeps what the runner told when a done session moves to an empty day', () => {
		const id = run('2030-01-07');
		activity({ id: 'a', date: '2030-01-07' });
		fillFromActivities('2030-01-07');
		logFeedback(getSession(id)!, { rating: 7 }, 'Claude');
		decide(propose('x', [{ op: 'update', session_id: id, set: { date: '2030-01-09' } }], 'Claude').id, true);
		expect(getSession(id)).toMatchObject({ date: '2030-01-09', done: 1, actual_min: null, km: null, rating: 7 });
		expect(weekSummary('2030-01-07')).toMatchObject({ km: 8, done_min: 45 });
	});

	it('keeps figures the runner typed when their session moves', () => {
		const id = run('2030-01-07');
		logFeedback(getSession(id)!, { km: 9, actual_min: 50 }, 'Claude');
		decide(propose('x', [{ op: 'update', session_id: id, set: { date: '2030-01-09' } }], 'Claude').id, true);
		expect(getSession(id)).toMatchObject({ date: '2030-01-09', done: 1, actual_min: 50, km: 9 });
	});

	it('swaps two done sessions with their recordings', () => {
		const [first, second] = [run('2030-01-07'), run('2030-01-09')];
		activity({ id: 'a', date: '2030-01-07' });
		activity({ id: 'b', date: '2030-01-09', distance_m: 10_000, duration_s: 3000 });
		for (const date of ['2030-01-07', '2030-01-09']) fillFromActivities(date);
		decide(propose('x', [
			{ op: 'update', session_id: first, set: { date: '2030-01-09' } },
			{ op: 'update', session_id: second, set: { date: '2030-01-07' } }
		], 'Claude').id, true);
		expect(getSession(first)).toMatchObject({ done: 1, km: 10 });
		expect(getSession(second)).toMatchObject({ done: 1, km: 8 });
		expect(weekSummary('2030-01-07')).toMatchObject({ km: 18, done_min: 95 });
	});

	it('drops the nutrition target of a session that becomes a rest, not what was taken', () => {
		const planned = run('2030-01-12', { planned_gh: 60, fuel_plan: 'Gels' });
		const taken = run('2030-01-13', { planned_gh: 60 });
		saveFuel(taken, { carbs_g: 50, gut: 8 });
		decide(propose('x', [planned, taken].map((session_id) => ({ op: 'update' as const, session_id, set: { type: 'Repos' as const, title: 'Repos' } })), 'Claude').id, true);
		expect(getFuel(planned)).toBeNull();
		expect(getFuel(taken)).toMatchObject({ planned_gh: null, carbs_g: 50, gut: 8 });
		// Left by an earlier version.
		saveFuel(planned, { planned_gh: 60 });
		expect(fuelTests().map((f) => f.session_id)).toEqual([taken]);
	});

	it('refuses an unknown session at once', () => {
		expect(() => propose('x', [{ op: 'delete', session_id: 99 }], 'Claude')).toThrow(PlanError);
	});

	it('does not reuse a position after a deletion', () => {
		const date = '2030-01-07';
		const first = run(date);
		const removed = run(date);
		const third = run(date);
		decide(propose('x', [{ op: 'delete', session_id: removed }], 'Claude').id, true);
		const fourth = run(date);
		expect(viewSessions(date, date).sessions.map((s) => [s.id, s.position])).toEqual([[first, 0], [third, 2], [fourth, 3]]);
	});

	it('gives a moved session the next free position on its new day', () => {
		const busy = '2030-01-09';
		const already = run(busy);
		const moved = run('2030-01-08');
		decide(propose('x', [{ op: 'update', session_id: moved, set: { date: busy } }], 'Claude').id, true);
		expect(viewSessions(busy, busy).sessions.map((s) => [s.id, s.position])).toEqual([[already, 0], [moved, 1]]);
	});

	it('keeps the order of sessions that shift together', () => {
		const day = '2030-01-07';
		const first = run(day, { title: 'First' });
		const second = run(day, { title: 'Second' });
		const third = run(day, { title: 'Third' });
		const target = '2030-01-14';
		const existing = run(target, { title: 'Existing' });
		decide(propose('x', [{ op: 'shift', from: day, to: day, days: 7 }], 'Claude').id, true);
		expect(viewSessions(target, target).sessions.map((s) => [s.id, s.position])).toEqual([
			[existing, 0],
			[first, 1],
			[second, 2],
			[third, 3]
		]);
	});
});

it('exports and imports without loss', () => {
	const id = run('2030-01-07', { planned_gh: 40, blocks: [{ kind: 'easy', label: 'EF', minutes: 40 }] });
	logFeedback(getSession(id)!, { rating: 9, feeling: 'Régalé' }, 'Claude');
	const before = JSON.parse(JSON.stringify(exportAll()));
	resetForTests();
	importAll(exportSchema.parse(before));
	expect(JSON.parse(JSON.stringify(exportAll()))).toEqual(before);
});

it('does not show again the end of a session after an import, whatever its new number', () => {
	run('2030-01-05');
	const id = run('2030-01-07');
	sql('delete from session where id != ?', id);
	logFeedback(getSession(id)!, { rating: 9 }, 'Claude');
	markSeen(`s${id}`, ['longest']);
	const file = JSON.parse(JSON.stringify(exportAll()));
	const keys = () => all<{ key: string; kinds: string }>('select key, kinds from reward');
	const now = () => viewSessions('2030-01-07', '2030-01-07').sessions[0].id;

	importAll(exportSchema.parse(file));
	expect(now()).not.toBe(id);
	expect(keys()).toEqual([{ key: `s${now()}`, kinds: '["longest"]' }]);
	// A file made before this was written down, on the same app.
	delete file.sessions[0].seen;
	importAll(exportSchema.parse(file));
	expect(keys()).toEqual([{ key: `s${now()}`, kinds: '["longest"]' }]);
	// On a new one.
	file.sessions[0].seen = { kinds: [], at: 1 };
	resetForTests();
	importAll(exportSchema.parse(file));
	expect(keys()).toEqual([{ key: `s${now()}`, kinds: '[]' }]);
});

it('counts strength rounds without touching the rating', () => {
	saveCircuit({ name: 'Renfo A', rounds: 3, rest_s: 30, exercises: [{ name: 'Planche', seconds: 45 }] });
	const id = addSession({ date: '2030-01-07', type: 'Renfo', title: 'Renfo A', blocks: [{ kind: 'strength', label: 'Renfo A', circuit: 'renfo a', reps: 2 }] });
	expect(circuitsOf(getSession(id)!.blocks)).toMatchObject([{ index: 0, rounds: 2, done: null }]);
	saveRounds(getSession(id)!, [{ index: 0, done_reps: 2 }]);
	expect(getSession(id)).toMatchObject({ done: 1, rating: null, logged_by: null });
	expect(circuitsOf(getSession(id)!.blocks)[0].done).toBe(2);
});

describe('days the runner cannot train', () => {
	it('keeps, clears and exports avoid_days only on availability facts', () => {
		expect(() => remember({ kind: 'history', text: 'Old injury', avoid_days: [2] })).toThrow('only for availability');
		const fact = remember({ kind: 'availability', text: 'Never on Tuesdays', avoid_days: [2, 2, 1] })!;
		expect(fact.avoid_days).toEqual([1, 2]);
		expect(remember({ kind: 'availability', text: 'Never on Tuesdays' }, fact.id)!.avoid_days).toEqual([1, 2]);
		expect(remember({ kind: 'availability', text: 'Never on Tuesdays', avoid_days: [] }, fact.id)!.avoid_days).toEqual([]);
		remember({ kind: 'availability', text: 'Never on Tuesdays', avoid_days: [2] }, fact.id);
		remember({ kind: 'history', text: 'Old injury' });
		const file = JSON.parse(JSON.stringify(exportAll()));
		resetForTests();
		importAll(exportSchema.parse(file));
		expect(listFacts()).toMatchObject([
			{ kind: 'availability', avoid_days: [2] },
			{ kind: 'history', avoid_days: [] }
		]);
		for (const fact of file.facts) delete fact.avoid_days;
		resetForTests();
		importAll(exportSchema.parse(file));
		expect(listFacts().every((fact) => fact.avoid_days.length === 0)).toBe(true);
	});

	it('forgets the days of a fact that is no longer about availability, so that its export can be imported', () => {
		const { id } = remember({ kind: 'availability', text: 'Tuesdays are busy', avoid_days: [2] })!;
		expect(remember({ kind: 'life', text: 'Tuesdays are busy' }, id)!.avoid_days).toEqual([]);
		const file = JSON.parse(JSON.stringify(exportAll()));
		importAll(exportSchema.parse(file));
		expect(listFacts()).toMatchObject([{ kind: 'life', avoid_days: [] }]);
	});

	it('warns for adds, moved updates and every shifted session, but never rest days', () => {
		const fact = remember({ kind: 'availability', text: 'Never on Tuesdays', avoid_days: [2] })!;
		const warned = (changes: Change[]) => proposalWarnings(changes).map(({ date, title }) => `${date} ${title}`);
		const monday = run('2030-01-07', { title: 'Monday' });
		const wednesday = run('2030-01-09', { title: 'Wednesday' });
		run('2030-01-08', { title: 'Tuesday' });
		const rest = addSession({ date: '2030-01-08', type: 'Repos', title: 'Rest' });
		addSession({ date: '2030-01-07', type: 'Repos', title: 'Rest too' });
		const add: Change = { op: 'add', session: { date: '2030-01-08', type: 'EF', title: 'Added' } };
		expect(proposalWarnings([add])).toEqual([{ date: '2030-01-08', title: 'Added', fact_id: fact.id, fact: 'Never on Tuesdays' }]);
		expect(warned([{ op: 'update', session_id: wednesday, set: { date: '2030-01-08' } }])).toEqual(['2030-01-08 Wednesday']);
		expect(warned([{ op: 'shift', from: '2030-01-07', to: '2030-01-09', days: 1 }])).toEqual(['2030-01-08 Monday']);
		expect(warned([{ op: 'shift', from: '2030-01-07', to: '2030-01-09', days: 7 }])).toEqual(['2030-01-15 Tuesday']);
		expect(warned([{ op: 'update', session_id: rest, set: { type: 'EF', title: 'Run after all' } }])).toEqual(['2030-01-08 Run after all']);
		expect(warned([{ op: 'update', session_id: monday, set: { planned_min: 20 } }])).toEqual([]);
		expect(warned([add, add])).toHaveLength(2);
	});

	it('warns about where sessions end up once the whole proposal is applied', () => {
		remember({ kind: 'availability', text: 'Never on Tuesdays', avoid_days: [2] });
		const monday = run('2030-01-07', { title: 'Monday' });
		const changes: Change[] = [
			{ op: 'add', session: { date: '2030-01-08', type: 'EF', title: 'Added' } },
			{ op: 'update', session_id: monday, set: { date: '2030-01-08', title: 'Moved update' } },
			{ op: 'shift', from: '2030-01-07', to: '2030-01-08', days: 1 }
		];
		expect(proposalWarnings(changes.slice(0, 2)).map((w) => w.title)).toEqual(['Added', 'Moved update']);
		expect(proposalWarnings(changes)).toEqual([]);
		expect(proposalWarnings([{ op: 'add', session: { date: '2030-01-14', type: 'EF', title: 'Later' } }, { op: 'shift', from: '2030-01-14', to: '2030-01-14', days: 1 }])).toMatchObject([{ date: '2030-01-15', title: 'Later' }]);
		expect(proposalWarnings([{ op: 'update', session_id: monday, set: { date: '2030-01-08' } }, { op: 'delete', session_id: monday }])).toEqual([]);
		const { id } = propose('Checked against the real thing', changes, 'Claude');
		decide(id, true);
		expect(all<{ date: string }>('select date from session')).toEqual([{ date: '2030-01-09' }, { date: '2030-01-09' }]);
	});
});

it('keeps the first author when only structured fields are added to an existing debrief', () => {
	const id = run('2030-01-07');
	logFeedback(getSession(id)!, { rating: 8, feeling: 'First', context: 'Original', coach: 'Coach', actual_min: 40 }, 'First');
	logFeedback(getSession(id)!, { effort: 'hard', tags: ['legs_heavy'], companions: ['Zoé'] }, 'Second');
	logFeedback(getSession(id)!, {}, 'Second');
	expect(getSession(id)).toMatchObject({
		logged_by: 'First', rating: 8, feeling: 'First', context: 'Original', coach: 'Coach', actual_min: 40,
		effort: 'hard', tags: ['legs_heavy'], companions: ['Zoé']
	});
	logFeedback(getSession(id)!, { feeling: 'Corrected' }, 'Second', true);
	expect(getSession(id)).toMatchObject({ logged_by: 'Second', feeling: 'Corrected' });
});

describe('signals', () => {
	it('compares recent ratings with the weeks before, and lists what was missed', () => {
		const rate = (date: string, rating: number) => logFeedback(getSession(run(date))!, { rating }, 'Claude');
		rate('2030-01-20', 9);
		rate('2030-02-10', 5);
		rate('2030-02-12', 6);
		run('2030-02-14');
		run('2030-02-16');
		const s = signals('2030-02-16');
		expect(s.rating).toEqual({ recent: 5.5, before: 9 });
		expect(s.low_ratings).toHaveLength(2);
		expect(s.missed.map((m) => m.date)).toEqual(['2030-02-14']);
	});

	it('sends lasting facts and open issues along with every proposal', () => {
		remember({ kind: 'history', text: 'Genou droit', since: '2025' });
		openIssue('pain', 'Mollet', '2030-01-01');
		expect(constraints()).toMatchObject({ facts: [{ text: 'Genou droit', since: '2025' }], open_issues: [{ label: 'Mollet' }] });
	});
});

it('illustrates an exercise from the start of its name', () => {
	expect(findExercise('Planche laterale (genoux)')?.name).toBe('Planche latérale');
	expect(findExercise('Fentes marchées')?.name).toBe('Fentes');
	expect(findExercise('Tractions')).toBeUndefined();
});
