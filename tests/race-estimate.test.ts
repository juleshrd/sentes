import { beforeEach, describe, expect, it } from 'vitest';
import { addDays, today } from '#lib/dates.js';
import { resetForTests, run } from '#lib/server/db.js';
import { estimateOn, estimateRace, judge, listOutings, type Outing } from '#lib/server/race-estimate.js';
import { saveSheet, sheetSchema, sheetWarnings, viewSheet } from '#lib/server/race-sheet.js';
import { raceTimes } from '#lib/server/race-times.js';
import { saveRace, setTarget } from '#lib/server/races.js';

beforeEach(resetForTests);

const DAY = '2030-06-01';
/** Runs at 6 min/km, slower as they get longer. */
const outing = (ago: number, km: number, over: Partial<Outing> = {}): Outing => ({ id: `${ago}`, date: addDays(DAY, -ago), name: 'Sortie', km, gain_m: 0, min: 60 * (km / 10) ** 1.08, race: false, ...over });
const base = Array.from({ length: 12 }, (_, i) => outing(3 + i * 7, 8 + (i % 4) * 4));
const width = (e: { off: number } | null) => e!.off;

describe('a race time from the outings', () => {
	it('finds the time of a runner who follows the curve', () => {
		const found = estimateOn(DAY, { km: 40, gain_m: 0 }, base)!;
		expect(Math.abs(found.min / (60 * 4 ** 1.08) - 1)).toBeLessThan(0.01);
	});
	it('counts the climb', () => {
		const time = (gain_m: number) => estimateOn(DAY, { km: 40, gain_m }, base)!.min;
		expect(time(1000)).toBeGreaterThan(time(0) * 1.2);
	});
	it('is less sure of a race far beyond what was run, and surer after a long run', () => {
		const long = [...base, outing(2, 38)];
		expect(width(estimateOn(DAY, { km: 110, gain_m: 0 }, base))).toBeGreaterThan(width(estimateOn(DAY, { km: 42, gain_m: 0 }, base)));
		expect(width(estimateOn(DAY, { km: 42, gain_m: 0 }, long))).toBeLessThan(width(estimateOn(DAY, { km: 42, gain_m: 0 }, base)));
	});
	it('gets faster with fitness, and hardly moves for one stroll', () => {
		const at = (outings: Outing[]) => estimateOn(DAY, { km: 40, gain_m: 0 }, outings)!.min;
		expect(at([...base, outing(2, 20, { min: 110 }), outing(5, 24, { min: 130 })])).toBeLessThan(at(base));
		expect(at([...base, outing(2, 20, { min: 240 })]) / at(base)).toBeLessThan(1.03);
	});
	it('does not rank future or too-old outings as recent changes', () => {
		const course = { km: 40, gain_m: 0, stops_min: 0 };
		const expected = estimateRace(DAY, course, base)!.moved;
		const actual = estimateRace(DAY, course, [...base, outing(-5, 30), outing(4 * 365, 30)])!.moved;
		expect(actual).toEqual(expected);
	});
	it('only knows what came before that day, and says nothing with too little', () => {
		expect(estimateOn(addDays(DAY, -40), { km: 40, gain_m: 0 }, base.slice(0, 5))).toBeNull();
		expect(estimateOn(DAY, { km: 40, gain_m: 0 }, base.slice(0, 4))).toBeNull();
	});
	it('judges a target against the range', () => {
		const range = { low: 400, mid: 460, high: 520 };
		expect([380, 420, 455, 520, 540].map((time) => judge(time, range))).toEqual(['too_fast', 'bold', 'realistic', 'realistic', 'safe']);
	});
});

describe('for the races to come', () => {
	const date = today();
	const record = (ago: number, km: number, sport = 'running') => run(
		"insert into activity (id, source, source_id, date, start, name, sport, distance_m, duration_s, moving_s, gain_m) values (?, 'demo', ?, ?, ?, 'Sortie', ?, ?, ?, ?, 0)",
		`${sport}-${ago}`, `${sport}-${ago}`, addDays(date, -ago), `${addDays(date, -ago)} 10:00`, sport, km * 1000, km * 400, km * 360);
	const coming = (over = {}) => saveRace({ name: 'Essai', date: addDays(date, 60), distance_km: 40, gain_m: 500, ...over });
	const fill = () => { for (let i = 1; i <= 10; i++) record(i * 6, 10 + i); };

	it('reads runs outdoors, races marked as such, and old races the watch never saw', () => {
		record(1, 12);
		record(2, 12, 'treadmill_running');
		record(3, 12, 'cycling');
		saveRace({ name: 'Vue', date: addDays(date, -1), distance_km: 12 });
		saveRace({ name: 'Ancienne', date: addDays(date, -400), distance_km: 50, gain_m: 1000, result_min: 420 });
		expect(listOutings(date).map((o) => [o.name, o.race, Math.round(o.min)])).toEqual([['Vue', true, 72], ['Ancienne', true, 404]]);
	});
	it('gives the sheet its passing times until a target is chosen', () => {
		fill();
		const { id } = coming();
		saveSheet(id, sheetSchema.parse({ start: '08:00', points: [{ name: 'A', km: 12 }, { name: 'B', km: 25, stop_min: 10 }, { name: 'C', km: 30, kind: 'check' }] }), null);
		const view = viewSheet(id)!;
		expect(view).toMatchObject({ times_from: 'estimate', stops_min: 14, goal_min: view.estimate!.mid, target: null });
		expect(view.estimate!.low).toBeLessThan(view.estimate!.mid);
		expect(view.points.at(-1)!.arrive_min).toBe(view.estimate!.mid);
		setTarget(id, 100);
		expect(viewSheet(id)).toMatchObject({ times_from: 'target', target: 'too_fast', goal_min: 100 });
		expect(sheetWarnings(viewSheet(id)!).join()).toMatch(/faster than the whole range/);
		setTarget(id, null);
		expect(viewSheet(id)!.times_from).toBe('estimate');
	});
	it('says when the climb is missing, and why a race has no time', () => {
		fill();
		const { id } = coming({ gain_m: undefined });
		coming({ distance_km: 8 });
		coming({ distance_km: undefined });
		saveRace({ name: 'Passée', date: addDays(date, -5), distance_km: 40 });
		expect(sheetWarnings(viewSheet(id)!).join()).toMatch(/Climb unknown/);
		expect(raceTimes('annee').map((r) => r.missing)).toEqual([null, 'short', 'distance']);
		expect(raceTimes('mois')[0].line.at(-1)!.date).toBe(date);
	});
	it('has nothing to say without outings', () => {
		coming();
		expect(raceTimes('mois')[0]).toMatchObject({ estimate: null, missing: 'outings', line: [] });
	});
});
