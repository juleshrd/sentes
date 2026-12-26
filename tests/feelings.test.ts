import { beforeEach, describe, expect, it } from 'vitest';
import { addDays } from '#lib/dates.js';
import { resetForTests, run } from '#lib/server/db.js';
import { lastTime, recurringFeelings } from '#lib/server/feelings.js';
import { addSession } from '#lib/server/plan.js';
import type { SessionTag, SessionType } from '#lib/types.js';

const TODAY = '2026-12-25';
beforeEach(resetForTests);

function told(daysAgo: number, type: SessionType, tags: SessionTag[], rating: number | null = 8) {
	const id = addSession({ date: addDays(TODAY, -daysAgo), type, title: `${type} ${daysAgo}` });
	run('update session set done = 1, auto = 0, rating = ?, tags = ? where id = ?', rating, JSON.stringify(tags), id);
	return id;
}

describe('recurring feelings', () => {
	it('says in which kind of session a feeling comes back, what calls for care first', () => {
		for (const day of [2, 9, 16, 23]) told(day, 'EF', ['breath_easy']);
		for (const day of [3, 10, 17]) told(day, 'Qualité', ['too_fast']);
		told(24, 'Qualité', []);
		expect(recurringFeelings(TODAY)).toEqual([
			{ tag: 'too_fast', count: 3, where: { type: 'Qualité', count: 3, of: 4 }, weeks: [false, false, false, true, true, true] },
			{ tag: 'breath_easy', count: 4, where: { type: 'EF', count: 4, of: 4 }, weeks: [false, false, true, true, true, true] }
		]);
	});
	it('names no kind when it is spread out, and leaves out what is rare or old', () => {
		told(2, 'EF', ['tired']);
		told(3, 'Qualité', ['tired']);
		told(4, 'Sortie longue', ['tired', 'legs_sore']);
		for (const day of [42, 49, 56]) told(day, 'EF', ['legs_heavy']);
		expect(recurringFeelings(TODAY)).toMatchObject([{ tag: 'tired', count: 3, where: null }]);
	});
	it('counts the first and the last day of the six weeks', () => {
		for (const day of [0, 20, 41]) told(day, 'EF', ['tired']);
		expect(recurringFeelings(TODAY)[0].weeks).toEqual([true, false, false, true, false, true]);
	});
});

describe('last time', () => {
	it('gives the last told session of the same kind and what came back in several', () => {
		told(30, 'Qualité', ['too_fast']);
		told(20, 'Qualité', ['too_fast', 'legs_fresh']);
		const last = told(10, 'Qualité', ['legs_fresh', 'tired'], 7);
		told(5, 'EF', ['legs_heavy']);
		expect(lastTime({ type: 'Qualité', date: TODAY })).toEqual({
			last: { id: last, title: 'Qualité 10', date: '2026-12-15', rating: 7, effort: null }, watch: [{ tag: 'too_fast', count: 2 }], of: 3
		});
	});
	it('has nothing to say for a rest, a race, a first time or an untold session', () => {
		told(5, 'Course', ['tired']);
		const id = addSession({ date: addDays(TODAY, -3), type: 'EF', title: 'Watch only' });
		run('update session set done = 1 where id = ?', id);
		for (const type of ['Repos', 'Course', 'EF', 'Renfo'] as const) expect(lastTime({ type, date: TODAY })).toBeNull();
	});
	it('looks only before the session', () => {
		told(0, 'EF', ['tired']);
		expect(lastTime({ type: 'EF', date: TODAY })).toBeNull();
	});
});
