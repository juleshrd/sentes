import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, isDate, weekStart } from '#lib/dates.js';
import { averageHr, easeOf } from '#lib/server/effort.js';
import { findClimbs, buildTrack } from '#lib/server/climbs.js';
import { computeRecovery } from '#lib/server/recovery.js';
import type { Day } from '#lib/types.js';

const day = (date: string, hrv: number | null, sleep_score: number | null, rhr: number | null) => ({ date, hrv, sleep_score, rhr }) as Day;
const month = Array.from({ length: 30 }, (_, i) => day(addDays('2030-01-01', i), 50 + (i % 5) * 3, 80, 48 + (i % 3)));

describe('recovery', () => {
	it('gives an average night a middling score', () => {
		const { score } = computeRecovery(day('2030-01-31', 56, 80, 49), month)!;
		expect(score).toBeGreaterThan(62);
		expect(score).toBeLessThan(75);
	});
	it('scores a sick night low', () => expect(computeRecovery(day('2030-01-31', 30, 38, 56), month)!.score).toBeLessThan(25));
	it('stays silent without history or with one signal', () => {
		expect(computeRecovery(day('2030-01-31', 56, 80, 49), month.slice(0, 3))).toBeNull();
		expect(computeRecovery(day('2030-01-31', 56, null, null), month)).toBeNull();
		expect(computeRecovery(undefined, month)).toBeNull();
	});
	it('still scores when the resting heart rate is missing', () => expect(computeRecovery(day('2030-01-31', 56, 80, null), month)!.parts).toHaveLength(2));
});

it('measures an easy run against the cap', () => {
	expect(averageHr([{ hr: 130, duration_s: 3000 }, { hr: 150, duration_s: 1000 }, { hr: null, duration_s: 900 }])).toBe(135);
	expect(averageHr([])).toBeNull();
	expect(easeOf(140.4, { bpm: 140, agreed: true })).toEqual({ hr: 140, cap: 140, agreed: true, over: false });
	expect(easeOf(141, { bpm: 140, agreed: false })).toMatchObject({ over: true, agreed: false });
	expect(easeOf(141, null)).toBeNull();
});

describe('climbs', () => {
	const ground = (heights: number[]) => heights.flatMap((h, i) => Array.from({ length: 50 }, (_, k) => {
		const next = heights[i + 1] ?? h;
		return { distance: (i * 50 + k) * 5, altitude: h + ((next - h) * k) / 50, hr: 150, time: (i * 50 + k) * 2 };
	}));
	it('finds each real climb and ignores bumps', () => {
		const climbs = findClimbs(ground([100, 140, 100, 104, 101, 131, 131]));
		expect(climbs).toHaveLength(2);
		expect(climbs[0].gain_m).toBeGreaterThan(30);
		expect(climbs[0].grade).toBeCloseTo(16, -1);
	});
	it('finds nothing on the flat', () => expect(findClimbs(ground([100, 101, 100, 102]))).toEqual([]));
	it('keeps the profile light', () => expect(buildTrack(ground(Array(200).fill(100)))!.points.length).toBeLessThanOrEqual(241));
});

it('handles dates across months, years and clock changes', () => {
	expect(addDays('2030-12-31', 1)).toBe('2031-01-01');
	expect(daysBetween('2030-03-01', '2030-04-30')).toBe(60);
	expect(weekStart('2030-01-06')).toBe('2029-12-31');
	expect(isDate('2030-02-30')).toBe(false);
});
