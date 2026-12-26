import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { addDays, daysBetween, today } from '#lib/dates.js';
import { all, deleteSetting, get, getSetting, resetForTests, setSetting } from '#lib/server/db.js';
import { garmin } from '#lib/server/garmin/source.js';
import { addSession } from '#lib/server/plan.js';
import { markSeen } from '#lib/server/rewards/index.js';
import { getSession, logFeedback } from '#lib/server/sessions.js';
import { importPast, pastImport, saveActivity, sync, useWatch } from '#lib/server/watch/sync.js';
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

it('refills every day in a multi-day page with its own activities', async () => {
	const earlier = addDays(end, -2);
	const earlierSession = addSession({ date: earlier, type: 'EF', title: 'Earlier' });
	const currentSession = addSession({ date, type: 'EF', title: 'Current' });
	rows = [
		{ ...record('running', 4000), id: 'garmin-earlier', source_id: 'earlier', date: earlier, start: `${earlier} 08:00` },
		{ ...record('running', 6000), id: 'garmin-current', source_id: 'current' }
	];
	await sync();
	expect(getSession(earlierSession)).toMatchObject({ done: 1, km: 4, actual_min: 30 });
	expect(getSession(currentSession)).toMatchObject({ done: 1, km: 6, actual_min: 30 });
	expect(get<{ run_m: number }>('select run_m from day where date = ?', earlier)).toEqual({ run_m: 4000 });
	expect(runDistance()).toBe(6000);
});

describe('an activity deleted from the watch account', () => {
	const old = addDays(end, -40);
	const older = { ...record('running', 9000), id: 'garmin-old', source_id: 'old', date: old, start: `${old} 08:00` };
	const deleted = { ...record('running', 5000), id: 'garmin-2', source_id: '2' };
	const kept = { ...record('running', 7000), id: 'garmin-3', source_id: '3', date: end, start: `${end} 08:00` };
	let account: ActivityRow[];
	let gone: MockInstance<(id: string) => Promise<boolean>>;
	let session: number;
	const ids = () => all<{ id: string }>('select id from activity order by id').map((a) => a.id);

	beforeEach(async () => {
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		account = [older, deleted, kept];
		saveActivity(older);
		vi.mocked(garmin.activities).mockImplementation((from, to) => (async function* () { yield account.filter((a) => a.date >= from && a.date <= to); })());
		gone = vi.spyOn(garmin as Required<typeof garmin>, 'isGone').mockResolvedValue(true);
		session = addSession({ date, type: 'EF', title: 'EF' });
		await sync();
		expect(getSession(session)).toMatchObject({ done: 1, km: 5 });
	});

	it('leaves the app, and its session is to do again', async () => {
		markSeen(`s${session}`, []);
		account = [older, kept];
		await sync();
		expect(ids()).toEqual(['garmin-3', 'garmin-old']);
		expect(getSession(session)).toMatchObject({ done: 0, km: null, actual_min: null });
		expect(runDistance()).toBe(0);
		expect(get('select 1 from reward')).toBeUndefined();
		expect(gone).toHaveBeenCalledTimes(1);
	});
	it('leaves a session the runner told as they told it', async () => {
		logFeedback(getSession(session)!, { rating: 8, feeling: 'Bien' }, 'Claude');
		account = [older, kept];
		await sync();
		expect(ids()).not.toContain('garmin-2');
		expect(getSession(session)).toMatchObject({ done: 1, rating: 8, feeling: 'Bien', km: 5 });
	});
	it('gives the session to the recording that stays', async () => {
		account = [older, { ...deleted, id: 'garmin-4', source_id: '4', distance_m: 5200 }, kept];
		await sync();
		expect(getSession(session)).toMatchObject({ done: 1, km: 5.2 });
	});
	it('stays when the answer is empty, or comes from another account', async () => {
		account = [];
		await sync();
		account = [{ ...kept, id: 'garmin-9', source_id: '9' }];
		await sync();
		expect(ids()).toEqual(['garmin-2', 'garmin-3', 'garmin-9', 'garmin-old']);
		expect(gone).not.toHaveBeenCalled();
	});
	it('stays when the recording still exists, or when nobody can tell', async () => {
		account = [older, kept];
		gone.mockResolvedValue(false);
		await sync();
		gone.mockRejectedValue(new WatchError(503, 'down'));
		await sync();
		expect(ids()).toContain('garmin-2');
		expect(getSession(session)!.done).toBe(1);
		expect(getSetting('sync_error')).toBeUndefined();
	});
	it('stays when the list itself fails', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.mocked(garmin.activities).mockImplementation(() => (async function* () { yield [kept]; throw new WatchError(500, 'down'); })());
		await sync();
		expect(ids()).toContain('garmin-2');
	});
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
	it('says what is still to come, and nothing once it is all here', async () => {
		await sync();
		expect(pastImport()).toMatchObject({ since: addDays(end, -120), routes: null, paused: false });
		for (let i = 0; i < 10; i++) await importPast();
		expect(pastImport()!.since! < addDays(end, -250)).toBe(true);
		for (let i = 0; i < 160; i++) await importPast();
		expect(pastImport()).toBeNull();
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
		// Test files share this module: another one must not find the past still waiting.
		useWatch('garmin');
		await sync();
	});
});
