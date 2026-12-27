import { beforeEach, expect, it } from 'vitest';
import { resetForTests } from '#lib/server/db.js';
import { wrapped, wrappedMap, wrappedYears } from '#lib/server/wrapped.js';
import { saveRoute } from '#lib/server/routes.js';
import { calendarOf } from '#lib/wrapped.js';
import { activity } from './helpers.js';

beforeEach(resetForTests);

it('adds up a year, and leaves the others out', () => {
	activity({ id: 'old', date: '2025-12-31' });
	activity({ id: 'a', date: '2026-01-05', distance_m: 10_000, place: 'Lille' });
	activity({ id: 'b', date: '2026-01-06', distance_m: 5000, duration_s: 1200, place: 'Lille', start: '2026-01-06 06:30' });
	activity({ id: 'c', date: '2026-01-13', sport: 'hiking', distance_m: 4000, gain_m: 500 });
	activity({ id: 'd', date: '2026-03-01', sport: 'strength_training', distance_m: null, gain_m: null });
	const year = wrapped(2026)!;
	expect(wrappedYears()).toEqual([2026, 2025]);
	expect(year).toMatchObject({ sessions: 4, run_m: 15_000, walk_m: 4000, gain_m: 620, earliest: '06:30', town_count: 1 });
	expect(year.streak).toEqual({ length: 2, from: '2026-01-05', to: '2026-01-06' });
	expect(year.weeks.length).toBe(2);
	expect(year.longest?.id).toBe('a');
	expect(year.fastest?.id).toBe('b');
	expect(year.climb?.id).toBe('c');
	expect(year.months[0]).toMatchObject({ run_m: 15_000, sessions: 3 });
	expect(calendarOf(2026, year.days)[0].days.filter(Boolean)).toHaveLength(3);
	expect(wrapped(2024)).toBeNull();
});

it('keeps the paths of the year apart from what was run before', async () => {
	const samples = Array.from({ length: 301 }, (_, i) => ({ time: i, distance: i * 10, altitude: 300, hr: 140, lat: 48, lon: 7 + (i * 10) / 74_400 }));
	activity({ id: 'old', date: '2025-06-01' });
	activity({ id: 'new', date: '2026-06-01' });
	saveRoute('old', samples);
	saveRoute('new', samples);
	const map = (await wrappedMap(2026))!;
	expect(map.fresh_m).toBe(0);
	expect(map.distinct_m).toBeGreaterThan(2500);
});
