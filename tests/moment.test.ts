import { describe, expect, it } from 'vitest';
import { clockTime, toMinutes } from '#lib/history.js';
import { bedtime, momentOf } from '#lib/moment.js';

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
