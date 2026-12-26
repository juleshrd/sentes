/**
 * Names of the summits, viewpoints, parks and streets near the runner's paths, from the map shown on screen.
 * OpenFreeMap only sees which squares of the map are asked for, about 1.6 km wide, never a route.
 */
import * as z from 'zod';
import type { Place, PlaceKind } from '../types.js';
import { all, upsert } from './db.js';

const SOURCE = 'https://tiles.openfreemap.org/planet';
const ZOOM = 14, SIDE = 2 ** ZOOM;
/** Squares asked for in one go: a first import of several months takes a few. */
const BATCH = 60;
const RETRY_MS = 3_600_000;
/** A place this close to the edge of the next square is worth asking for, in squares. */
const MARGIN = 0.1;

const column = (lon: number) => ((lon + 180) / 360) * SIDE;
const row = (lat: number) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * SIDE;

/** The squares a route goes through, as `x/y`. */
export function tilesOf(points: Iterable<readonly [number, number, ...unknown[]]>): Set<string> {
	const tiles = new Set<string>();
	for (const [lon, lat] of points) {
		const x = column(lon), y = row(lat);
		for (const i of [x - MARGIN, x + MARGIN]) for (const j of [y - MARGIN, y + MARGIN]) tiles.add(`${Math.floor(i)}/${Math.floor(j)}`);
	}
	return tiles;
}

export const knownPlaces = () => all<{ places: string }>('select places from place_tile order by tile').flatMap((r) => JSON.parse(r.places) as Place[]);

/** Streets and trails with their names, in these squares. */
export const knownWays = (tiles: Set<string>) => all<{ ways: string }>(
	'select ways from way_tile where tile in (select value from json_each(?))', JSON.stringify([...tiles])
).flatMap((r) => JSON.parse(r.ways) as Way[]);

type Lines = (readonly [number, number, ...unknown[]])[][];
/** Fetches the names still missing, in the background. Without a network, the map does without. */
export const findPlaces = (lines: Lines) => fetchTiles('place_tile', 'places', lines, readPlaces);
export const findWays = (lines: Lines) => fetchTiles('way_tile', 'ways', lines, readWays);

const looking = new Set<string>();
let retryAt = 0, version = 0;
/** Changes when new names have arrived. */
export const placesVersion = () => version;
/** The square itself is bad, not the service: the batch goes on without it. */
class BadTile extends Error {}
/** Answers that say so. Any other one, such as "too many requests", is about us or the service. */
const BAD_SQUARE = [400, 404, 410, 422];
/** Bad squares are left alone for a day: otherwise every visit would ask for them again, and sixty of them would fill a batch for good. */
const SKIP_MS = 86_400_000;
const skipped = new Map<string, number>();
async function fetchTiles(table: 'place_tile' | 'way_tile', column: 'places' | 'ways', lines: Lines, read: (tile: Uint8Array, x: number, y: number) => unknown[]) {
	if (looking.has(table) || Date.now() < retryAt) return;
	const known = new Set(all<{ tile: string }>(`select tile from ${table}`).map((r) => r.tile));
	const missing = [...tilesOf(lines.flat())].filter((tile) => !known.has(tile) && !((skipped.get(`${table} ${tile}`) ?? 0) > Date.now())).slice(0, BATCH);
	if (!missing.length) return;
	looking.add(table);
	try {
		const { tiles: [address] } = z.object({ tiles: z.array(z.url({ protocol: /^https$/ })).min(1) }).parse(await (await ask(SOURCE)).json());
		for (const tile of missing) {
			const [x, y] = tile.split('/');
			let names: unknown[];
			try {
				const response = await ask(address.replace('{z}', String(ZOOM)).replace('{x}', x).replace('{y}', y));
				const data = new Uint8Array(await response.arrayBuffer());
				try {
					names = read(data, Number(x), Number(y));
				} catch (error) {
					throw new BadTile(`Unreadable square: ${error instanceof Error ? error.message : error}`);
				}
			} catch (error) {
				if (!(error instanceof BadTile)) throw error;
				skipped.set(`${table} ${tile}`, Date.now() + SKIP_MS);
				console.warn('[places]', error.message);
				continue;
			}
			upsert(table, 'tile', { tile, [column]: JSON.stringify(names) });
		}
	} catch (error) {
		retryAt = Date.now() + RETRY_MS;
		console.warn('[places]', error instanceof Error ? error.message : error);
	} finally {
		looking.delete(table);
		version++;
	}
}

async function ask(url: string) {
	const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
	if (!response.ok) {
		const message = `OpenFreeMap answered ${response.status}`;
		throw BAD_SQUARE.includes(response.status) ? new BadTile(message) : new Error(message);
	}
	return response;
}

type Value = string | number | null;

function kindOf(layer: string, p: Record<string, Value>): PlaceKind | null {
	if (layer === 'mountain_peak') return p.class === 'peak' || p.class === 'volcano' ? 'summit' : p.class === 'saddle' ? 'pass' : null;
	if (p.subclass === 'viewpoint') return 'view';
	if (p.class === 'attraction') return 'spot';
	if (p.class === 'castle') return 'castle';
	return p.subclass === 'park' ? 'park' : null;
}

/** The features of some layers of a vector tile: the only part of the format needed here. */
function* features(tile: Uint8Array, wanted: string[]) {
	for (const [field, layer] of fields(tile)) {
		if (field !== 3 || typeof layer === 'number') continue;
		let name = '', extent = 4096;
		const keys: string[] = [], values: Value[] = [], found: Uint8Array[] = [];
		for (const [f, v] of fields(layer)) {
			if (typeof v === 'number') { if (f === 5) extent = v; }
			else if (f === 1) name = decode(v);
			else if (f === 2) found.push(v);
			else if (f === 3) keys.push(decode(v));
			else if (f === 4) values.push(valueOf(v));
		}
		if (!wanted.includes(name)) continue;
		for (const feature of found) {
			let type = 0, tags: number[] = [], geometry: number[] = [];
			for (const [f, v] of fields(feature)) {
				if (typeof v === 'number') { if (f === 3) type = v; }
				else if (f === 2) tags = varints(v);
				else if (f === 4) geometry = varints(v);
			}
			const p: Record<string, Value> = {};
			for (let i = 0; i + 1 < tags.length; i += 2) p[keys[tags[i]]] = values[tags[i + 1]];
			yield { layer: name, type, geometry, extent, p };
		}
	}
}

const position = (across: number, down: number): [number, number] => [
	Number(((across / SIDE) * 360 - 180).toFixed(5)),
	Number(((Math.atan(Math.sinh(Math.PI * (1 - (2 * down) / SIDE))) * 180) / Math.PI).toFixed(5))
];

export function readPlaces(tile: Uint8Array, x: number, y: number): Place[] {
	const places: Place[] = [];
	for (const { layer, type, geometry, extent, p } of features(tile, ['mountain_peak', 'poi'])) {
		if (type !== 1 || geometry.length < 3) continue;
		const kind = kindOf(layer, p);
		if (!kind || typeof p.name !== 'string' || !p.name.trim()) continue;
		const [lon, lat] = position(x + signed(geometry[1]) / extent, y + signed(geometry[2]) / extent);
		places.push({ name: p.name.trim(), kind, lon, lat, ele: typeof p.ele === 'number' ? Math.round(p.ele) : null });
	}
	return places;
}

export interface Way { name: string; line: [number, number][] }
export function readWays(tile: Uint8Array, x: number, y: number): Way[] {
	const ways: Way[] = [];
	for (const { type, geometry, extent, p } of features(tile, ['transportation_name'])) {
		if (type !== 2 || typeof p.name !== 'string' || !p.name.trim()) continue;
		let across = 0, down = 0;
		// Each number says what to do next, and how many times: 1 starts a line, 2 goes on with it.
		for (let i = 0; i < geometry.length; ) {
			const command = geometry[i] & 7, times = geometry[i++] >> 3;
			if (command !== 1 && command !== 2) break;
			for (let n = 0; n < times; n++, i += 2) {
				across += signed(geometry[i]);
				down += signed(geometry[i + 1]);
				if (command === 1) ways.push({ name: p.name.trim(), line: [] });
				ways.at(-1)!.line.push(position(x + across / extent, y + down / extent));
			}
		}
	}
	return ways.filter((w) => w.line.length > 1);
}

// Protocol Buffers, as vector tiles use them.
const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
const signed = (n: number) => (n % 2 ? -(n + 1) / 2 : n / 2);

function varint(bytes: Uint8Array, at: number): [number, number] {
	let value = 0, unit = 1;
	for (;;) {
		if (at >= bytes.length) throw new Error('Cut-off tile');
		const byte = bytes[at++];
		value += (byte & 127) * unit;
		if (byte < 128) return [value, at];
		unit *= 128;
	}
}

function varints(bytes: Uint8Array): number[] {
	const list: number[] = [];
	for (let at = 0, value; at < bytes.length; ) {
		[value, at] = varint(bytes, at);
		list.push(value);
	}
	return list;
}

function* fields(bytes: Uint8Array): Generator<[number, number | Uint8Array]> {
	for (let at = 0, key, length; at < bytes.length; ) {
		[key, at] = varint(bytes, at);
		const field = Math.floor(key / 8), wire = key % 8;
		if (wire === 0) {
			[length, at] = varint(bytes, at);
			yield [field, length];
			continue;
		}
		if (wire === 2) [length, at] = varint(bytes, at);
		else length = wire === 1 ? 8 : wire === 5 ? 4 : NaN;
		if (!(at + length <= bytes.length)) throw new Error('Cut-off tile');
		yield [field, bytes.subarray(at, (at += length))];
	}
}

function valueOf(bytes: Uint8Array): Value {
	for (const [field, v] of fields(bytes)) {
		if (typeof v === 'number') return field === 6 ? signed(v) : v;
		if (field === 1) return decode(v);
		const view = new DataView(v.buffer, v.byteOffset, v.byteLength);
		if (field === 2) return view.getFloat32(0, true);
		if (field === 3) return view.getFloat64(0, true);
	}
	return null;
}
