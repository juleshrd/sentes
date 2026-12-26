import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays } from '#lib/dates.js';
import { clockTime, eveningMinutes } from '#lib/clock.js';
import { bucketsOf, gridFor, spanOf, stepDate } from '#lib/history.js';
import { resetForTests, run } from '#lib/server/db.js';
import { saveDay } from '#lib/server/watch/sync.js';
import { measureHistory, movementHistory, ratingsByNight, sleepHistory } from '#lib/server/history.js';
import { recoveryOn } from '#lib/server/recovery.js';
import { addSession } from '#lib/server/plan.js';
import { saveWakeSteps } from '#lib/server/wake.js';

const query = (vue: string, au?: string) => new URLSearchParams({ vue, ...(au && { au }) });

describe('periods', () => {
	it('cover whole weeks and months', () => {
		expect(spanOf('semaine', '2026-12-25')).toEqual({ from: '2026-12-21', to: '2026-12-27' });
		expect(spanOf('mois', '2028-02-10')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
		expect(spanOf('annee', '2026-12-25')).toEqual({ from: '2026-01-01', to: '2026-12-31' });
		for (const [view, count] of [['semaine', 7], ['mois', 31], ['semestre', 26], ['annee', 12]] as const) {
			const span = spanOf(view, '2026-12-25');
			const buckets = bucketsOf(view, span);
			expect(buckets).toHaveLength(count);
			expect([buckets[0].from, buckets.at(-1)!.to]).toEqual([span.from, span.to]);
			// Back and forth lands on the same period.
			const before = spanOf(view, stepDate(span, view, -1));
			expect(before.to < span.from).toBe(true);
			expect(spanOf(view, stepDate(before, view, 1))).toEqual(span);
		}
	});
	it('have round grids and evening clocks', () => {
		expect(gridFor(13_272, 6000)).toEqual({ max: 15_000, lines: [5000, 10_000, 15_000] });
		expect(eveningMinutes('23:30')).toBeLessThan(eveningMinutes('00:30'));
		expect(clockTime((eveningMinutes('23:30') + eveningMinutes('00:30')) / 2)).toBe('00:00');
	});
});

describe('history', () => {
	beforeEach(() => {
		resetForTests();
		vi.useFakeTimers({ now: new Date('2026-12-25T15:00:00') });
		return () => vi.useRealTimers();
	});
	const day = (date: string, over: object = {}) => saveDay({ date, rhr: 50, steps: 10_000, step_goal: 9000, distance_m: 8000, ...over });

	it('averages complete days, and leaves holes', () => {
		day('2026-12-21', { run_m: 5000 });
		day('2026-12-22', { steps: 6000, distance_m: 4000 });
		day('2026-12-23', { rhr: null, steps: 0, distance_m: 0 });
		day('2026-12-24', { worn_part: 1, steps: 900, distance_m: 700, run_m: 600 });
		day('2026-12-25', { steps: 300, distance_m: 200 });
		const { summary, bars, newer, older } = movementHistory(query('semaine'));
		expect(summary).toMatchObject({ steps: 8000, distance: 6000, run: 2500, hits: 1, goals: 2, total: 12_200, total_run: 5600 });
		expect(bars.map((b) => b.steps)).toEqual([10_000, 6000, null, null, 300, null, null]);
		expect(bars[3]).toMatchObject({ distance: null, run: 600, worn_part: true });
		expect([newer, older]).toEqual([null, null]);
	});
	it('trusts the runner over the watch, and a run longer than the day', () => {
		day('2026-12-21', { steps_manual: 14_000 });
		day('2026-12-22', { distance_m: 3000, run_m: 5000 });
		const { bars } = movementHistory(query('semaine'));
		expect(bars[0]).toMatchObject({ steps: 14_000, distance: null });
		expect(bars[1].distance).toBe(5000);
	});
	it('adds up a year and the one before, to the same day', () => {
		for (let i = 0; i < 730; i++) day(addDays('2026-12-25', -i), { distance_m: i < 359 ? 8000 : 6000, run_m: i % 2 ? 4000 : 0, run_s: i % 2 ? 1500 : 0, climb_m: i % 2 ? 30 : 0 });
		day('2026-06-10', { steps: 40_000, distance_m: 30_000 });
		day('2025-12-28', { distance_m: 90_000 });
		const { year, total, totals } = movementHistory(query('annee'));
		expect(year).toMatchObject({ run_s: 179 * 1500, climb: 179 * 30, run_days: 179 });
		expect(total).toMatchObject({ steps: 359 * 10_000 + 30_000, distance: 359 * 8000 + 22_000 });
		expect(totals.reduce((sum, m) => sum + m.distance, 0)).toBe(total.distance);
		// The days after 25 December 2025 are in the curve, not in the comparison.
		expect(year!.before!.distance).toBe(359 * 6000);
		expect(year!.best).toMatchObject({ steps: { date: '2026-06-10', value: 40_000 }, month: { date: '2026-06-01' } });
		expect(movementHistory(query('mois')).year).toBeNull();
	});
	it('does not compare a year with one barely worn', () => {
		day('2026-12-01');
		day('2025-12-01');
		expect(movementHistory(query('annee')).year!.before).toBeNull();
	});
	it('compares with the period before', () => {
		for (const d of [14, 15, 16]) day(`2026-12-${d}`, { steps: 8000 });
		for (const d of [21, 22, 23]) day(`2026-12-${d}`, { steps: 10_000 });
		const now = movementHistory(query('semaine'));
		expect(now.trends.steps).toBeCloseTo(0.25);
		expect(movementHistory(query('semaine', now.older!)).newer).not.toBeNull();
		expect(movementHistory(query('annee')).bars[11]).toMatchObject({ steps: 9000 });
		expect(movementHistory(query('nope', 'never')).view).toBe('semaine');
	});
	it('reads nights across midnight', () => {
		saveWakeSteps([{ start: '2026-12-22', wake: '08:00' }]);
		day('2026-12-21', { sleep_s: 7.5 * 3600, sleep_score: 82, bed: '23:30', wake: '07:15' });
		day('2026-12-22', { sleep_s: 6 * 3600, sleep_score: 60, bed: '00:30', wake: '08:10', nap_min: 20 });
		day('2026-12-23', { sleep_s: 8 * 3600, sleep_score: 80, bed: '00:00', wake: '08:11' });
		const { summary, bars } = sleepHistory(query('semaine'));
		expect(clockTime(summary.bed!)).toBe('00:00');
		expect(summary).toMatchObject({ nights: 3, short: 1, aimed: 2, on_time: 1, naps: 1, nap: 20 });
		expect(bars[3]).toMatchObject({ nights: 0, sleep: null, bed: null });
	});
	it('links nights to how sessions felt, once there are enough', () => {
		for (let i = 1; i <= 5; i++) {
			const date = `2026-12-0${i}`;
			day(date, { sleep_s: 25_000, sleep_score: i < 4 ? 85 : 65 });
			if (i === 5) expect(ratingsByNight()).toBeNull();
			run('update session set done = 1, rating = ? where id = ?', i < 4 ? 9 : 7, addSession({ date, type: 'EF', title: 'x' }));
		}
		expect(ratingsByNight()).toEqual([{ key: 'good', sessions: 3, rating: 9 }, { key: 'fair', sessions: 0, rating: null }, { key: 'poor', sessions: 2, rating: 7 }]);
	});
	it('keeps recovery scores identical at the edge of the 30-day window', () => {
		for (let i = 0; i < 45; i++) {
			day(addDays('2026-12-25', -i), { hrv: 40 + (i % 7), rhr: 45 + (i % 5), sleep_score: 60 + (i % 6), sleep_s: 25_000 });
		}
		const { bars } = measureHistory(query('semaine'), 'recovery');
		for (const date of ['2026-12-21', '2026-12-25']) {
			expect(bars.find((b) => b.from === date)?.value).toBe(recoveryOn(date)?.score);
		}
	});
});
