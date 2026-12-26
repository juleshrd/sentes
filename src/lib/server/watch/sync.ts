import { setTimeout as rest } from 'node:timers/promises';
import { addDays, today } from '../../dates.js';
import { buildTrack } from '../climbs.js';
import { coros } from '../coros/source.js';
import { all, deleteSetting, get, getSetting, run, setSetting, transaction, upsert } from '../db.js';
import { garmin } from '../garmin/source.js';
import { accessRefused, accessWorks, announce, sendAccessNotice, sendNotices } from '../notices.js';
import { hasDevices } from '../push.js';
import { ROUTE_FROM_M, saveRoute, TRACK_TRIES } from '../routes.js';
import { activitiesBetween, fillFromActivities, fillFromActivitiesForDates, getActivity, isRun, removeActivity } from '../sessions.js';
import type { Totals } from './fit.js';
import { BRANDS, type ActivityRow, type Brand, type DayRow, WatchError, type WatchSource } from './source.js';

const HISTORY_DAYS = 120;
const RECHECK_DAYS = 7;
const CHUNK_DAYS = 28;
/** Older files per tick, a second apart: the past must never slow the app down, nor tire the brand. */
const PAST_FILES = 10;
const FILE_PAUSE_MS = 1000;
/** After a year without anything, ask for the next older activity instead of going month by month. */
const PAST_EMPTY_CHUNKS = 13;
/** For a brand that cannot say, the past ends after five years without anything. */
const PAST_END_CHUNKS = 65;
/** No watch recorded steps or runs online before this. */
const PAST_FLOOR = '2005-01-01';
/** The past must never use up what the brand allows for the day under way. */
const PAST_PAUSE_MS = 6 * 3600_000;
const PAST_TRIES = 3;
const BACKGROUND_MINUTES = 30;
/**
 * With notifications on, one small request looks for a new activity between two full syncs, which are then
 * further apart: in all, the brand gets about as many requests as without notifications.
 */
const LOOK_MINUTES = 5;
const LOOK_HOURS = [6, 22];
/** A refusal can be a passing trouble on their side: ask again soon, then leave them alone. */
const REFUSED_AGAIN_MINUTES = 30;
const REFUSED_MINUTES = 6 * 60;
const BACKGROUND_MINUTES_LOOKING = 60;
const TICK_MS = 30_000;
const TRACKS_PER_SYNC = 100;
const REFUSALS_IN_A_ROW = 3;

const SOURCES: Record<Brand, WatchSource> = { garmin, coros };
/** One watch at a time. */
export const watch = () => Object.values(SOURCES).find((s) => s.isConnected());

/** What a sync remembers about the watch it reads. */
const PROGRESS = ['sync_at', 'sync_day', 'sync_error', 'past_day', 'past_tries', 'past_empty', 'track_error', 'format_error'];

/** After a new watch has been connected: lets the other one go and starts the import. What it recorded stays. */
export function useWatch(brand: Brand) {
	for (const source of Object.values(SOURCES)) if (source.brand !== brand) source.forget();
	// Before other brands were supported, every watch was a Garmin one.
	if ((getSetting('watch') ?? 'garmin') !== brand) PROGRESS.forEach(deleteSetting);
	setSetting('watch', brand);
	accessWorks();
	pausedUntil = pastPausedUntil = 0;
	void sync();
}

export function forgetWatch() {
	const source = watch();
	if (!source) return;
	source.forget();
	accessWorks();
	deleteSetting('sync_error');
	deleteSetting('track_error');
	deleteSetting('format_error');
}

let pastPausedUntil = 0;
let running: Promise<void> | undefined;
let pausedUntil = 0;
export const isSyncing = () => running !== undefined;

/** Starts a sync, or joins the one under way. */
export function sync(): Promise<void> {
	if (running) return running;
	const source = watch();
	if (!source) return Promise.resolve();
	const replaced = () => watch() !== source;
	return (running = doSync(source, replaced)
		.then(() => {
			if (replaced()) return;
			deleteSetting('sync_error');
			accessWorks();
			pausedUntil = 0;
		})
		.catch((error: unknown) => {
			if (replaced()) return;
			setSetting('sync_error', isRefusal(error) ? 'key' : 'network');
			pauseAfter(error);
			console.error('[sync]', error instanceof Error ? error.message : error);
		})
		.finally(() => {
			running = undefined;
			// Another watch was connected meanwhile: its turn.
			if (replaced()) void sync();
		}));
}

const isRefusal = (error: unknown) => error instanceof WatchError && error.isKeyRefused;

/** No brand says how many requests are too many: when one says no, leave it alone for a while. */
function pauseAfter(error: unknown) {
	const refused = isRefusal(error) && (accessRefused() ? REFUSED_MINUTES : REFUSED_AGAIN_MINUTES);
	pausedUntil = Date.now() + (refused ? refused : error instanceof WatchError && error.status === 429 ? 30 : 5) * 60_000;
}

const isStale = (minutes: number) =>
	watch() !== undefined && Date.now() > pausedUntil && Date.now() - Number(getSetting('sync_at') ?? 0) > minutes * 60_000;

/** Refreshes in the background when the last sync is older than `minutes`. */
export function syncIfStale(minutes: number) {
	if (isStale(minutes)) void sync();
}

/** For someone who has just finished a run: waits for fresh data, but not for long. */
export async function syncNow(patienceMs = 12_000) {
	if (!isStale(1) && !running) return;
	let timer;
	await Promise.race([sync(), new Promise((resolve) => (timer = setTimeout(resolve, patienceMs)))]);
	clearTimeout(timer);
}

let timer: NodeJS.Timeout | undefined;
export function startSchedule() {
	timer ??= setInterval(tick, TICK_MS).unref();
	tick();
}

function tick() {
	syncIfStale(hasDevices() ? BACKGROUND_MINUTES_LOOKING : BACKGROUND_MINUTES);
	void lookForActivity();
	void importPast().catch((error) => console.error('[sync]', error));
	void sendNotices().catch((error) => console.error('[notices]', error));
	void sendAccessNotice().catch((error) => console.error('[notices]', error));
}

let lookedAt = 0;
/** Asks for the latest activities only, and syncs when one of them is new. */
export async function lookForActivity(now = new Date()) {
	const [from, to] = LOOK_HOURS;
	const source = watch();
	if (!source || running || !hasDevices() || now.getHours() < from || now.getHours() >= to) return;
	if (!isStale(LOOK_MINUTES) || now.getTime() - lookedAt < LOOK_MINUTES * 60_000) return;
	lookedAt = now.getTime();
	try {
		const latest = await source.activities(addDays(today(now), -1), today(now), 5).next();
		accessWorks();
		if (!latest.done && latest.value.some((a) => !isKnown(a.id))) await sync();
	} catch (error) {
		pauseAfter(error);
		if (isRefusal(error)) setSetting('sync_error', 'key');
		console.error('[sync]', error instanceof Error ? error.message : error);
	}
}

async function doSync(source: WatchSource, replaced: () => boolean) {
	const startedAt = Date.now();
	deleteSetting('format_error');
	const end = today();
	const first = getSetting('sync_day');
	const from = first ? addDays(first < end ? first : end, -RECHECK_DAYS) : addDays(end, -HISTORY_DAYS);

	for (let start = from; start <= end; start = addDays(start, CHUNK_DAYS)) {
		const last = addDays(start, CHUNK_DAYS - 1);
		await syncDays(source, start, last < end ? last : end);
		if (replaced()) return;
	}
	// The first import is history, not news.
	const listed = await syncActivities(source, from, end, first !== undefined);
	if (first && !replaced()) await dropDeleted(source, replaced, from, end, listed);
	const extras = await source.extras();
	if (replaced()) return;
	extras.forEach(saveDay);
	setSetting('sync_day', end);
	setSetting('sync_at', String(startedAt));
	await syncTracks(source, replaced, { from, limit: TRACKS_PER_SYNC });
}

let importing = false;
/** One small step into the past, days and activities first, then their routes. Only ever called by the clock: opening the app asks for fresh data alone. */
export async function importPast() {
	const source = watch();
	const end = getSetting('sync_day');
	if (!source || !end || running || importing || Date.now() < pastPausedUntil) return;
	const replaced = () => watch() !== source;
	importing = true;
	try {
		if (!(await syncPast(source, replaced, end))) await syncTracks(source, replaced, { from: PAST_FLOOR, limit: PAST_FILES, pause: FILE_PAUSE_MS });
	} finally {
		importing = false;
	}
}

async function syncDays(source: WatchSource, from: string, to: string) {
	const rows = await source.days(from, to);
	transaction(() => rows.forEach(saveDay));
	return rows;
}

/** Writes only what the watch gave, so that a gap in an answer never erases a value. */
export function saveDay(row: DayRow) {
	if (!row.date) return;
	const known = Object.fromEntries(Object.entries(row).filter(([, v]) => v !== null && v !== undefined));
	upsert('day', 'date', known as Record<string, string | number>);
}

export function saveActivity(activity: ActivityRow) {
	const given = Object.fromEntries(Object.entries(activity).filter(([, v]) => v !== undefined));
	upsert('activity', 'id', given as Record<string, string | number | null>);
}

const isKnown = (id: string) => get('select 1 from activity where id = ?', id) !== undefined;
const knownActivities = (activities: ActivityRow[]) => new Set(
	all<{ id: string }>('select id from activity where id in (select value from json_each(?))', JSON.stringify(activities.map((a) => a.id)))
		.map((a) => a.id)
);

async function syncActivities(source: WatchSource, from: string, to: string, news: boolean): Promise<Set<string>> {
	const listed = new Set<string>();
	const dates = new Set<string>();
	for await (const activities of source.activities(from, to)) {
		transaction(() => {
			const known = news && activities.length ? knownActivities(activities) : new Set<string>();
			for (const activity of activities) {
				const isNew = news && !known.has(activity.id);
				saveActivity(activity);
				known.add(activity.id);
				if (isNew) announce(activity);
				dates.add(activity.date);
				listed.add(activity.id);
			}
		});
	}
	transaction(() => {
		const byDay = fillFromActivitiesForDates([...dates]);
		for (const date of dates) saveRuns(date, byDay.get(date) ?? []);
	});
	return listed;
}

/**
 * Removes recent activities that the runner deleted from the watch account. An empty or partial answer must never
 * pass for that: a second, longer list has to miss the activity too while it still holds an older one known here,
 * which also tells another account apart, and the brand has to say that the recording itself is gone.
 */
async function dropDeleted(source: WatchSource, replaced: () => boolean, from: string, to: string, listed: Set<string>) {
	if (!source.isGone) return;
	const missing = all<{ id: string; source_id: string; date: string }>(
		'select id, source_id, date from activity where source = ? and date between ? and ?', source.brand, from, to
	).filter((a) => !listed.has(a.id));
	if (!missing.length) return;
	try {
		const longer = new Set<string>();
		for await (const page of source.activities(addDays(to, -HISTORY_DAYS), to)) for (const a of page) longer.add(a.id);
		const older = all<{ id: string }>('select id from activity where source = ? and date < ?', source.brand, from);
		if (!older.some((a) => longer.has(a.id))) return;
		for (const activity of missing) {
			if (longer.has(activity.id) || !(await source.isGone(activity.source_id))) continue;
			if (replaced()) return;
			transaction(() => {
				removeActivity(activity);
				saveRuns(activity.date, activitiesBetween(activity.date, activity.date));
			});
			console.log(`[sync] ${activity.id} was deleted from the watch account`);
		}
	} catch (error) {
		// Nothing is lost by asking again at the next sync.
		console.warn('[sync] could not check for deleted activities:', error instanceof Error ? error.message : error);
	}
}

function saveRuns(date: string, activities: Pick<ActivityRow, 'sport' | 'distance_m' | 'duration_s' | 'gain_m'>[]) {
	const runs = activities.filter((a) => isRun(a.sport));
	if (!runs.length) return saveDay({ date, run_m: 0, run_s: 0, climb_m: 0 });
	const total = (key: 'distance_m' | 'duration_s' | 'gain_m') => {
		const known = runs.flatMap((a) => a[key] ?? []);
		return known.length ? Math.round(known.reduce((sum, n) => sum + n, 0)) : null;
	};
	saveDay({ date, run_m: total('distance_m'), run_s: total('duration_s'), climb_m: total('gain_m') });
}

function pastProgress() {
	const reached = getSetting('past_day');
	const empty = Number(getSetting('past_empty') ?? 0);
	return { reached, empty, over: empty >= PAST_END_CHUNKS || (reached !== undefined && reached <= PAST_FLOOR) };
}

/**
 * Goes back in time for days and activities, latest first, and picks up where it stopped.
 * What happened before Sentes is history: nothing is announced.
 */
async function syncPast(source: WatchSource, replaced: () => boolean, end: string): Promise<boolean> {
	const { reached, empty, over } = pastProgress();
	if (over) return false;
	if (reached && empty === PAST_EMPTY_CHUNKS) {
		await skipHole(source, reached);
		return true;
	}
	const to = reached ? addDays(reached, -1) : end;
	const from = addDays(to, 1 - CHUNK_DAYS);
	try {
		const days = await syncDays(source, from, to);
		const activities: ActivityRow[] = [];
		for await (const page of source.activities(from, to)) activities.push(...page);
		if (replaced()) return true;
		const grouped = Map.groupBy(activities, (a) => a.date);
		const dates = [...grouped.keys()];
		// A day already told by another watch would count twice.
		const otherSources = new Set(all<{ date: string }>(
			'select distinct date from activity where date in (select value from json_each(?)) and source != ?',
			JSON.stringify(dates), source.brand
		).map((row) => row.date));
		const writable = dates.filter((date) => !otherSources.has(date));
		transaction(() => {
			for (const date of writable) grouped.get(date)!.forEach(saveActivity);
			const byDay = fillFromActivitiesForDates(writable);
			for (const date of writable) saveRuns(date, byDay.get(date) ?? []);
			setSetting('past_day', from);
			const isInside = ({ date }: { date?: string }) => date !== undefined && date >= from && date <= to;
			const isLived = activities.some(isInside) || days.some((d) => isInside(d) && (d.steps || d.rhr || d.sleep_s));
			setSetting('past_empty', String(isLived ? 0 : empty + 1));
			deleteSetting('past_tries');
		});
	} catch (error) {
		console.warn(`[sync] no history from ${from}:`, error instanceof Error ? error.message : error);
		const isAboutThisPeriod = error instanceof WatchError && error.status < 500 && error.status !== 429 && !error.isKeyRefused;
		if (!isAboutThisPeriod) {
			pastPausedUntil = Date.now() + (error instanceof WatchError && error.status === 429 ? PAST_PAUSE_MS : BACKGROUND_MINUTES * 60_000);
			return true;
		}
		const tries = Number(getSetting('past_tries') ?? 0) + 1;
		// Once a period has been refused for good, the ones before it are asked once each.
		if (!empty && tries < PAST_TRIES) {
			setSetting('past_tries', String(tries));
			return true;
		}
		// The brand will never give this period: leave a hole and go on.
		setSetting('past_day', from);
		setSetting('past_empty', String(empty + 1));
		deleteSetting('past_tries');
	}
	return true;
}

/** Jumps over years without a watch, to the activity before them, or to the end of the past. */
async function skipHole(source: WatchSource, reached: string): Promise<void> {
	try {
		const page = await source.activities(PAST_FLOOR, addDays(reached, -1), 1).next();
		const older = page.done ? undefined : page.value.find((a) => a.date < reached);
		if (!older) return void setSetting('past_day', PAST_FLOOR);
		// With the weeks after it, when the watch was still worn.
		const from = addDays(older.date, CHUNK_DAYS);
		setSetting('past_day', from < reached ? from : reached);
		setSetting('past_empty', '0');
	} catch (error) {
		if (!(error instanceof WatchError) || error.isKeyRefused || error.status === 429 || error.status >= 500) {
			pastPausedUntil = Date.now() + PAST_PAUSE_MS;
			return;
		}
		// Such a long period is refused: go on month by month.
		setSetting('past_empty', String(PAST_EMPTY_CHUNKS + 1));
	}
}

/** Asks for the brand. */
const WITHOUT_ROUTE = `activity a where source = ? and track_tries < ${TRACK_TRIES} and distance_m > ${ROUTE_FROM_M}
	and sport not like '%treadmill%' and sport not like '%indoor%' and not exists (select 1 from route where activity_id = a.id)`;

interface Batch { from: string; limit: number; /** Between two files, for the older ones. */ pause?: number }

/** Elevation profiles and routes come from the original files, a few at a time, latest first. */
async function syncTracks(source: WatchSource, replaced: () => boolean, { from, limit, pause }: Batch) {
	const waiting = all<{ id: string; source_id: string; date: string }>(
		`select id, source_id, date from ${WITHOUT_ROUTE} and date >= ? order by start desc limit ?`, source.brand, from, Math.min(source.filesLeft(), limit)
	);
	let refusals = 0;
	for (const [i, { id, source_id, date }] of waiting.entries()) {
		if (pause && i) await rest(pause);
		// Fresh data goes first.
		if (replaced() || (pause && running)) return;
		try {
			const { samples, totals } = await source.file(source_id);
			refusals = 0;
			deleteSetting('track_error');
			const track = buildTrack(samples);
			transaction(() => {
				saveRoute(id, samples);
				// The file will not change: whatever it lacks, there is no point in asking again.
				run('update activity set track = ?, track_tries = ? where id = ?', track && JSON.stringify(track), TRACK_TRIES, id);
				if (totals) fillGaps(id, date, totals);
			});
		} catch (error) {
			console.warn(`[sync] no track for ${id}:`, error instanceof Error ? error.message : error);
			const isAboutThisFile = error instanceof WatchError ? error.status === 404 : !isNetworkError(error);
			if (isAboutThisFile) {
				run('update activity set track_tries = track_tries + 1 where id = ?', id);
				continue;
			}
			// Their trouble, or ours: no outing should lose its tries over it.
			if (!pause) setSetting('track_error', '1');
			const stop = error instanceof WatchError && (error.isKeyRefused || error.status === 429);
			if (!stop && ++refusals < REFUSALS_IN_A_ROW) continue;
			if (pause) pastPausedUntil = Date.now() + PAST_PAUSE_MS;
			return;
		}
	}
}

/** The recording knows more than the list of activities for some brands. What the list gave wins. */
function fillGaps(id: string, date: string, totals: Totals) {
	const activity = getActivity(id)!;
	const missing = Object.entries(totals).filter(([name, value]) => value !== null && activity[name as keyof Totals] === null);
	if (!missing.length) return;
	run(`update activity set ${missing.map(([name]) => `${name} = ?`).join(', ')} where id = ?`, ...missing.map(([, value]) => value), id);
	fillFromActivities(date);
}

/** What fetch throws when the brand cannot be reached, or takes too long. */
const isNetworkError = (error: unknown) =>
	error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError' || error.message === 'fetch failed' || error.message === 'terminated');

/** What is still to come from before Sentes, for whoever has just connected a watch. Null once everything is here. */
export function pastImport() {
	const source = watch();
	if (!source) return null;
	const { reached, over } = pastProgress();
	const paused = Date.now() < pastPausedUntil;
	if (over) {
		const routes = get<{ n: number }>(`select count(*) n from ${WITHOUT_ROUTE}`, source.brand)!.n;
		// A few are always on their way, or refused for now: that is no news.
		return routes > PAST_FILES ? { name: BRANDS[source.brand], paused, since: null, routes } : null;
	}
	const day = getSetting('sync_day');
	const recent = day && addDays(day, -HISTORY_DAYS);
	return { name: BRANDS[source.brand], paused, since: recent && reached && reached < recent ? reached : (recent ?? null), routes: null };
}

export function syncStatus() {
	const brand = watch()?.brand;
	return {
		connected: brand !== undefined,
		brand,
		name: brand && BRANDS[brand],
		syncing: isSyncing(),
		at: Number(getSetting('sync_at') ?? 0) || null,
		error: getSetting('sync_error') as 'key' | 'network' | undefined,
		track_error: getSetting('track_error') !== undefined,
		/** The brand changed the way it answers: some figures are missing. */
		format_error: getSetting('format_error') !== undefined,
		activities: get<{ n: number }>('select count(*) n from activity')!.n
	};
}
