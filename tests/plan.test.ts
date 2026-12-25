import { beforeEach, describe, expect, it } from 'vitest';
import { findExercise } from '#lib/exercises.js';
import { circuitsOf, saveCircuit } from '#lib/server/circuits.js';
import { resetForTests, run as sql } from '#lib/server/db.js';
import { openIssue } from '#lib/server/issues.js';
import { getFuel } from '#lib/server/nutrition.js';
import { viewSessions, weekSummary } from '#lib/server/overview.js';
import { addSession, decide, PlanError, propose, pendingProposals } from '#lib/server/plan.js';
import { constraints, remember, signals } from '#lib/server/profile.js';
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
});

it('exports and imports without loss', () => {
	const id = run('2030-01-07', { planned_gh: 40, blocks: [{ kind: 'easy', label: 'EF', minutes: 40 }] });
	logFeedback(getSession(id)!, { rating: 9, feeling: 'Régalé' }, 'Claude');
	const before = JSON.parse(JSON.stringify(exportAll()));
	resetForTests();
	importAll(exportSchema.parse(before));
	expect(JSON.parse(JSON.stringify(exportAll()))).toEqual(before);
});

it('counts strength rounds without touching the rating', () => {
	saveCircuit({ name: 'Renfo A', rounds: 3, rest_s: 30, exercises: [{ name: 'Planche', seconds: 45 }] });
	const id = addSession({ date: '2030-01-07', type: 'Renfo', title: 'Renfo A', blocks: [{ kind: 'strength', label: 'Renfo A', circuit: 'renfo a', reps: 2 }] });
	expect(circuitsOf(getSession(id)!.blocks)).toMatchObject([{ index: 0, rounds: 2, done: null }]);
	saveRounds(getSession(id)!, [{ index: 0, done_reps: 2 }]);
	expect(getSession(id)).toMatchObject({ done: 1, rating: null, logged_by: null });
	expect(circuitsOf(getSession(id)!.blocks)[0].done).toBe(2);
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
