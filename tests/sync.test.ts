import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, daysBetween, today } from '#lib/dates.js';
import { deleteSetting, get, getSetting, resetForTests, setSetting } from '#lib/server/db.js';
import { garmin } from '#lib/server/garmin/source.js';
import { importPast, sync } from '#lib/server/watch/sync.js';
import { WatchError, type ActivityRow } from '#lib/server/watch/source.js';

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

describe('the past', () => {
	/** An account that starts eight years ago, then three years without a watch. */
	const lived = addDays(end, -8 * 365);
	const worn = [addDays(end, -200), addDays(end, -4 * 365), lived];
	const inside = (from: string, to: string) => worn.filter((d) => d >= from && d <= to);
	let long: WatchError | null;
	beforeEach(() => {
		deleteSetting('past_day');
		long = null;
		vi.spyOn(garmin, 'days').mockImplementation(async (from, to) => inside(from, to).map((date) => ({ date, steps: 8000 })));
		vi.spyOn(garmin, 'activities').mockImplementation((from, to) => (async function* () {
			if (long && daysBetween(from, to) > 200) throw long;
			yield inside(from, to).map((date) => ({ ...record('running', 6000), id: `garmin-${date}`, source_id: date, date, start: `${date} 08:00` }));
		})());
	});
	const syncAll = async () => {
		await sync();
		for (let i = 0; i < 160; i++) await importPast();
	};

	it('never holds back an opening: a sync leaves the past alone', async () => {
		await sync();
		expect(getSetting('past_day')).toBeUndefined();
		expect(get('select count(*) n from activity where date < ?', addDays(end, -150))).toEqual({ n: 0 });
	});
	it('goes back to the first day of the account, over holes, then stops asking', async () => {
		await syncAll();
		expect(get('select min(date) first, count(*) n from activity')).toEqual({ first: lived, n: 3 });
		expect(get('select steps, run_m from day where date = ?', lived)).toEqual({ steps: 8000, run_m: 6000 });
		expect(get('select count(*) n from notice')).toEqual({ n: 0 });
		vi.mocked(garmin.days).mockClear();
		await importPast();
		expect(garmin.days).not.toHaveBeenCalled();
		await sync();
		// The last week only.
		expect(garmin.days).toHaveBeenCalledTimes(1);
	});
	it('goes month by month when a long period is refused', async () => {
		long = new WatchError(400, 'too long');
		await syncAll();
		expect(get('select count(*) n from activity')).toEqual({ n: 3 });
	});
	it('waits when the brand has had enough, and picks up from there', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		const answer = vi.mocked(garmin.days).getMockImplementation()!;
		vi.mocked(garmin.days).mockImplementation(async (from, to) => {
			if (to < addDays(end, -100)) throw new WatchError(429, 'enough');
			return answer(from, to);
		});
		await syncAll();
		const reached = getSetting('past_day');
		await importPast();
		expect(getSetting('past_day')).toBe(reached);
		expect(getSetting('sync_error')).toBeUndefined();
		vi.mocked(garmin.days).mockImplementation(answer);
		vi.useFakeTimers({ now: Date.now() + 7 * 3600_000, toFake: ['Date'] });
		await importPast();
		expect(getSetting('past_day')! < reached!).toBe(true);
		vi.useRealTimers();
	});
});
