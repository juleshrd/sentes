import { beforeEach, describe, expect, it } from 'vitest';
import { clockTime, toMinutes } from '#lib/history.js';
import { bedtime, momentOf } from '#lib/moment.js';
import { resetForTests, run } from '#lib/server/db.js';
import { addSession } from '#lib/server/plan.js';
import { runnerDay } from '#lib/server/runner-day.js';
import { saveWakeSteps } from '#lib/server/wake.js';
import { saveDay } from '#lib/server/watch/sync.js';
import { activity } from './helpers.js';

const at = (now: string, over: Partial<{ ended: string; done: boolean; slept: boolean; wake: string | null }> = {}) => {
	const { ended, done = !!ended, slept = true, wake = '07:15' } = over;
	return momentOf({ now: toMinutes(now), ended: ended ? toMinutes(ended) : null, done, slept, wake });
};

describe('the moment of the day', () => {
	it('goes from the night to the session, then to bed', () => {
		expect([at('07:30'), at('13:00'), at('21:14'), at('21:15')]).toEqual(['morning', 'day', 'day', 'evening']);
	});
	it('follows the session, not the clock', () => {
		expect(at('07:10', { ended: '07:00' })).toBe('done');
		expect(at('18:00', { ended: '07:00' })).toBe('done');
		expect(at('21:30', { ended: '07:00' })).toBe('evening');
	});
	it('lets a late session be enjoyed first', () => {
		expect(at('22:00', { ended: '21:00' })).toBe('done');
		expect(at('23:00', { ended: '21:00' })).toBe('evening');
	});
	it('takes a session told without a watch', () => {
		expect(at('10:00', { done: true })).toBe('done');
		expect(at('22:00', { done: true })).toBe('evening');
	});
	it('shows the session while the night has not arrived', () => {
		expect(at('07:30', { slept: false })).toBe('day');
	});
	it('starts the evening between 20:00 and 22:00, whatever the target', () => {
		expect([at('19:59', { wake: '04:00' }), at('20:00', { wake: '04:00' })]).toEqual(['day', 'evening']);
		expect([at('21:59', { wake: '10:00' }), at('22:00', { wake: '10:00' })]).toEqual(['day', 'evening']);
		expect([at('20:59', { wake: null }), at('21:00', { wake: null })]).toEqual(['day', 'evening']);
	});
	it('finds the bedtime on either side of midnight', () => {
		expect([clockTime(bedtime('07:15')), clockTime(bedtime('09:00'))]).toEqual(['23:15', '01:00']);
	});
});

describe('past midnight', () => {
	const YESTERDAY = '2026-12-25', TODAY = '2026-12-26';
	const day = (time: string) => runnerDay(new Date(`${TODAY}T${time}:00`));
	beforeEach(() => resetForTests());

	it('stays in the evening until the runner sleeps', () => {
		saveDay({ date: TODAY, steps: 40 });
		expect(day('00:33')).toEqual({ date: YESTERDAY, minutes: 24 * 60 + 33 });
		expect(momentOf({ now: day('00:33').minutes, done: false, ended: null, slept: true, wake: '07:15' })).toBe('evening');
		saveDay({ date: TODAY, sleep_s: 20_000 });
		expect(day('00:33').date).toBe(TODAY);
	});
	it('moves on by itself when the night never arrives', () => {
		expect([day('03:59').date, day('04:00').date, day('07:00').date]).toEqual([YESTERDAY, TODAY, TODAY]);
	});
	it('moves on earlier before an early start', () => {
		saveWakeSteps([{ start: YESTERDAY, wake: '04:30' }]);
		expect([day('02:29').date, day('02:30').date]).toEqual([YESTERDAY, TODAY]);
	});
	it('moves on with a session in the night, not with a walk or a day of rest', () => {
		run('update session set done = 1 where id = ?', addSession({ date: TODAY, type: 'Repos', title: 'Repos' }));
		activity({ id: 'walk', date: TODAY, start: `${TODAY} 00:05`, sport: 'walking' });
		expect(day('00:33').date).toBe(YESTERDAY);
		activity({ id: 'run', date: TODAY, start: `${TODAY} 00:10` });
		expect(day('01:00').date).toBe(TODAY);
	});
	it('still celebrates a session that ended after midnight', () => {
		expect(momentOf({ now: day('00:33').minutes, done: true, ended: 24 * 60 + 5, slept: true, wake: '07:15' })).toBe('done');
	});
});
