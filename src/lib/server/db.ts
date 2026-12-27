import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync, type SQLInputValue, type StatementSync } from 'node:sqlite';
import { isIndoor, isRun } from '../sports.js';

/** Each entry runs once, in order. Never edit one that has shipped: add another. */
export const MIGRATIONS = [
	`
	create table setting (key text primary key, value text not null) strict;
	create table day (
		date text primary key, steps int, step_goal int, rhr int, stress int,
		battery_max int, battery_min int, hrv int, hrv_low int, hrv_high int,
		sleep_s int, sleep_score int, deep_s int, rem_s int, light_s int, awake_s int,
		sleep_stress real, bed text, wake text, vo2max real,
		nap_min int, brief text, brief_by text
	) strict;
	create table activity (
		id text primary key, source text not null, source_id text not null,
		date text not null, start text not null, name text not null, sport text not null, place text,
		distance_m real, duration_s real not null, moving_s real, gain_m real, loss_m real,
		hr real, hr_max real, speed real, gap_speed real, cadence real, power real, kcal real,
		te real, te_anaerobic real, z1 real, z2 real, z3 real, z4 real, z5 real,
		track text, track_tries int not null default 0
	) strict;
	create index activity_date on activity (date);
	create table session (
		id integer primary key, date text not null, position int not null default 0,
		type text not null, title text not null, detail text, blocks text not null default '[]',
		planned_min int, original text, reason text,
		done int not null default 0, auto int not null default 1,
		actual_min int, km real, gain_m int,
		rating real, feeling text, context text, coach text, logged_by text
	) strict;
	create index session_date on session (date, position);
	create table product (
		id integer primary key, name text not null unique, brand text, kind text not null, serving text,
		carbs_g real, ratio text, sodium_mg real, caffeine_mg real, stock real, note text
	) strict;
	create table fuel (
		session_id integer primary key references session (id) on delete cascade,
		planned_gh real, plan text,
		carbs_g real, minutes int, items text not null default '[]',
		fluid_ml int, electrolytes text, every_min int, meal_before text,
		gut real, symptoms text, note text
	) strict;
	create table issue (
		id integer primary key, kind text not null, label text not null,
		start text not null, end text
	) strict;
	create table issue_log (
		issue_id int not null references issue (id) on delete cascade,
		date text not null, severity real, note text, primary key (issue_id, date)
	) strict;
	create table week (start text primary key, phase text, goal text) strict;
	create table race (
		id integer primary key, name text not null, date text not null, place text,
		distance_km real, gain_m int, time_limit_min int, target_min int, goal text,
		main int not null default 0, status text, result text, note text, url text
	) strict;
	create table guide (title text primary key, body text not null) strict;
	create table proposal (
		id integer primary key, created_at int not null, summary text not null,
		changes text not null, author text, status text not null default 'pending', decided_at int
	) strict;
	create table login (token text primary key, expires_at int not null) strict;
	create table oauth_client (
		id text primary key, name text not null, redirect_uris text not null, created_at int not null
	) strict;
	create table oauth_code (
		code text primary key, client_id text not null references oauth_client (id) on delete cascade,
		redirect_uri text not null, challenge text not null, expires_at int not null
	) strict;
	create table oauth_token (
		token text primary key, kind text not null, grant_id text not null,
		client_id text not null references oauth_client (id) on delete cascade,
		expires_at int not null, used_at int
	) strict;
	`,
	`
	create table circuit (
		name text primary key, rounds int not null, rest_s int not null, exercises text not null, note text
	) strict;
	create table fact (
		id integer primary key, kind text not null, text text not null, since text, created_at text not null
	) strict;
	alter table proposal add column adapted_to text;
	`,
	`
	create table reward (key text primary key, kinds text not null, seen_at int not null) strict;
	`,
	`
	create table route (
		activity_id text primary key references activity (id) on delete cascade,
		started_at int not null, line text not null, points blob not null
	) strict;
	update activity set track_tries = 0;
	`,
	`
	create table forecast (place text primary key, fetched_at int not null, hours text not null) strict;
	create table outing (
		session_id integer primary key references session (id) on delete cascade,
		start text, place text, indoor int,
		items text not null default '[]', why text, conditions text, author text,
		worn text, felt text, felt_note text
	) strict;
	`,
	// Clothes were tried and dropped: only the weather, place and time stay.
	`
	alter table outing drop column items;
	alter table outing drop column why;
	alter table outing drop column conditions;
	alter table outing drop column author;
	alter table outing drop column worn;
	alter table outing drop column felt;
	alter table outing drop column felt_note;
	update fact set kind = 'preference' where kind = 'clothing';
	`,
	`
	alter table day add column steps_manual int;
	alter table day add column worn_part int;
	create table wake_step (start text primary key, wake text, weekend text) strict;
	`,
	// Every file had been refused for a wrong header: ask for them again.
	`
	update activity set track_tries = 0 where id not in (select activity_id from route);
	`,
	`
	alter table day add column distance_m int;
	alter table day add column run_m int;
	`,
	// Devices that get notifications, and activities they have not been told about yet.
	`
	create table device (endpoint text primary key, p256dh text not null, auth text not null, origin text not null) strict;
	create table notice (
		activity_id text primary key references activity (id) on delete cascade, found_at int not null
	) strict;
	`,
	// The weather was tried and dropped, with the town and hours that only served it.
	`
	drop table forecast;
	drop table outing;
	delete from setting where key in ('home_place', 'usual_start');
	`,
	// Index for the queries the Today screen and the plan run on every page load.
	`
	create index if not exists activity_source_date on activity (source, date desc);
	create index if not exists activity_sport on activity (sport) where distance_m > 0;
	create index if not exists session_done_date on session (done, date desc);
	create index if not exists issue_open on issue (end) where end is null;
	create index if not exists route_activity on route (activity_id);
	pragma optimize;
	`,
	// Who the runner trained with, as a JSON list of names.
	`
	alter table session add column companions text not null default '[]';
	`,
	// Time and climb of each day's runs, for the totals of a year: go through the past again to fill them in.
	`
	alter table day add column run_s int;
	alter table day add column climb_m int;
	delete from setting where key in ('past_day', 'past_tries');
	`,
	// Names of the places in each square of the map the runner went through.
	`
	create table place_tile (tile text primary key, places text not null) strict;
	`,
	// What older activities say about training. They stay out of the log and of the rewards.
	`
	create table past_activity (
		id text primary key, date text not null, sport text not null, name text not null,
		distance_m real, duration_s real not null, gain_m real,
		hr real, hr_max real, speed real, gap_speed real, te_anaerobic real
	) strict;
	create index past_activity_date on past_activity (date);
	delete from setting where key in ('past_day', 'past_tries');
	`,
	// Named streets and trails, in the squares around the runner's favourite paths only.
	`
	create table way_tile (tile text primary key, ways text not null) strict;
	`,
	// Older activities now join the others: go through the past again, to its very beginning.
	`
	drop table past_activity;
	delete from setting where key in ('past_day', 'past_tries', 'past_empty');
	`,
	// What the assistant makes of each week, and what it would adjust.
	`
	create table week_review (
		start text primary key, text text not null, adjust text, author text, written_at int not null
	) strict;
	`,
	// Getting ready for a race: its course, and the sheet to follow on the day.
	`
	create table race_route (race_id integer primary key references race (id) on delete cascade, data text not null) strict;
	create table race_sheet (
		race_id integer primary key references race (id) on delete cascade,
		start text, fade_pct real, planned_gh real,
		points text not null default '[]', gear text not null default '[]', advice text not null default '[]', author text
	) strict;
	`,
	// The time a race took, for the estimates of the next ones, and the usual stop at an aid station.
	`
	alter table race add column result_min int;
	alter table race_sheet add column aid_stop_min real;
	`,
	// Laps and best times of each recording, and race times to the second: a 10 km is not told in minutes.
	`
	alter table activity add column laps text;
	alter table activity add column best text;
	alter table race add column target_time real;
	update race set target_time = target_min;
	alter table race drop column target_min;
	alter table race rename column target_time to target_min;
	alter table race add column result_time real;
	update race set result_time = result_min;
	alter table race drop column result_min;
	alter table race rename column result_time to result_min;
	`,
	// How hard a session felt, and what the runner said about it, as closed-list codes.
	`
	alter table session add column effort text;
	alter table session add column tags text not null default '[]';
	`,
	// Where a pain is, so that a later follow-up can be linked to earlier ones.
	`
	alter table issue add column body_part text;
	alter table issue add column side text;
	`,
	// Weekdays when this runner cannot train, on availability facts only.
	`
	alter table fact add column avoid_days text not null default '[]';
	`
];

let instance: DatabaseSync | undefined;
let statements = new Map<string, StatementSync>();

const COPIES_KEPT = 5;

/**
 * Opens the database and brings it up to date. A copy is made first, and a failed update leaves
 * everything as it was, so the previous version of the app can start again on it.
 */
export function open(path: string, migrations: readonly string[] = MIGRATIONS): DatabaseSync {
	if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
	const db = new DatabaseSync(path);
	try {
		db.function('is_run', { deterministic: true }, (sport) => Number(isRun(String(sport))));
		db.function('is_indoor', { deterministic: true }, (sport) => Number(isIndoor(String(sport))));
		db.exec(`pragma journal_mode = wal;
			pragma synchronous = normal;
			pragma foreign_keys = on;
			pragma busy_timeout = 5000;
			pragma cache_size = -16000;
			pragma temp_store = memory;
			pragma mmap_size = 268435456;
			pragma journal_size_limit = 67108864;`);
		const { user_version } = db.prepare('pragma user_version').get() as { user_version: number };
		if (user_version > migrations.length) {
			throw new Error(`This database was updated by a newer version of Sentes (schema ${user_version}, this one knows ${migrations.length}). Install that version again, or put back the copy made before the update: see docs/updates.md.`);
		}
		if (user_version < migrations.length) migrate(db, path, user_version, migrations);
		return db;
	} catch (error) {
		db.close();
		throw error;
	}
}

function migrate(db: DatabaseSync, path: string, from: number, migrations: readonly string[]) {
	const folder = join(dirname(path), 'backups');
	let copy: string | undefined;
	if (path !== ':memory:' && from > 0) {
		mkdirSync(folder, { recursive: true });
		copy = join(folder, `sentes-${new Date().toISOString().replace(/\D/g, '')}-schema${from}.db`);
		db.prepare('vacuum into ?').run(copy);
	}
	try {
		// All or nothing: stopping halfway would lock out the previous version of the app.
		db.exec(`begin immediate; ${migrations.slice(from).join(';')}; pragma user_version = ${migrations.length}; commit`);
	} catch (error) {
		if (db.isTransaction) db.exec('rollback');
		// Nothing changed, and a server that keeps restarting would pile up copies.
		if (copy) rmSync(copy, { force: true });
		throw error;
	}
	if (copy) {
		console.log(`[db] Updated from schema ${from} to ${migrations.length}. Copy of the previous database: ${copy}`);
		const copies = readdirSync(folder).filter((f) => /^sentes-\d+-schema\d+\.db$/.test(f)).sort();
		for (const old of copies.slice(0, -COPIES_KEPT)) rmSync(join(folder, old), { force: true });
	}
}

function prepare(sql: string): StatementSync {
	instance ??= open(process.env.DATABASE_PATH ?? 'data/sentes.db');
	let statement = statements.get(sql);
	if (!statement) statements.set(sql, (statement = instance.prepare(sql)));
	return statement;
}

type Params = SQLInputValue[];
export const all = <T>(sql: string, ...params: Params) => prepare(sql).all(...params) as T[];
export const get = <T>(sql: string, ...params: Params) => prepare(sql).get(...params) as T | undefined;

let version = 0;

/** A cache may reuse committed reads until either this connection or another writer changes the database. */
export function dataVersion(): string | undefined {
	if (instance?.isTransaction) return undefined;
	const external = get<{ data_version: number }>('pragma data_version')!.data_version;
	return `${version}:${external}`;
}
export const run = (sql: string, ...params: Params) => {
	version++;
	return prepare(sql).run(...params);
};

/** Runs `fn` in a transaction, or in the one already open. `fn` must be synchronous. */
export function transaction<T>(fn: () => T): T {
	if (instance?.isTransaction) return fn();
	run('begin immediate');
	try {
		const result = fn();
		run('commit');
		return result;
	} catch (error) {
		run('rollback');
		throw error;
	}
}

/** Inserts a row, or updates the given columns of the one with the same key. Column names come from code only. */
export function upsert(table: string, key: string, row: Record<string, SQLInputValue>) {
	const columns = Object.keys(row);
	const updates = columns.filter((c) => c !== key).map((c) => `${c} = excluded.${c}`);
	return run(
		`insert into ${table} (${columns.join(', ')}) values (${columns.map(() => '?').join(', ')})
		 on conflict (${key}) do ${updates.length ? `update set ${updates.join(', ')}` : 'nothing'}`,
		...Object.values(row)
	);
}

export const getSetting = (key: string) =>
	get<{ value: string }>('select value from setting where key = ?', key)?.value;
export const setSetting = (key: string, value: string) => upsert('setting', 'key', { key, value });
export const deleteSetting = (key: string) => run('delete from setting where key = ?', key);

/** Tests only: starts again from an empty in-memory database. */
export function resetForTests() {
	version++;
	instance?.close();
	statements = new Map();
	instance = open(':memory:');
}
