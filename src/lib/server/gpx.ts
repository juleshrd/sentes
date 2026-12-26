/**
 * Reads the course of a race, from a GPX file or from the short text an assistant can copy.
 * GPX is read with plain searches rather than an XML parser: only a handful of tags matter,
 * and a file from a stranger's website must not be able to do anything else.
 */
import { distanceBetween } from '../route.js';

/** Metres from the start, and degrees. */
export interface CoursePoint { lat: number; lon: number; ele: number | null; distance: number }
export interface Course {
	name: string | null;
	points: CoursePoint[];
	/** Named places of the file: often aid stations. */
	places: { name: string; lat: number; lon: number }[];
	/** The other tracks of the file, left out. */
	others: { name: string | null; distance_m: number }[];
}
export class CourseError extends Error {}

const MAX_POINTS = 400_000;
/** Two tracks this close, end to start, are one race cut in pieces. */
const JOIN_M = 500;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (text: string) => text
	.replace(/^\s*<!\[CDATA\[([\s\S]*)\]\]>\s*$/, '$1')
	.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(\w+));/gi, (all, dec, hex, name) => {
		if (name) return ENTITIES[name] ?? all;
		const code = dec ? Number(dec) : parseInt(hex, 16);
		return code <= 0x10ffff ? String.fromCodePoint(code) : all;
	})
	.replace(/\s+/g, ' ').trim();

/** Each `<name …>…</name>` of the text, with or without a namespace, in order. */
function* elements(xml: string, name: string): Generator<{ tag: string; body: string }> {
	const open = new RegExp(`<((?:[\\w-]+:)?${name})(?=[\\s/>])`, 'g');
	for (let match; (match = open.exec(xml)); ) {
		const end = xml.indexOf('>', open.lastIndex);
		if (end < 0) return;
		const tag = xml.slice(open.lastIndex, end);
		if (tag.endsWith('/')) {
			yield { tag, body: '' };
			open.lastIndex = end + 1;
			continue;
		}
		// `</trk` alone would also find `</trkpt>`.
		let close = end;
		do close = xml.indexOf(`</${match[1]}`, close + 1);
		while (close > 0 && !/[\s>]/.test(xml[close + match[1].length + 2] ?? '>'));
		// A file cut short is refused as a whole: half a race would give wrong times.
		if (close < 0) throw new CourseError('This GPX file is cut short or damaged.');
		yield { tag, body: xml.slice(end + 1, close) };
		open.lastIndex = close + 1;
	}
}
const first = (xml: string, name: string) => elements(xml, name).next().value?.body;

function position(tag: string): { lat: number; lon: number } | null {
	const read = (name: string) => {
		const text = new RegExp(`\\s${name}\\s*=\\s*["']([^"']{1,40})["']`).exec(tag)?.[1].trim();
		return text ? Number(text) : NaN;
	};
	const [lat, lon] = [read('lat'), read('lon')];
	return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

type Placed = Omit<CoursePoint, 'distance'>;
const measure = (points: Placed[]): CoursePoint[] => {
	let distance = 0;
	return points.map((p, i) => ({ ...p, distance: (distance += i ? distanceBetween(points[i - 1], p) : 0) }));
};

export function readGpx(xml: string, expected_m?: number | null): Course {
	if (!/<(?:[\w-]+:)?gpx[\s>]/.test(xml.slice(0, 5000))) {
		throw new CourseError(/<html|<!doctype html/i.test(xml.slice(0, 5000)) ? 'This is a web page, not a GPX file. Look for the download link of the GPX file itself.' : 'This is not a GPX file.');
	}
	let count = 0;
	const read = (body: string, name: string) => {
		const points: Placed[] = [];
		for (const { tag, body: inside } of elements(body, name)) {
			if (++count > MAX_POINTS) throw new CourseError('This GPX file has too many points.');
			const at = position(tag);
			const height = inside && first(inside, 'ele');
			const ele = height ? Number(height) : NaN;
			if (at) points.push({ ...at, ele: Number.isFinite(ele) ? ele : null });
		}
		return points;
	};
	const collect = (outer: string, inner: string) => [...elements(xml, outer)].flatMap(({ body }) => {
		const points = read(body, inner);
		const name = plain(first(body.slice(0, body.search(/<(?:[\w-]+:)?(?:trkseg|trkpt|rtept)[\s>]/) >>> 0), 'name') ?? '') || null;
		return points.length > 1 ? [{ name, points }] : [];
	});
	const tracks = collect('trk', 'trkpt');
	const found = tracks.length ? tracks : collect('rte', 'rtept');
	if (!found.length) throw new CourseError('This GPX file has no track, only places or nothing at all.');

	const joined: typeof found = [];
	for (const track of found) {
		const last = joined.at(-1);
		if (last && distanceBetween(last.points.at(-1)!, track.points[0]) < JOIN_M && distanceBetween(last.points[0], track.points[0]) > JOIN_M) last.points = last.points.concat(track.points);
		else joined.push({ ...track });
	}
	const courses = joined.map(({ name, points }) => ({ name, points: measure(points) }));
	const length = (c: { points: CoursePoint[] }) => c.points.at(-1)!.distance;
	// Organisers often put every distance of the day in one file.
	const chosen = courses.reduce((best, c) => (expected_m
		? Math.abs(length(c) - expected_m) < Math.abs(length(best) - expected_m)
		: length(c) > length(best)) ? c : best);
	const places = [...elements(xml, 'wpt')].slice(0, 300).flatMap(({ tag, body }) => {
		const at = position(tag);
		const name = plain(first(body, 'name') ?? '').slice(0, 80);
		return at && name ? [{ ...at, name }] : [];
	});
	return {
		name: chosen.name?.slice(0, 120) ?? null, points: chosen.points, places,
		others: courses.filter((c) => c !== chosen).slice(0, 20).map((c) => ({ name: c.name, distance_m: Math.round(length(c)) }))
	};
}

/**
 * The short text made by the script of the sentes-course skill, for assistants that cannot send a
 * file: `lat lon elevation distance` for the first point, then the difference with the one before.
 * Degrees × 100,000 and metres. The number after `#` tells when something was copied wrong.
 */
export function readShort(text: string): Course {
	const [body, check] = text.trim().split('#');
	const rows = body.trim().replace(/;$/, '').split(';').map((row) => row.trim().split(/\s+/).map(Number));
	const numbers = rows.flat();
	const sum = numbers.reduce((total, n, i) => (total + (i + 1) * Math.abs(n)) % 99_991, 0);
	const columns = rows[0].length;
	if (rows.length < 2 || rows.length > 2000 || (columns !== 4 && columns !== 3) || !numbers.every(Number.isInteger) || rows.some((r) => r.length !== columns)) {
		throw new CourseError('This is not the text printed by the script of the sentes-course skill.');
	}
	if (sum !== Number(check || NaN)) throw new CourseError('Something changed while copying: the check number does not match. Copy the text of the script again, exactly.');
	const at = Array<number>(columns).fill(0);
	const points = rows.map((row): CoursePoint => {
		row.forEach((n, i) => (at[i] += n));
		return { lat: at[0] / 1e5, lon: at[1] / 1e5, ele: columns === 4 ? at[2] : null, distance: at[columns - 1] };
	});
	if (points.some((p, i) => Math.abs(p.lat) > 90 || Math.abs(p.lon) > 180 || (i && p.distance < points[i - 1].distance))) throw new CourseError('These positions make no sense.');
	return { name: null, points, places: [], others: [] };
}
