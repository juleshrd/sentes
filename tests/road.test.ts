import { beforeEach, describe, expect, it } from 'vitest';
import { addDays, today } from '#lib/dates.js';
import { raceTime } from '#lib/format.js';
import { blockFigures } from '#lib/labels.js';
import { getActivity } from '#lib/server/sessions.js';
import { MIGRATIONS, open, resetForTests, run } from '#lib/server/db.js';
import { bestTimes, saveRecording } from '#lib/server/recording.js';
import { matchReps } from '#lib/server/reps.js';
import { classicTimes, convert, ranFiveKm, roadHistory, setSurface, weeklyKm } from '#lib/server/road.js';
import { viewSheet, saveSheet, sheetSchema } from '#lib/server/race-sheet.js';
import { raceTimes } from '#lib/server/race-times.js';
import { saveRace } from '#lib/server/races.js';
import { goalsOf } from '#lib/server/rewards/skills.js';
import { saveZones } from '#lib/server/zones.js';
import { isRoadRace, splitsOf } from '#lib/terrain.js';
import type { Lap, Sample } from '#lib/server/watch/fit.js';
import type { Block } from '#lib/types.js';
import { activity } from './helpers.js';

beforeEach(resetForTests);
const date = today();
const ago = (days: number) => addDays(date, -days);

/** One sample every five seconds, at the speeds given by the minute. */
const samples = (speeds: number[], hr = 150): Sample[] => {
	const out: Sample[] = [{ time: 0, distance: 0, altitude: 20, hr }];
	for (const speed of speeds) for (let i = 0; i < 12; i++) out.push({ time: out.length * 5, distance: out.at(-1)!.distance + speed * 5, altitude: 20, hr });
	return out;
};
const lap = (over: Partial<Lap>): Lap => ({ seconds: 270, distance_m: 1000, hr: 165, intensity: 0, trigger: 0, ...over });
const interval = (over: Partial<Block> = {}): Block => ({ kind: 'interval', label: '', reps: 3, metres: 1000, pace: '4:30', ...over });

describe('a flat run', () => {
	it('is cut into kilometres, the end included when it is worth a line', () => {
		activity({ id: 'a', date });
		saveRecording('a', samples([...Array(20).fill(3), ...Array(5).fill(4)]), []);
		const splits = splitsOf(JSON.parse(getActivity('a')!.track!));
		expect(splits.map((s) => s.to_km)).toEqual([1, 2, 3, 4, 4.8]);
		expect(splits[0].pace_s).toBeCloseTo(333, 0);
		expect(splits[4].pace_s).toBeCloseTo(250, 0);
		expect(splits[4].hr).toBe(150);
	});
	it('gives its fastest stretches, and none faster than anyone ever ran', () => {
		const best = bestTimes(samples([...Array(20).fill(3), ...Array(5).fill(4), ...Array(10).fill(3)]));
		expect(best['1000'][0]).toBe(250);
		expect(best['5000'][0]).toBeLessThan(1667);
		expect(best['10000']).toBeUndefined();
		expect(bestTimes(samples([3, 30, 30, 3]))['1000']).toBeUndefined();
	});
});

describe('repetitions', () => {
	const rest = lap({ seconds: 120, distance_m: 250, intensity: 4 });
	it('are found between the rests, warm-up left out', () => {
		const [set] = matchReps([interval()], [lap({ intensity: 2, seconds: 600, distance_m: 1020 }), lap({}), rest, lap({ seconds: 268 }), rest, lap({ seconds: 262, distance_m: 990 })]);
		expect(set).toMatchObject({ block: 0, target_s: 270, hr: 165 });
		expect(set.reps.map((r) => Math.round(r.pace_s))).toEqual([270, 268, 265]);
	});
	it('are never made up from the kilometres the watch counts', () => {
		expect(matchReps([interval()], Array.from({ length: 8 }, () => lap({ trigger: 2 })))).toEqual([]);
		expect(matchReps([interval()], Array.from({ length: 3 }, () => lap({})))).toHaveLength(1);
	});
	it('follow the order of the blocks', () => {
		const short = lap({ seconds: 60, distance_m: 250 });
		const sets = matchReps([interval(), interval({ metres: undefined, minutes: 1, pace: undefined })], [lap({}), rest, lap({}), rest, lap({}), rest, short, rest, short, rest, short]);
		expect(sets.map((s) => [s.block, s.reps.length, s.target_s])).toEqual([[0, 3, 270], [1, 3, null]]);
	});
	it('are told by distance, and make a level', () => {
		expect(blockFigures(interval({ rest_min: 2 })).replaceAll('\u00a0', ' ')).toBe('3 × 1000 m, 4:30 /km, récup 2 min');
		expect(blockFigures({ kind: 'easy', label: '', metres: 10_000, pace: '5:50' }).replaceAll('\u00a0', ' ')).toBe('10 km, 5:50 /km');
		const [goal] = goalsOf({ type: 'Qualité', planned_min: null, actual_min: null, blocks: [interval({ done_reps: 2 })] }, null);
		expect(goal).toMatchObject({ skill: 'pace', level: 13.5, reached: 9 });
	});
});

describe('road times', () => {
	it('agree with the published formula', () => {
		// Its own example: a half in 2:00 at 50 km a week makes 4:26:53.
		expect(convert(120, 21.0975, 42.195, 50)).toBeCloseTo(266.9, 0);
		expect(convert(convert(20, 5, 21.0975, 40), 21.0975, 42.195, 40)).toBeCloseTo(convert(20, 5, 42.195, 40), 6);
	});
	it('say nothing from easy runs, and start from a race', () => {
		saveZones({ floors: [95, 114, 142, 157, 172], max: 188, resting: 49, threshold: null, method: null });
		for (let i = 1; i < 30; i += 3) {
			activity({ id: `e${i}`, date: ago(i), distance_m: 10_000, duration_s: 3600, gain_m: 20 });
			saveRecording(`e${i}`, samples(Array(60).fill(2.8), 138), []);
		}
		expect(classicTimes().every((c) => c.estimate === null)).toBe(true);
		expect(classicTimes()[1].record).toMatchObject({ date: expect.any(String) });
		saveRace({ name: '10 km', date: ago(40), distance_km: 10, gain_m: 20, result_min: 46.5 });
		const [five, ten, half, marathon] = classicTimes();
		expect(ten).toMatchObject({ from: { name: '10 km', race: true }, record: { min: 46.5, name: '10 km' } });
		expect(ten.estimate!.mid).toBeCloseTo(46.5, 0);
		expect(five.estimate!.mid).toBeLessThan(23);
		expect(half.estimate!.mid).toBeGreaterThan(102);
		// The 5 km of an easy run is no record next to the pace of that race.
		expect(five.record).toBeNull();
		const width = (e: { low: number; high: number }) => e.high / e.low;
		expect(width(marathon.estimate!)).toBeGreaterThan(width(ten.estimate!) * 1.05);
	});
	it('take an effort held hard, not one run in the hills', () => {
		saveZones({ floors: [95, 114, 142, 157, 172], max: 188, resting: 49, threshold: null, method: null });
		activity({ id: 'hill', date: ago(5), distance_m: 7200, duration_s: 1800, gain_m: 200 });
		saveRecording('hill', samples(Array(30).fill(4), 170), []);
		expect(roadHistory().efforts).toEqual([]);
		activity({ id: 'flat', date: ago(4), distance_m: 7200, duration_s: 1800, gain_m: 10 });
		saveRecording('flat', samples(Array(30).fill(4), 170), []);
		expect(roadHistory().efforts).toMatchObject([{ km: 5, race: false }]);
	});
	it('leave the taper out of the weekly mileage', () => {
		const days = Array.from({ length: 10 }, (_, i) => ({ date: ago(i * 7), km: i < 2 ? 10 : 50, longest: 10 }));
		expect(weeklyKm(date, { days })).toBe(50);
	});
});

describe('a road race', () => {
	const race = (over = {}) => saveRace({ name: 'Marathon', date: addDays(date, 60), distance_km: 42.195, gain_m: 90, target_min: 225, ...over });
	it('is told apart by its climb, else by its distance or by the runner', () => {
		expect([isRoadRace(42.2, 90, null), isRoadRace(42.2, 1500, 'road'), isRoadRace(42.2, null, null), isRoadRace(42.2, null, 'trail'), isRoadRace(30, null, null), isRoadRace(30, null, 'road')]).toEqual([true, false, true, false, false, true]);
	});
	it('has a time every five kilometres, with what to take', () => {
		const { id } = race();
		saveSheet(id, sheetSchema.parse({ start: '09:00', points: [{ name: 'Gel 1', km: 5, kind: 'crew', take: [{ product: 'Gel', quantity: 1 }] }] }), null);
		const view = viewSheet(id)!;
		expect(view).toMatchObject({ road: true, stops_min: 0 });
		expect(view.pace_s).toBeCloseTo(320, 0);
		expect(view.passages.map((p) => p.km)).toEqual([5, 10, 15, 20, 21.0975, 25, 30, 35, 40, 42.195]);
		expect(view.passages[0]).toMatchObject({ take: ['1 × Gel'], min: expect.closeTo(26.7, 1) });
		expect(view.passages.at(-1)!.min).toBeCloseTo(225, 5);
	});
	it('estimates a 10 km from a 5 km, to the second', () => {
		const { id } = race({ name: '10 km', distance_km: 10, gain_m: null, target_min: 42.5 });
		expect(raceTimes('mois')[0]).toMatchObject({ estimate: null, missing: 'effort', road: true });
		saveRace({ name: '5 km', date: ago(10), distance_km: 5, gain_m: 5, result_min: 20.5 });
		const view = viewSheet(id)!;
		expect(view.estimate).toMatchObject({ from: { name: '5 km' }, moved: [] });
		expect(view.estimate!.mid).toBeCloseTo(43, 0);
		expect(view.target).toBe('realistic');
		expect(view.passages).toHaveLength(10);
		expect(raceTime(42.5)).toBe('42:30');
	});
	it('leaves trail races as they were', () => {
		const { id } = race({ gain_m: 1500 });
		setSurface('road');
		expect(viewSheet(id)).toMatchObject({ road: false, passages: [] });
	});
});

it('says a block that alternates running and walking in full', () => {
	expect(blockFigures({ kind: 'run_walk', label: '', reps: 5, minutes: 3, rest_min: 2 })).toBe('5 × 3 min, marche 2 min');
});

it('knows whether 5 km were covered lately', () => {
	activity({ id: 'short', date: ago(3), distance_m: 3900 });
	activity({ id: 'old', date: ago(300), distance_m: 8000 });
	expect(ranFiveKm()).toBe(false);
	activity({ id: 'long', date: ago(2), distance_m: 5020 });
	expect(ranFiveKm()).toBe(true);
});

it('keeps the times of races when the database moves to seconds', () => {
	const db = open(':memory:', MIGRATIONS.slice(0, -1));
	db.exec("insert into race (name, date, target_min, result_min) values ('A', '2030-01-01', 225, 230)");
	db.exec(MIGRATIONS.at(-1)!);
	expect({ ...db.prepare('select target_min, result_min from race').get() }).toEqual({ target_min: 225, result_min: 230 });
	db.exec("update race set target_min = 42.5");
	db.close();
	run('select 1');
});
