import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays } from '#lib/dates.js';
import { resetForTests, run } from '#lib/server/db.js';
import { addSession, propose } from '#lib/server/plan.js';
import { exportAll, exportSchema, importAll } from '#lib/server/transfer.js';
import { saveDay } from '#lib/server/watch/sync.js';
import { awaitsProposal, freshReview, getWeekReview, saveWeekReview, weekReport } from '#lib/server/week-review.js';

const MONDAY = '2030-02-11';
const LAST = '2030-02-04';
beforeEach(() => {
	resetForTests();
	vi.useFakeTimers({ now: new Date(`${MONDAY}T09:00:00`), toFake: ['Date'] });
});
afterEach(() => void vi.useRealTimers());

function session(date: string, done?: { min: number; rating?: number }, type: 'EF' | 'Repos' = 'EF') {
	const id = addSession({ date, type, title: 'Endurance', planned_min: type === 'Repos' ? undefined : 60 });
	if (done) run('update session set done = 1, auto = 0, actual_min = ?, rating = ? where id = ?', done.min, done.rating ?? null, id);
}

describe('the figures of a week', () => {
	it('sets planned, done, felt and slept next to the four weeks before', () => {
		session(LAST, { min: 50, rating: 6 });
		session(addDays(LAST, 1), { min: 40, rating: 7.5 });
		session(addDays(LAST, 2), { min: 30 });
		session(addDays(LAST, 3));
		session(addDays(LAST, 4), undefined, 'Repos');
		saveDay({ date: LAST, sleep_s: 24_000, hrv: 40 });
		saveDay({ date: addDays(LAST, 1), sleep_s: 26_000, hrv: 50 });
		saveDay({ date: addDays(LAST, 2), steps: 100 });
		for (const [weeks, min] of [[1, 100], [2, 200]]) session(addDays(LAST, -7 * weeks), { min, rating: 8 });
		session(addDays(LAST, -6), { min: 20, rating: 9 });
		for (let i = 1; i <= 7; i++) saveDay({ date: addDays(LAST, -i), sleep_s: 28_000, rhr: 50 });

		expect(weekReport(LAST)).toMatchObject({
			start: LAST, planned_min: 240, done_min: 120, done: 3, total: 4, rating: 6.8, rated: 2, sleep_s: 25_000, nights: 2, hrv: 45, rhr: null,
			missed: [{ date: addDays(LAST, 3) }],
			usual: { done_min: 160, rating: 8.3, sleep_s: 28_000, hrv: null, rhr: 50 }
		});
	});
	it('calls nothing usual after too little, nor missed before its day', () => {
		session(MONDAY);
		session(LAST, { min: 60, rating: 8 });
		saveDay({ date: LAST, sleep_s: 28_000 });
		expect(weekReport(MONDAY)).toMatchObject({ missed: [], rating: null, sleep_s: null, usual: { done_min: null, rating: null, sleep_s: null } });
	});
});

describe('the review', () => {
	it('belongs to its whole week and is replaced by a newer one', () => {
		saveWeekReview({ week: addDays(LAST, 6), text: 'Une', adjust: 'Alléger mardi' }, 'Claude');
		saveWeekReview({ week: LAST, text: 'Deux' }, 'Claude');
		expect(getWeekReview(addDays(LAST, 3))).toMatchObject({ start: LAST, text: 'Deux', adjust: null });
	});
	it('is pointed at for two days', () => {
		expect(freshReview(MONDAY)).toBeNull();
		saveWeekReview({ week: LAST, text: 'Une' }, 'Claude');
		expect(freshReview(addDays(MONDAY, 1))).toEqual({ start: LAST, text: 'Une' });
		expect(freshReview(addDays(MONDAY, 2))).toBeNull();
	});
	it('asks for a proposal until one is made', () => {
		saveWeekReview({ week: LAST, text: 'Une', adjust: 'Alléger mardi' }, 'Claude');
		expect(awaitsProposal(getWeekReview(LAST)!)).toBe(true);
		expect(awaitsProposal(getWeekReview(LAST)!, addDays(MONDAY, 7))).toBe(false);
		propose('Fatigue', [{ op: 'week', week: { start: MONDAY, goal: 'Alléger' } }], 'Claude');
		expect(awaitsProposal(getWeekReview(LAST)!)).toBe(false);
	});
	it('survives an export, and an older file without any', () => {
		saveWeekReview({ week: LAST, text: 'Une', adjust: 'Alléger mardi' }, 'Claude');
		const file = JSON.parse(JSON.stringify(exportAll()));
		importAll(exportSchema.parse({ sentes: 1 }));
		expect(getWeekReview(LAST)?.text).toBe('Une');
		resetForTests();
		importAll(exportSchema.parse(file));
		expect(JSON.parse(JSON.stringify(exportAll()))).toEqual(file);
	});
});
