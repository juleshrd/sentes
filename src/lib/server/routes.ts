/** The path of each outing: a light line for the map, and every recorded point for the GPX file. */
import { gunzipSync, gzipSync } from 'node:zlib';
import { simplify, svgPath } from '../route.js';
import { isIndoor } from '../sports.js';
import type { Activity, LinePoint, Track } from '../types.js';
import { all, get, upsert } from './db.js';
import { FIT_EPOCH, type Sample } from './watch/fit.js';
import { BRANDS } from './watch/source.js';
import { routeSaved } from './explored.js';
import { isTraining } from './sessions.js';

/** Metres. About what a watch gets wrong anyway. */
const TOLERANCE_M = 3;
/** How many times to ask for a file. An activity that has reached it will not get a route. */
export const TRACK_TRIES = 3;
/** Shorter recordings are not asked for their route. */
export const ROUTE_FROM_M = 500;
export const THUMBNAIL = { width: 160, height: 110 };

/** [longitude, latitude, elevation, heart rate, seconds since the start] */
type RoutePoint = [number, number, number | null, number | null, number];

export function saveRoute(activityId: string, samples: Sample[]) {
	const placed = samples.filter((s): s is Sample & { lat: number; lon: number } => s.lat !== undefined && s.lon !== undefined);
	if (placed.length < 20) return;
	const round = (value: number, digits: number) => Number(value.toFixed(digits));
	const start = placed[0].time;
	const points = placed.map((s): RoutePoint => [round(s.lon, 6), round(s.lat, 6), s.altitude === null ? null : round(s.altitude, 1), s.hr, s.time - start]);
	const line = simplify(placed.map((s): LinePoint => [round(s.lon, 5), round(s.lat, 5), Math.round(s.distance)]), TOLERANCE_M);
	upsert('route', 'activity_id', {
		activity_id: activityId, started_at: start + FIT_EPOCH, line: JSON.stringify(line), points: gzipSync(JSON.stringify(points))
	});
	routeSaved(activityId);
}

export function getLine(activityId: string): LinePoint[] | null {
	const row = get<{ line: string }>('select line from route where activity_id = ?', activityId);
	return row ? JSON.parse(row.line) : null;
}

export interface RouteDetails { track: Track | null; line: LinePoint[] | null }

export function routeDetailsOf(activities: Pick<Activity, 'id'>[]): Map<string, RouteDetails> {
	if (!activities.length) return new Map();
	const rows = all<{ id: string; track: string | null; line: string | null }>(
		`select a.id, a.track, r.line from activity a left join route r on r.activity_id = a.id
		 where a.id in (select value from json_each(?))`, JSON.stringify(activities.map((a) => a.id))
	);
	return new Map(rows.map((row) => [row.id, {
		track: row.track ? JSON.parse(row.track) as Track : null,
		line: row.line ? JSON.parse(row.line) as LinePoint[] : null
	}]));
}

const escape = (text: string) => text.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** GPX 1.1, with the heart rate where Garmin, Strava and Komoot look for it. */
export function toGpx(activity: Pick<Activity, 'id' | 'name'>): string | null {
	const row = get<{ started_at: number; points: Uint8Array }>('select started_at, points from route where activity_id = ?', activity.id);
	if (!row) return null;
	const time = (seconds: number) => new Date((row.started_at + seconds) * 1000).toISOString();
	const points = (JSON.parse(gunzipSync(row.points).toString()) as RoutePoint[]).map(([lon, lat, ele, hr, t]) =>
		`<trkpt lat="${lat}" lon="${lon}">${ele === null ? '' : `<ele>${ele}</ele>`}<time>${time(t)}</time>${
			hr === null ? '' : `<extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>${hr}</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions>`
		}</trkpt>`
	);
	return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Sentes" xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">
<metadata><time>${time(0)}</time></metadata>
<trk><name>${escape(activity.name)}</name><trkseg>
${points.join('\n')}
</trkseg></trk>
</gpx>
`;
}

export interface Outing extends Pick<Activity, 'id' | 'name' | 'date' | 'sport' | 'place' | 'distance_m' | 'duration_s' | 'gain_m'> {
	/** The route as an SVG path in a `THUMBNAIL` box, when there is one. */
	path: string | null;
	/** Why there is no route: still to be fetched, run indoors, or recorded without GPS. */
	missing: 'waiting' | 'indoor' | 'gps' | null;
}

type Shape = Pick<Outing, 'path' | 'missing'>;
interface Recorded { sport: string; source: string; distance_m: number | null; line: string | null; track_tries: number }

const shapeOf = ({ sport, source, distance_m, line, track_tries }: Recorded): Shape => ({
	path: line && thumbnail(JSON.parse(line)),
	missing: line ? null
		: isIndoor(sport) ? 'indoor'
		: source in BRANDS && (distance_m ?? 0) > ROUTE_FROM_M && track_tries < TRACK_TRIES ? 'waiting' : 'gps'
});

export function shapesOf(activities: Pick<Activity, 'id'>[]): Map<string, Shape> {
	const rows = all<Recorded & { id: string }>(
		`select id, sport, source, distance_m, line, track_tries from activity left join route on activity_id = id
		 where id in (select value from json_each(?))`, JSON.stringify(activities.map((a) => a.id))
	);
	return new Map(rows.map((r) => [r.id, shapeOf(r)]));
}

/** Outings with a distance, latest first. */
export function listOutings(limit: number, { routesOnly = false } = {}): Outing[] {
	return all<Omit<Outing, keyof Shape> & Recorded>(
		`select id, name, date, sport, place, distance_m, duration_s, gain_m, line, track_tries, source
		 from activity left join route on activity_id = id
		 where distance_m > ${ROUTE_FROM_M} ${routesOnly ? 'and line is not null' : ''} order by start desc limit ?`, limit
	).filter((o) => isTraining(o.sport)).map(({ line, track_tries, source, ...outing }) => ({
		...outing, ...shapeOf({ ...outing, line, track_tries, source })
	}));
}

export function thumbnailLine(line: LinePoint[]) {
	// A pixel of a thumbnail is worth about a hundredth of the route.
	const length = line.at(-1)![2];
	return simplify(line, Math.max(TOLERANCE_M, length / 800));
}

function thumbnail(line: LinePoint[]) {
	return svgPath(thumbnailLine(line), THUMBNAIL.width, THUMBNAIL.height, 12);
}
