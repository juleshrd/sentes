/**
 * The map that uncovers itself: which paths each outing was the first to follow.
 * Everything is worked out from the routes, so an older outing that arrives late falls into place.
 */
import { busiest } from '../map/fog.js';
import { usual } from '../map/habits.js';
import { mercatorY, pointAt, simplify, slice, projection } from '../route.js';
import type { Discovery, ExploredMap, LinePoint, Place } from '../types.js';
import { all, get } from './db.js';
import { habits } from './habits.js';
import { viewSessions } from './overview.js';
import { findPlaces, knownPlaces, placesVersion } from './places.js';

/** Metres. Two recordings of the same path drift apart by less than this. */
const SAME_PATH_M = 35;
/** Shorter stretches are drift, or the other pavement. */
const SHORTEST_M = 100;
const STEP_M = 10;
/** An outing meets itself again only after this many metres. */
const LOOP_M = 200;
const PLACE_M = 150;
/** Side of a cell of the index, in metres at the equator. */
const CELL = 60;
export const DEGREE_M = 111_195;

export interface Kept { x: number; y: number; stretch: number; outing: number; at: number; passes: number; last: number }
interface Piece { outing: number; line: [number, number][]; /** The same path every ten metres, with how many outings took it. */ trail: { start: number; count: number } }
export interface Explored { discoveries: Discovery[]; pieces: Piece[]; total_m: number; store: PointStore }

/**
 * Points in growing typed arrays, about 32 bytes each instead of 150 to 180 as objects.
 * `stretch` is worked out from `y`: on Mercator, cos(latitude) = sech(y), so stretch = cosh(y).
 */
export class PointStore {
	private capacity = 0;
	length = 0;
	x!: Float64Array;
	y!: Float64Array;
	outing!: Uint32Array;
	at!: Uint32Array;
	passes!: Uint32Array;
	last!: Uint32Array;

	constructor(initial = 1024) {
		this.capacity = initial;
		this.x = new Float64Array(initial);
		this.y = new Float64Array(initial);
		this.outing = new Uint32Array(initial);
		this.at = new Uint32Array(initial);
		this.passes = new Uint32Array(initial);
		this.last = new Uint32Array(initial);
	}

	private grow() {
		this.capacity = this.capacity ? this.capacity * 2 : 1024;
		const bigger = <T extends Float64Array | Uint32Array>(old: T, Ctor: new (length: number) => T): T => {
			const next = new Ctor(this.capacity);
			next.set(old);
			return next;
		};
		this.x = bigger(this.x, Float64Array);
		this.y = bigger(this.y, Float64Array);
		this.outing = bigger(this.outing, Uint32Array);
		this.at = bigger(this.at, Uint32Array);
		this.passes = bigger(this.passes, Uint32Array);
		this.last = bigger(this.last, Uint32Array);
	}

	add(x: number, y: number, outing: number, at: number): number {
		if (this.length >= this.capacity) this.grow();
		const i = this.length++;
		this.x[i] = x;
		this.y[i] = y;
		this.outing[i] = outing;
		this.at[i] = at;
		this.passes[i] = 1;
		this.last[i] = outing;
		return i;
	}

	stretch(i: number): number {
		return Math.cosh((this.y[i] / DEGREE_M) * (Math.PI / 180));
	}
}

/** Points by cell, to find the ones around a place without going through all of them. */
export class Index<T extends { x: number; y: number } = Kept> {
	private cells = new Map<number, T[]>();
	/** One number for both sides: far quicker than text, and it runs thousands of times per outing. */
	private key = (i: number, j: number) => i * 2 ** 21 + j;
	add(point: T) {
		const key = this.key(Math.floor(point.x / CELL), Math.floor(point.y / CELL));
		const cell = this.cells.get(key);
		if (cell) cell.push(point);
		else this.cells.set(key, [point]);
	}
	around(x: number, y: number, radius: number): T[] {
		const found: T[] = [], most = radius * radius;
		const top = Math.floor((x + radius) / CELL), right = Math.floor((y + radius) / CELL);
		for (let i = Math.floor((x - radius) / CELL); i <= top; i++) for (let j = Math.floor((y - radius) / CELL); j <= right; j++) {
			const cell = this.cells.get(this.key(i, j));
			if (cell) for (const p of cell) if ((p.x - x) ** 2 + (p.y - y) ** 2 < most) found.push(p);
		}
		return found;
	}
}

/** The same cell index, but holding numbers (positions in the store) instead of objects. */
class StoreIndex {
	private cells = new Map<number, number[]>();
	private key = (i: number, j: number) => i * 2 ** 21 + j;

	constructor(private store: PointStore) {}

	add(index: number) {
		const key = this.key(Math.floor(this.store.x[index] / CELL), Math.floor(this.store.y[index] / CELL));
		const cell = this.cells.get(key);
		if (cell) cell.push(index);
		else this.cells.set(key, [index]);
	}

	around(x: number, y: number, radius: number): number[] {
		const found: number[] = [], most = radius * radius;
		const top = Math.floor((x + radius) / CELL), right = Math.floor((y + radius) / CELL);
		for (let i = Math.floor((x - radius) / CELL); i <= top; i++) for (let j = Math.floor((y - radius) / CELL); j <= right; j++) {
			const cell = this.cells.get(this.key(i, j));
			if (cell) for (const index of cell) {
				const dx = this.store.x[index] - x, dy = this.store.y[index] - y;
				if (dx * dx + dy * dy < most) found.push(index);
			}
		}
		return found;
	}
}

/** Mercator keeps shapes: a metre on the ground is `stretch` units, the same way in every direction. */
const flat = ([lon, lat]: readonly [number, number]) => ({ x: lon * DEGREE_M, y: mercatorY(lat) * DEGREE_M, stretch: 1 / Math.cos((lat * Math.PI) / 180) });

interface Route { id: string; date: string; line: LinePoint[] }

/** The map as it grows, outing after outing. The next one costs a few milliseconds, whatever came before. */
class Builder {
	readonly ids: string[] = [];
	readonly store = new PointStore();
	private index = new StoreIndex(this.store);
	private pieces: Piece[] = [];
	private found: Discovery[] = [];

	add({ id, date, line }: Route) {
		const outing = this.found.length, { index, pieces, store } = this;
		this.ids.push(id);
		const end = line.at(-1)?.[2] ?? 0;
		const fresh: [number, number][] = [];
		let from: number | null = null, trailStart = -1, trailCount = 0;
		const close = (to: number) => {
			if (from === null) return;
			if (to - from >= SHORTEST_M) fresh.push([from, to]);
			// Drawn a little longer, to meet the path it leaves.
			if (to - from >= SAME_PATH_M) pieces.push({ outing, line: simplify(slice(line, Math.max(0, from - STEP_M), Math.min(end, to + STEP_M)), 4), trail: { start: trailStart, count: trailCount } });
			from = null;
			trailStart = -1;
			trailCount = 0;
		};
		for (let at = 0; line.length > 1 && at <= end; at += STEP_M) {
			const { x, y, stretch } = flat(pointAt(line, at));
			let known = false;
			for (const i of index.around(x, y, SAME_PATH_M * stretch)) {
				known ||= store.outing[i] !== outing || at - store.at[i] > LOOP_M;
				// Once per outing: laps of a stadium are one visit.
				if (store.last[i] !== outing) { store.last[i] = outing; store.passes[i]++; }
			}
			if (known) { close(at); continue; }
			from ??= at;
			// Only new ground: otherwise a path would widen with each outing, up to the next street.
			const i = store.add(x, y, outing, at);
			index.add(i);
			if (trailStart < 0) trailStart = i;
			trailCount++;
		}
		close(end);
		this.found.push({ id, date, fresh, fresh_m: fresh.reduce((sum, [a, b]) => sum + b - a, 0), places: [] });
	}

	/** The map so far, with each place given to the first outing that passed by. */
	result(places: Place[]): Explored {
		const discoveries = this.found.map((d) => ({ ...d, places: [] as Place[] }));
		const found = new Map<string, Place[]>();
		for (const place of places) {
			const { x, y, stretch } = flat([place.lon, place.lat]);
			// A square's edge, or a viewpoint on its summit, gives the same name twice.
			const twins = found.get(place.name) ?? [];
			if (twins.some((p) => Math.hypot(p.lon - place.lon, p.lat - place.lat) * DEGREE_M < 1500)) continue;
			let first = Infinity;
			for (const i of this.index.around(x, y, PLACE_M * stretch)) first = Math.min(first, this.store.outing[i]);
			if (first === Infinity) continue;
			found.set(place.name, [...twins, place]);
			discoveries[first].places.push(place);
		}
		const rank = (p: Place) => ['summit', 'view', 'pass', 'castle', 'spot', 'park'].indexOf(p.kind);
		for (const d of discoveries) d.places.sort((a, b) => rank(a) - rank(b) || (b.ele ?? 0) - (a.ele ?? 0));
		return { discoveries, pieces: [...this.pieces], total_m: discoveries.reduce((sum, d) => sum + d.fresh_m, 0), store: this.store };
	}
}

export function exploreRoutes(routes: Route[], places: Place[]): Explored {
	const builder = new Builder();
	for (const route of routes) builder.add(route);
	return builder.result(places);
}

/** More outings than this at once are worked out in the background. */
const AT_ONCE = 3;
/** How long the server works on the map before it lets requests through. */
const TURN_MS = 12;
/** An import brings outings one by one: wait until they stop coming. */
const QUIET_MS = 5000;
const EMPTY: Explored = { discoveries: [], pieces: [], total_m: 0, store: new PointStore(0) };

let builder = new Builder(), result = EMPTY, named = placesVersion();
/** Going through all paths for missing names takes a moment: only after a change, or later in case the network was down. */
const ASK_AGAIN_MS = 3_600_000;
let asked = { of: EMPTY, at: 0 };
let changedAt = 0, stale = false;
let working: Promise<void> | undefined, hurry = false;

/** Call it after a route was saved: the same outing read again may follow another path. */
export function routeSaved(id: string) {
	changedAt = Date.now();
	if (builder.ids.includes(id)) stale = true;
}
export function forgetExplored() {
	builder = new Builder();
	result = EMPTY;
	stale = false;
	changedAt = 0;
}

/** On foot only: a bike would uncover the map too fast. */
const outings = () => all<{ id: string }>(
	`select id from activity join route on activity_id = id
	 where (is_run(sport) and not is_indoor(sport)) or sport in ('hiking', 'walking', 'mountaineering') order by start, id`
).map((r) => r.id);
function read(id: string): Route {
	const row = get<{ date: string; line: string }>('select date, line from activity join route on activity_id = id where id = ?', id);
	return { id, date: row?.date ?? '', line: row ? JSON.parse(row.line) : [] };
}

/**
 * The map as far as it is known, at once: no page waits for the paths of several years.
 * A new outing is added on the spot; an older one that arrives late changes what came after, in the background.
 */
export function explored(): Explored {
	const ids = outings();
	const follows = !stale && builder.ids.every((id, i) => ids[i] === id);
	if (follows && ids.length === builder.ids.length) {
		if (named !== placesVersion() && !working) publish(builder);
	} else if (follows && ids.length - builder.ids.length <= AT_ONCE && !working) {
		for (const id of ids.slice(builder.ids.length)) builder.add(read(id));
		publish(builder);
	} else working ??= rebuild().catch((error) => console.error('[map]', error)).finally(() => { working = undefined; });
	return result;
}

/** The map with every outing in it, for the pages that show it all. */
export async function exploredFully(): Promise<Explored> {
	explored();
	hurry = Boolean(working);
	await working;
	return result;
}

function publish(next: Builder) {
	builder = next;
	named = placesVersion();
	result = next.result(knownPlaces());
}

const pause = (ms: number) => new Promise((done) => (ms ? setTimeout(done, ms) : setImmediate(done)));
async function rebuild() {
	while (!hurry && Date.now() - changedAt < QUIET_MS) await pause(250);
	hurry = false;
	stale = false;
	const next = new Builder();
	let turn = performance.now();
	for (const id of outings()) {
		next.add(read(id));
		if (performance.now() - turn < TURN_MS) continue;
		await pause(0);
		turn = performance.now();
	}
	publish(next);
}

/** Asks for the names around new paths. Nothing waits for them: the next visit shows them. */
export function nameNewPaths() {
	if (asked.of === result && Date.now() - asked.at < ASK_AGAIN_MS) return;
	asked = { of: result, at: Date.now() };
	void findPlaces(result.pieces.map((p) => p.line));
}

const THUMB = { width: 104, height: 84, padding: 9 };

/** What today's outing uncovered, small enough for Today: null when it only followed known paths. */
export function discoveryOf(activityIds: string[]) {
	const { discoveries } = explored();
	const found = discoveries.filter((d) => activityIds.includes(d.id) && d.fresh_m > 0).sort((a, b) => b.fresh_m - a.fresh_m)[0];
	if (!found) return null;
	const { line } = read(found.id);
	if (line.length < 2) return null;
	const small = simplify(line, Math.max(3, line.at(-1)![2] / 500));
	const project = projection(small, THUMB.width, THUMB.height, THUMB.padding);
	const path = (points: readonly (readonly [number, number, ...unknown[]])[]) => `M${points.map((p) => project(p).join(' ')).join('L')}`;
	return {
		id: found.id, fresh_m: found.fresh_m, place: found.places[0]?.name ?? null, others: Math.max(0, found.places.length - 1),
		path: path(small), fresh: found.fresh.map(([a, b]) => path(slice(small, a, b))).join('')
	};
}

/** The way into the whole map, with a drawing of where the runner goes most. */
export function mapSummary() {
	const { pieces, total_m } = explored();
	if (!pieces.length) return null;
	// Holidays far away would shrink everything to dots: the drawing keeps to the busiest area.
	const area = (p: Piece) => `${Math.round(p.line[0][0] * 4)},${Math.round(p.line[0][1] * 4)}`;
	const busiest = [...Map.groupBy(pieces, area).values()].sort((a, b) => b.length - a.length)[0];
	const points = busiest.flatMap((p) => p.line).map(([lon, lat]): LinePoint => [lon, lat, 0]);
	const project = projection(points, 88, 60, 6);
	const path = busiest.map((p) => `M${simplify(p.line, 60).map((q) => project([...q, 0]).join(' ')).join('L')}`).join('');
	return { total_m, path };
}

/** The whole map, or as it stood when an outing ended, with what that one added. `lite`: only what the habits screen shows. */
export async function mapUpTo(activityId: string | null, options: { habits?: boolean; lite?: boolean } = {}): Promise<ExploredMap | null> {
	const { habits: withHabits = false, lite = false } = options;
	const map = await exploredFully();
	const { discoveries, pieces } = map;
	nameNewPaths();
	const last = activityId === null ? discoveries.length : discoveries.findIndex((d) => d.id === activityId);
	if (last < 0) return null;
	const now = activityId === null ? null : discoveries[last];
	const until = now ? discoveries.slice(0, last + 1) : discoveries;
	const session = now && viewSessions(now.date, now.date).sessions.find((s) => s.activities.some((a) => a.id === now.id));
	const row = now && get<{ name: string; line: string }>('select name, line from activity join route on activity_id = id where id = ?', now.id)!;
	const showHabits = withHabits && !now;
	const trodden = showHabits ? habits(map) : null;
	const known = pieces.filter((p) => p.outing < last).map((p) => p.line);
	return {
		// The habits screen does not draw these: it only needs an area to show while no path is a habit yet.
		known: !lite || !trodden ? known : usual(trodden).length ? [] : busiest(known),
		/** Starts and finishes, rounded to a few metres: what to hide in a shared picture. */
		ends: endsOf(until.map((d) => d.id)),
		total_m: until.reduce((sum, d) => sum + d.fresh_m, 0),
		places: until.flatMap((d) => d.places.map((p) => ({ ...p, outing: d.id }))).reverse(),
		months: [...Map.groupBy(until, (d) => d.date.slice(0, 7))].map(([month, list]) => ({ month, fresh_m: list.reduce((sum, d) => sum + d.fresh_m, 0) })).reverse(),
		outing: now && row ? { ...now, title: session?.title ?? row.name, line: JSON.parse(row.line) as LinePoint[] } : null,
		habits: trodden
	};
}

/** A map of these outings alone, as if nothing had been run before them. */
export async function exploreOnly(ids: string[]): Promise<Explored> {
	const only = new Builder();
	let turn = performance.now();
	for (const id of ids) {
		only.add(read(id));
		if (performance.now() - turn < TURN_MS) continue;
		await pause(0);
		turn = performance.now();
	}
	return only.result([]);
}

export function endsOf(ids: string[]): [number, number][] {
	const ends = all<{ a: string; b: string }>(
		`select json_extract(line, '$[0]') as a, json_extract(line, '$[#-1]') as b from route where activity_id in (select value from json_each(?))`, JSON.stringify(ids)
	).flatMap(({ a, b }) => [a, b].map((p) => (JSON.parse(p) as LinePoint).slice(0, 2).map((v) => Number(v.toFixed(4))) as [number, number]));
	return [...new Map(ends.map((p) => [p.join(), p])).values()];
}
