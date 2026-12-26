import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays } from '#lib/dates.js';
import { saveCircuit } from '#lib/server/circuits.js';
import { resetForTests, run } from '#lib/server/db.js';
import { saveEasyCap } from '#lib/server/effort.js';
import { viewSessions } from '#lib/server/overview.js';
import { fitness, openMeasure } from '#lib/server/fitness.js';
import { addSession } from '#lib/server/plan.js';
import { saveActivity } from '#lib/server/watch/sync.js';
import { saveZones } from '#lib/server/zones.js';
import type { Activity } from '#lib/types.js';

const volume = (query = '') => openMeasure('kilometres', new URLSearchParams(query)).volume!;
const easyRuns = (query = '') => openMeasure('endurance-facile', new URLSearchParams(query)).easy!;
const renfo = (query = '') => openMeasure('renfo', new URLSearchParams(query)).strength!;

/** A Friday. */
const TODAY = '2026-12-25';
beforeEach(() => {
	resetForTests();
	vi.useFakeTimers({ now: new Date(`${TODAY}T15:00:00`) });
	return () => vi.useRealTimers();
});

let count = 0;
const outing = (date: string, over: Partial<Activity> = {}) => saveActivity({
	id: `made-up-${++count}`, source: 'demo', source_id: String(count), date, start: `${date} 12:00`, name: 'Course', sport: 'running', place: null,
	distance_m: 10_000, duration_s: 3600, moving_s: 3600, gain_m: 50, loss_m: 50, hr: 140, hr_max: 155, speed: 2.5, gap_speed: 2.5, cadence: null, power: null,
	kcal: null, te: null, te_anaerobic: 0, z1: null, z2: null, z3: null, z4: null, z5: null, ...over
} as Activity);

describe('volume', () => {
	it('keeps the longest run of each week, with what the plan still holds', () => {
		outing(addDays(TODAY, -60));
		outing('2026-12-15', { distance_m: 20_000, duration_s: 7200 });
		outing('2026-12-17');
		outing('2026-12-22', { distance_m: 5000, duration_s: 1800 });
		addSession({ date: '2026-12-27', type: 'Sortie longue', title: 'Longue', planned_min: 90 });
		addSession({ date: '2026-12-30', type: 'EF', title: 'Footing', planned_min: 45 });
		const { bars, ahead, long, now, view } = volume();
		expect(view).toBe('trimestre');
		expect(bars).toHaveLength(13);
		expect(bars.at(-2)).toMatchObject({ from: '2026-12-14', km: 30, runs: 2, longest_km: 20, longest_min: 120, min: 180, planned: 0 });
		expect(bars.at(-1)).toMatchObject({ from: '2026-12-21', km: 5, planned: 90 });
		expect(ahead[0]).toMatchObject({ from: '2026-12-28', planned: 45 });
		expect(now).toMatchObject({ km: 45, runs: 4 });
		expect(long).toMatchObject({ longest_min: 120, next: [{ date: '2026-12-27', min: 90 }] });
		expect(fitness().training).toMatchObject({ km: 5 });
	});
	it('covers a month by day and a year by month', () => {
		outing('2026-12-15');
		outing('2026-11-28');
		expect(volume('vue=mois').bars).toHaveLength(31);
		expect(volume('vue=mois').now.km).toBe(10);
		expect(volume('vue=annee').bars.slice(-2).map((b) => b.km)).toEqual([10, 10]);
		expect(volume('vue=mois&au=2026-11-30')).toMatchObject({ now: { km: 10 }, newer: '2026-12-01', older: null });
		// A view these screens do not offer.
		expect(volume('vue=semaine').view).toBe('trimestre');
	});
	it('compares with as many days of the period before, once there were runs', () => {
		outing('2026-12-15');
		expect(volume('vue=mois').before).toBeNull();
		outing('2026-10-31');
		outing('2026-11-10', { distance_m: 6000 });
		outing('2026-11-29');
		expect(volume('vue=mois').before).toMatchObject({ km: 6, runs: 1 });
	});
	it('shows everything by year, from the first outing', () => {
		outing('2023-05-10');
		outing('2026-03-10', { distance_m: 8000 });
		const all = volume('vue=tout');
		expect(all).toMatchObject({ span: { from: '2023-01-01', to: '2026-12-31' }, older: null, newer: null, now: { km: 18 } });
		expect(all.bars.map((b) => b.km)).toEqual([10, 0, 0, 8]);
		// Nothing comes before everything.
		expect(all.before).toBeNull();
		expect(easyRuns('vue=tout').total).toBe(2);
		expect(renfo('vue=tout').columns).toHaveLength(4);
	});
});

describe('easy pace', () => {
	// Reserve of 150 beats: the effort looked at is 50 + 0.62 × 150, rounded to 145.
	beforeEach(() => saveZones({ floors: [100, 120, 146, 160, 175], max: 200, resting: 50, threshold: null, method: 'HR_MAX' }));

	it('brings every run back to the same heart rate', () => {
		for (const back of [2, 6, 9]) outing(addDays(TODAY, -back), { hr: 145, gap_speed: 2.5 });
		for (const back of [58, 62, 65]) outing(addDays(TODAY, -back), { hr: 145, gap_speed: 2.4 });
		const easy = easyRuns();
		expect(easy).toMatchObject({ at: 145, ceiling: 145, total: 6, over: 0 });
		expect(easy.line[0].pace).toBeCloseTo(1000 / 2.4);
		expect(easy.line.at(-1)!.pace).toBe(400);
		expect(easy.bars.reduce((sum, b) => sum + b.under, 0)).toBe(6);
		expect(easyRuns('vue=mois').each).toHaveLength(3);
	});
	it('gives a slower pace to the same speed at a higher heart rate', () => {
		for (const back of [2, 6, 9]) outing(addDays(TODAY, -back), { hr: 155, hr_max: 165 });
		expect(easyRuns().line.at(-1)!.pace).toBeCloseTo(400 * (105 / 95));
	});
	it('uses the cap agreed with the runner everywhere, in place of the watch', () => {
		const id = addSession({ date: addDays(TODAY, -2), type: 'EF', title: 'Footing', planned_min: 60 });
		for (const back of [2, 6, 9]) outing(addDays(TODAY, -back), { hr: 148 });
		const session = () => viewSessions(addDays(TODAY, -2), addDays(TODAY, -2)).sessions.find((s) => s.id === id)!.easy;
		expect(easyRuns()).toMatchObject({ ceiling: 145, agreed: false, over: 3 });
		expect(session()).toMatchObject({ hr: 148, cap: 145, agreed: false, over: true });
		saveEasyCap(150);
		expect(easyRuns()).toMatchObject({ at: 150, ceiling: 150, agreed: true, over: 0 });
		expect(easyRuns().line.at(-1)!.pace).toBeCloseTo(400 * (98 / 100));
		expect(session()).toMatchObject({ cap: 150, agreed: true, over: false });
		saveEasyCap(null);
		expect(easyRuns()).toMatchObject({ ceiling: 145, agreed: false });
	});
	it('leaves out runs broken up by walking: their averages mix the two', () => {
		for (const back of [2, 6, 9]) {
			outing(addDays(TODAY, -back), { hr: 150, speed: 1.9, gap_speed: 1.9 });
			addSession({ date: addDays(TODAY, -back), type: 'EF', title: 'Course et marche', blocks: [{ kind: 'run_walk', label: '', reps: 5, minutes: 3, rest_min: 2 }] });
		}
		expect(easyRuns()).toMatchObject({ line: [], runs: [], total: 0 });
		expect(viewSessions(addDays(TODAY, -2), TODAY).sessions[0]).toMatchObject({ easy: null, activities: [{ hr: 150 }] });
	});
	it('leaves out the treadmill, hills, short runs and hard efforts', () => {
		outing(addDays(TODAY, -2), { sport: 'treadmill_running' });
		outing(addDays(TODAY, -3), { gain_m: 400 });
		outing(addDays(TODAY, -4), { duration_s: 600 });
		outing(addDays(TODAY, -5), { te_anaerobic: 2 });
		const easy = easyRuns();
		expect(easy.runs).toEqual([]);
		expect(easy.line).toEqual([]);
	});
});

it('sorts strength by the muscles of its circuits', () => {
	saveCircuit({ name: 'Tronc', rounds: 3, rest_s: 30, exercises: [{ name: 'Planche', seconds: 45 }] });
	saveCircuit({ name: 'Bas', rounds: 3, rest_s: 30, exercises: [{ name: 'Squat', reps: 15 }, { name: 'Mollets excentriques', reps: 12 }] });
	const strength = (date: string, circuit: string, done = false) => {
		const id = addSession({ date, type: 'Renfo', title: circuit, planned_min: 20, blocks: [{ kind: 'strength', label: circuit, circuit, reps: 3 }] });
		if (done) run('update session set done = 1, actual_min = 20 where id = ?', id);
	};
	strength('2026-12-14', 'Tronc', true);
	strength('2026-12-16', 'Bas');
	strength('2026-12-21', 'Bas', true);
	strength('2026-12-29', 'Tronc');
	const result = renfo('vue=mois');
	const none = { done: 0, planned: 0, missed: 0 };
	const [done, planned, missed] = [{ ...none, done: 1 }, { ...none, planned: 1 }, { ...none, missed: 1 }];
	// Five weeks of December, then three of the plan.
	expect(result.columns[0].from).toBe('2026-11-30');
	expect(result.rows).toEqual([
		{ key: 'core', cells: [none, none, done, none, planned, none, none, none] },
		{ key: 'legs', cells: [none, none, missed, done, none, none, none, none] }
	]);
	expect(result).toMatchObject({ sessions: 2, min: 40, legs: 1, next: [{ date: '2026-12-29', title: 'Tronc', rounds: 3 }] });
	expect(renfo('vue=annee').rows[1].cells.at(-1)).toEqual({ done: 1, planned: 0, missed: 1 });
	expect(Object.fromEntries(result.muscles.map((m) => [m.key, m.sessions]))).toEqual({ core: 1, glutes: 1, thighs: 1, calves: 1 });
});
