/**
 * Names of the summits, viewpoints and parks near the runner's paths, from the map shown on screen.
 * OpenFreeMap only sees which squares of the map are asked for, about 1.6 km wide, never a route.
 */
import * as z from 'zod';
import type { LinePoint, Place, PlaceKind } from '../types.js';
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

let looking = false, retryAt = 0;
/** Fetches the names still missing, in the background. Without a network, the map does without. */
export async function findPlaces(lines: LinePoint[][] | [number, number][][]) {
	if (looking || Date.now() < retryAt) return;
	const known = new Set(all<{ tile: string }>('select tile from place_tile').map((r) => r.tile));
	const missing = [...tilesOf((lines as [number, number][][]).flat())].filter((tile) => !known.has(tile)).slice(0, BATCH);
	if (!missing.length) return;
	looking = true;
	try {
		const { tiles: [address] } = z.object({ tiles: z.array(z.url({ protocol: /^https$/ })).min(1) }).parse(await (await ask(SOURCE)).json());
		for (const tile of missing) {
			const [x, y] = tile.split('/');
			const response = await ask(address.replace('{z}', String(ZOOM)).replace('{x}', x).replace('{y}', y));
			const places = readPlaces(new Uint8Array(await response.arrayBuffer()), Number(x), Number(y));
			upsert('place_tile', 'tile', { tile, places: JSON.stringify(places) });
		}
	} catch (error) {
		retryAt = Date.now() + RETRY_MS;
		console.warn('[places]', error instanceof Error ? error.message : error);
	} finally {
		looking = false;
	}
}

async function ask(url: string) {
	const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
	if (!response.ok) throw new Error(`OpenFreeMap answered ${response.status}`);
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

/** Reads the named points of a vector tile: the only part of the format needed here. */
export function readPlaces(tile: Uint8Array, x: number, y: number): Place[] {
	const places: Place[] = [];
	for (const [field, layer] of fields(tile)) {
		if (field !== 3 || typeof layer === 'number') continue;
		let name = '', extent = 4096;
		const keys: string[] = [], values: Value[] = [], features: Uint8Array[] = [];
		for (const [f, v] of fields(layer)) {
			if (typeof v === 'number') { if (f === 5) extent = v; }
			else if (f === 1) name = decode(v);
			else if (f === 2) features.push(v);
			else if (f === 3) keys.push(decode(v));
			else if (f === 4) values.push(valueOf(v));
		}
		if (name !== 'mountain_peak' && name !== 'poi') continue;
		for (const feature of features) {
			let type = 0, tags: number[] = [], geometry: number[] = [];
			for (const [f, v] of fields(feature)) {
				if (typeof v === 'number') { if (f === 3) type = v; }
				else if (f === 2) tags = varints(v);
				else if (f === 4) geometry = varints(v);
			}
			if (type !== 1 || geometry.length < 3) continue;
			const p: Record<string, Value> = {};
			for (let i = 0; i + 1 < tags.length; i += 2) p[keys[tags[i]]] = values[tags[i + 1]];
			const kind = kindOf(name, p);
			if (!kind || typeof p.name !== 'string' || !p.name.trim()) continue;
			const across = x + signed(geometry[1]) / extent, down = y + signed(geometry[2]) / extent;
			places.push({
				name: p.name.trim(), kind, lon: Number(((across / SIDE) * 360 - 180).toFixed(5)),
				lat: Number(((Math.atan(Math.sinh(Math.PI * (1 - (2 * down) / SIDE))) * 180) / Math.PI).toFixed(5)),
				ele: typeof p.ele === 'number' ? Math.round(p.ele) : null
			});
		}
	}
	return places;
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
