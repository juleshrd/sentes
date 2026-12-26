import { afterEach, expect, it, vi } from 'vitest';
import { resetForTests, setSetting } from '#lib/server/db.js';
import { discoveryOf, forgetExplored } from '#lib/server/explored.js';
import { garmin } from '#lib/server/garmin/source.js';
import { journal } from '#lib/server/journal.js';
import { listOutings } from '#lib/server/race-estimate.js';
import { flatRuns, saveRecording } from '#lib/server/recording.js';
import { readEntries } from '#lib/server/rewards/index.js';
import { roadHistory } from '#lib/server/road.js';
import { shapesOf } from '#lib/server/routes.js';
import { isRun } from '#lib/server/sessions.js';
import { easyHistory } from '#lib/server/training.js';
import type { Sample } from '#lib/server/watch/fit.js';
import { pastImport, saveDay } from '#lib/server/watch/sync.js';
import { figuresOf } from '#lib/share/figures.js';
import { activity } from './helpers.js';

const DAY = '2030-01-07';
const SPORTS = [
	{ sport: 'running', run: true, indoor: false, label: 'Course à pied' },
	{ sport: 'ultra_run', run: true, indoor: false, label: 'Course à pied' },
	{ sport: 'obstacle_run', run: true, indoor: false, label: 'Course à pied' },
	{ sport: 'trail_running', run: true, indoor: false, label: 'Trail' },
	{ sport: 'virtual_run', run: true, indoor: true, label: 'Course sur tapis' },
	{ sport: 'treadmill_running', run: true, indoor: true, label: 'Course sur tapis' },
	{ sport: 'indoor_running', run: true, indoor: true, label: 'Course sur tapis' },
	{ sport: 'cycling', run: false, indoor: false, label: 'Vélo' }
] as const;

const samples: Sample[] = Array.from({ length: 60 }, (_, i) => ({
	time: i * 60, distance: i * 10_000 / 59, altitude: 20, hr: 150,
	lon: 7, lat: 48 + (i * 10_000 / 59) / 111_195
}));

afterEach(() => {
	vi.restoreAllMocks();
	vi.useRealTimers();
});

it('classifies every sport the same way in each use', () => {
	vi.useFakeTimers({ now: new Date(`${DAY}T12:00:00Z`) });
	vi.spyOn(garmin, 'isConnected').mockReturnValue(true);
	for (const { sport, run, indoor, label } of SPORTS) {
		resetForTests();
		setSetting('watch', 'garmin');
		setSetting('sync_day', DAY);
		setSetting('past_day', '2005-01-01');
		for (let i = 0; i < 11; i++) activity({ id: `pending-${sport}-${i}`, date: DAY, sport });
		const pending = pastImport();
		if (indoor) expect.soft(pending, `${sport}: indoor files`).toBeNull();
		else expect.soft(pending, `${sport}: outdoor files`).toMatchObject({ routes: 11 });

		resetForTests();
		forgetExplored();
		const a = activity({
			id: sport, date: DAY, sport, distance_m: 10_000, duration_s: 3600, gain_m: 0,
			hr: 140, hr_max: 180, speed: 2.5, gap_speed: 2.5, te_anaerobic: 0
		});
		saveDay({ date: DAY, rhr: 50 });
		expect.soft(isRun(sport), `${sport}: reference`).toBe(run);
		expect.soft(figuresOf(a).some((f) => f.key === 'pace'), `${sport}: shared pace`).toBe(run);
		expect.soft(shapesOf([{ id: sport }]).get(sport)?.missing, `${sport}: missing route`).toBe(indoor ? 'indoor' : 'waiting');
		expect.soft(easyHistory(new URLSearchParams({ au: DAY })).at, `${sport}: heart-rate maximum`).toBe(run ? 130 : null);

		saveRecording(sport, samples, []);
		const outdoor = run && !indoor;
		expect.soft(flatRuns('0000-01-01', '9999-12-31').map((r) => r.id), `${sport}: best times`).toEqual(outdoor ? [sport] : []);
		expect.soft(listOutings(DAY).map((o) => o.id), `${sport}: race estimates`).toEqual(outdoor ? [sport] : []);
		expect.soft(roadHistory(DAY).days.map((d) => d.date), `${sport}: weekly distance`).toEqual(run ? [DAY] : []);
		expect.soft(discoveryOf([sport])?.id ?? null, `${sport}: explored map`).toBe(outdoor ? sport : null);
		const entry = journal(10).months.flatMap((m) => m.entries).find((e) => e.key === sport);
		expect.soft(entry?.title, `${sport}: label`).toBe(label);
		expect.soft(entry?.filters.includes('tapis'), `${sport}: indoor filter`).toBe(run && indoor);
		expect.soft(readEntries(DAY).entries.find((e) => e.key === `a${sport}`)?.indoor, `${sport}: rewards`).toBe(indoor);
	}
});
