import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { addDays, today } from '#lib/dates.js';
import { get, resetForTests, setSetting } from '#lib/server/db.js';
import { garmin } from '#lib/server/garmin/source.js';
import { sync } from '#lib/server/watch/sync.js';
import type { ActivityRow } from '#lib/server/watch/source.js';

const end = today();
const date = addDays(end, -1);
let rows: ActivityRow[];

const record = (sport: string, distance_m: number | null): ActivityRow => ({
	id: 'garmin-1', source: 'garmin', source_id: '1', date, start: `${date} 08:00`,
	name: 'Sortie', sport, distance_m, duration_s: 1800
});

const runDistance = () => get<{ run_m: number | null }>('select run_m from day where date = ?', date)?.run_m;

beforeEach(() => {
	resetForTests();
	rows = [];
	setSetting('watch', 'garmin');
	setSetting('sync_day', end);
	setSetting('past_day', '0000-01-01');
	vi.spyOn(garmin, 'isConnected').mockReturnValue(true);
	vi.spyOn(garmin, 'days').mockResolvedValue([]);
	vi.spyOn(garmin, 'activities').mockImplementation(() => (async function* () { yield rows; })());
	vi.spyOn(garmin, 'extras').mockResolvedValue([]);
	vi.spyOn(garmin, 'filesLeft').mockReturnValue(0);
});

afterEach(() => vi.restoreAllMocks());

it('clears the run total when a day no longer has a run', async () => {
	rows = [record('running', 5000)];
	await sync();
	expect(runDistance()).toBe(5000);
	rows = [record('strength_training', null)];
	await sync();
	expect(runDistance()).toBe(0);
});

it('keeps the last run total while the watch omits its distance', async () => {
	rows = [record('running', 5000)];
	await sync();
	rows = [record('running', null)];
	await sync();
	expect(runDistance()).toBe(5000);
});
