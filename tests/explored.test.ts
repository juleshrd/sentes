import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { resetForTests } from '#lib/server/db.js';
import { discoveryOf, explored, exploredFully, exploreRoutes, forgetExplored, mapSummary, mapUpTo } from '#lib/server/explored.js';
import { stepsFor, usual } from '#lib/map/habits.js';
import { readHabits } from '#lib/server/habits.js';
import { readPlaces, readWays, tilesOf } from '#lib/server/places.js';
import { saveRoute } from '#lib/server/routes.js';
import type { LinePoint, Place } from '#lib/types.js';
import { activity } from './helpers.js';

const M = 111_195, LAT = 48;
const EAST = M * Math.cos((LAT * Math.PI) / 180);
/** A route through points given in metres from a corner. */
function route(...points: [number, number][]): LinePoint[] {
	let d = 0;
	return points.map(([x, y], i) => [7 + x / EAST, LAT + y / M, (d += i ? Math.hypot(x - points[i - 1][0], y - points[i - 1][1]) : 0)]);
}
const outing = (id: string, line: LinePoint[]) => ({ id, date: '2026-12-01', line });
const fresh = (...lines: LinePoint[][]) => exploreRoutes(lines.map((l, i) => outing(String(i), l)), []).discoveries.map((d) => Math.round(d.fresh_m / 100) / 10);

it('counts a path once, even when the watch drifts', () => {
	expect(fresh(route([0, 0], [3000, 0]), route([0, 20], [3000, 20]), route([3000, -15], [0, -15]))).toEqual([3, 0, 0]);
});
it('counts an out-and-back once', () => {
	expect(fresh(route([0, 0], [2000, 0], [0, 0]))).toEqual([2.1]);
});
it('counts only the part that leaves known paths', () => {
	const [, second] = exploreRoutes([outing('a', route([0, 0], [3000, 0])), outing('b', route([0, 0], [1000, 0], [1000, 1500]))], []).discoveries;
	expect(second.fresh).toHaveLength(1);
	expect(second.fresh[0][0]).toBeGreaterThan(1000);
	expect(second.fresh_m).toBeGreaterThan(1400);
});
it('ignores a short step aside', () => {
	expect(fresh(route([0, 0], [3000, 0]), route([0, 0], [1000, 0], [1000, 60], [1030, 60], [1030, 0], [3000, 0]))[1]).toBe(0);
});
it('works as well far north', () => {
	const north = (x: number, y: number, d: number): LinePoint => [7 + x / (M * Math.cos((69 * Math.PI) / 180)), 69 + y / M, d];
	expect(fresh([north(0, 0, 0), north(2000, 0, 2000)], [north(0, 25, 0), north(2000, 25, 2000)], [north(0, 60, 0), north(2000, 60, 2000)])).toEqual([2, 0, 2]);
});
it('gives a place to the first outing that passes by, once', () => {
	const place = (name: string, x: number, y: number): Place => ({ name, kind: 'summit', lon: 7 + x / EAST, lat: LAT + y / M, ele: 900 });
	const { discoveries } = exploreRoutes(
		[outing('a', route([0, 0], [2000, 0])), outing('b', route([0, 0], [2000, 0], [2000, 2000]))],
		[place('Near', 1000, 100), place('Near', 1010, 100), place('Later', 2050, 1500), place('Too far', 500, 600)]
	);
	expect(discoveries.map((d) => d.places.map((p) => p.name))).toEqual([['Near'], ['Later']]);
});

it('tells the paths taken often from those only crossed', () => {
	const usual = () => route([0, 0], [2000, 0]);
	const { paths, favourites } = readHabits(exploreRoutes([
		...Array.from({ length: 6 }, (_, i) => outing(`usual ${i}`, usual())),
		outing('crossing', route([1000, -1000], [1000, 1000])),
		// Laps are one visit.
		outing('laps', route([0, 0], [500, 0], [0, 0], [500, 0], [0, 0]))
	], []));
	expect(favourites).toHaveLength(1);
	expect(favourites[0].passes).toBe(7);
	expect(favourites[0].points.length * 10).toBeCloseTo(2000, -2);
	expect(paths.filter((p) => p.passes === 1).reduce((sum, p) => sum + p.length_m, 0)).toBeGreaterThan(1800);
	expect(paths.filter((p) => p.passes >= 5).reduce((sum, p) => sum + p.length_m, 0)).toBeGreaterThan(1900);
});

it('names paths after what is a lot for this runner', () => {
	const often = (list: [number, number][]) => stepsFor(list.flatMap(([passes, metres]) => Array<number>(metres).fill(passes)));
	expect(stepsFor([])).toEqual([1, 2, 3, 5]);
	expect(often([[1, 500], [2, 60], [3, 30], [4, 10]])).toEqual([1, 2, 3, 5]);
	// Years around the same town.
	const [, footpath, trail, boulevard] = often([[1, 500], [3, 300], [12, 150], [30, 120], [45, 50], [75, 60]]);
	expect(footpath).toBeGreaterThan(1);
	expect(trail).toBeGreaterThanOrEqual(10);
	expect(boulevard).toBeGreaterThan(trail);
	expect(boulevard).toBeLessThan(75);
	// Always the same loop: a boulevard.
	expect(often([[53, 400]])[3]).toBe(50);
});

const samples = (line: LinePoint[]) => Array.from({ length: 60 }, (_, i) => {
	const at = i / 59, [a, b] = [line[0], line[1]];
	return { time: i * 10, distance: at * b[2], altitude: 100, hr: 130, lon: a[0] + (b[0] - a[0]) * at, lat: a[1] + (b[1] - a[1]) * at };
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});
beforeEach(() => { resetForTests(); forgetExplored(); });

it('starts empty', () => {
	expect(explored().total_m).toBe(0);
	expect(mapSummary()).toBeNull();
	expect(discoveryOf(['nothing'])).toBeNull();
});
it('shows an outing on Today only when it found something, and leaves bikes out', async () => {
	activity({ id: 'first', date: '2026-12-01' });
	saveRoute('first', samples(route([0, 0], [3000, 0])));
	activity({ id: 'again', date: '2026-12-02' });
	saveRoute('again', samples(route([0, 5], [3000, 5])));
	activity({ id: 'bike', date: '2026-12-02', sport: 'cycling' });
	saveRoute('bike', samples(route([0, 900], [3000, 900])));
	expect(discoveryOf(['first'])).toMatchObject({ id: 'first', place: null });
	expect(discoveryOf(['again', 'bike'])).toBeNull();
	expect(mapSummary()!.total_m).toBeCloseTo(3000, -2);
	// An older outing that arrives late takes its paths back.
	activity({ id: 'older', date: '2026-11-01' });
	saveRoute('older', samples(route([0, 0], [3000, 0])));
	// Until then, the last known map is served.
	expect(discoveryOf(['first'])).toMatchObject({ id: 'first' });
	await exploredFully();
	expect(discoveryOf(['first'])).toBeNull();
	expect(discoveryOf(['older'])).toMatchObject({ id: 'older' });
	// The same outing read again, on another path.
	saveRoute('older', samples(route([0, 5000], [2000, 5000])));
	await exploredFully();
	expect(explored().total_m).toBeCloseTo(5000, -2);
});
it('leaves a long history to the background', async () => {
	for (let i = 0; i < 40; i++) {
		activity({ id: `run ${i}`, date: '2026-12-01', start: `2026-12-01 10:${String(i).padStart(2, '0')}` });
		saveRoute(`run ${i}`, samples(route([0, i * 100], [3000, i * 100])));
	}
	expect(explored().discoveries).toHaveLength(0);
	expect((await exploredFully()).discoveries).toHaveLength(40);
	expect(explored().total_m).toBeCloseTo(120_000, -3);
});

// A vector tile written by hand: just enough to read one back.
const bytes = (...parts: (number | number[])[]) => parts.flat();
const block = (field: number, content: number[]) => bytes(field * 8 + 2, content.length, content);
const str = (field: number, text: string) => block(field, [...new TextEncoder().encode(text)]);
function tile(layer: string, props: Record<string, string | number>, type = 1, geometry = [9, 128, 32, 128, 32]) {
	const keys = Object.keys(props);
	const feature = bytes(block(2, keys.flatMap((_, i) => [i, i])), 3 * 8, type, block(4, geometry));
	return new Uint8Array(block(3, bytes(str(1, layer), block(2, feature), keys.flatMap((k) => str(3, k)),
		Object.values(props).flatMap((v) => block(4, typeof v === 'string' ? str(1, v) : [4 * 8, v])), 5 * 8, 128, 32)));
}
it('reads the names in a square of the map', () => {
	const [x, y] = [...tilesOf([[6.9, 48.05]])][0].split('/').map(Number);
	expect(readPlaces(tile('mountain_peak', { name: 'Mont Gris', class: 'peak', ele: 90 }), x, y)).toEqual([
		{ name: 'Mont Gris', kind: 'summit', ele: 90, lon: expect.closeTo(6.9, 1), lat: expect.closeTo(48.05, 1) }
	]);
	expect(readPlaces(tile('poi', { name: 'Café', class: 'cafe', subclass: 'cafe' }), x, y)).toEqual([]);
	expect(readPlaces(tile('mountain_peak', { name: 'Arête', class: 'peak' }, 2), x, y)).toEqual([]);
	expect(() => readPlaces(tile('poi', { name: 'Parc' }).slice(0, -3), x, y)).toThrow();
});
it('reads the streets in a square of the map', () => {
	// Starts at 10,10, goes 5 right then 5 down; then a second line.
	const lines = [9, 20, 20, 18, 10, 0, 0, 10, 9, 2, 2, 10, 4, 4];
	const ways = readWays(tile('transportation_name', { name: 'Quai Gris', class: 'minor' }, 2, lines), 8000, 5000);
	expect(ways.map((w) => [w.name, w.line.length])).toEqual([['Quai Gris', 3], ['Quai Gris', 2]]);
	expect(ways[0].line[1][0]).toBeGreaterThan(ways[0].line[0][0]);
	expect(ways[0].line[2][1]).toBeLessThan(ways[0].line[1][1]);
	expect(readWays(tile('transportation', { name: 'Quai Gris' }, 2, lines), 8000, 5000)).toEqual([]);
});

it('sends the habits screen only what it shows', async () => {
	// Opening the map looks for place names: not on the real network, where an answer would come during another test.
	vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	// Never twice on the same path: there is only an area to show, and not the one of a day far away.
	for (let i = 0; i < 3; i++) {
		activity({ id: `home ${i}`, date: `2026-12-0${i + 1}` });
		saveRoute(`home ${i}`, samples(route([0, i * 300], [3000, i * 300])));
	}
	activity({ id: 'holiday', date: '2026-12-04' });
	saveRoute('holiday', samples(route([0, 80_000], [3000, 80_000])));
	const screen = () => mapUpTo(null, { habits: true, lite: true });
	const latitudes = (lines: [number, number][][]) => lines.flat().map(([, lat]) => lat);
	let all = (await mapUpTo(null, { habits: true }))!.known, few = (await screen())!.known;
	expect(few.length).toBeGreaterThan(0);
	expect(few.length).toBeLessThan(all.length);
	expect(Math.max(...latitudes(few))).toBeLessThan(Math.max(...latitudes(all)) - 0.5);

	// Back several times: the habits say where to look, and the paths already found are left out.
	for (let i = 0; i < 6; i++) {
		activity({ id: `again ${i}`, date: `2026-12-1${i}` });
		saveRoute(`again ${i}`, samples(route([0, 0], [3000, 0])));
	}
	forgetExplored();
	expect(usual((await screen())!.habits!).length).toBeGreaterThan(0);
	expect((await screen())!.known).toEqual([]);
	// The other view and the sharing screen keep them all.
	expect((await mapUpTo(null, { lite: true }))!.known).toEqual((await mapUpTo(null, { habits: true }))!.known);
	expect((await mapUpTo(null))!.known.length).toBeGreaterThan(0);
});
