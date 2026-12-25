/**
 * Reads COROS's answers. They are written for an assistant, in English sentences that may change without
 * notice: a line that is not recognised is left out, never guessed.
 */
import { sportLabel } from '../../labels.js';
import { t } from '../../i18n/index.js';
import type { ActivityRow, DayRow } from '../watch/source.js';

const number = (text: string | undefined): number | undefined => {
	const found = text?.match(/^-?[\d,]*\.?\d+/)?.[0].replaceAll(',', '');
	return found ? Number(found) : undefined;
};
/** Zero is what COROS writes when it does not know. */
const positive = (text: string | undefined) => number(text) || undefined;

/** `7h 15min`, `52 min` */
function seconds(text: string | undefined): number | undefined {
	const [, h, min] = text?.match(/^(?:(\d+)\s*h)?\s*(?:(\d+)\s*min)?/) ?? [];
	return h || min ? Number(h ?? 0) * 3600 + Number(min ?? 0) * 60 : undefined;
}
/** `45:31`, `2:12:38` */
const clock = (text: string | undefined) =>
	text && /^\d+(:\d{2}){1,2}(?!\d)/.test(text) ? text.match(/^[\d:]+/)![0].split(':').reduce((sum, part) => sum * 60 + Number(part), 0) : undefined;

/** `Steps: 2,617 | Calories: 412 kcal`, by name. The first of two fields with the same name wins. */
function fields(block: string): Map<string, string> {
	const found = new Map<string, string>();
	for (const part of block.split(/\n|\s\|\s/)) {
		const [, name, value] = part.match(/^[\s|]*([^:|]+?):\s+(.+?)\s*$/) ?? [];
		if (name && !found.has(name.toLowerCase())) found.set(name.toLowerCase(), value);
	}
	return found;
}

/** What each date is followed by. Dates stand alone on their line, bare or in dashes, with or without a colon. */
function byDate(text: string): [date: string, block: string][] {
	const parts = text.split(/^[-\s]*(\d{4})-?(\d{2})-?(\d{2})\s*(?:-+\s*$|:|$)/m);
	const blocks: [string, string][] = [];
	for (let i = 1; i < parts.length; i += 4) blocks.push([`${parts[i]}-${parts[i + 1]}-${parts[i + 2]}`, parts[i + 3]]);
	return blocks;
}

/** Sleep in minutes, steps, stress and resting heart rate, from `queryDailyHealthData`. */
export const readDays = (text: string): DayRow[] =>
	byDate(text).map(([date, block]) => {
		const [day, night = ''] = block.split(/^\s*Sleep Summary:\s*$/m);
		const d = fields(day), n = fields(night);
		const [deep_s, light_s, rem_s] = ['deep', 'light', 'rem'].map((stage) => seconds(n.get(stage)));
		return {
			date,
			steps: positive(d.get('steps')),
			stress: positive(d.get('average stress') ?? d.get('stress')?.replace(/^Avg\s+/, '')),
			rhr: positive(d.get('test rhr') ?? d.get('resting hr') ?? d.get('resting heart rate')),
			...(deep_s !== undefined && light_s !== undefined && rem_s !== undefined && deep_s + light_s + rem_s > 0 && {
				sleep_s: deep_s + light_s + rem_s, deep_s, light_s, rem_s, awake_s: seconds(n.get('awake'))
			})
		};
	});

/** Score, length and hours of the main sleep, from `querySleepOverview`. */
export const readNights = (text: string): DayRow[] =>
	byDate(text).map(([date, block]) => {
		const f = fields(block);
		const [, bed, wake] = f.get('main sleep window')?.match(/(\d{2}:\d{2})\s+-\s+(?:\S+\s+)?(\d{2}:\d{2})/) ?? [];
		return { date, sleep_score: positive(f.get('sleep score')), sleep_s: seconds(f.get('main sleep (asleep)')) || undefined, bed, wake };
	});

/** From `querySleepHrv`. The series that follows the assessment repeats the dates, with other lines. */
export const readHrv = (text: string): DayRow[] =>
	byDate(text).flatMap(([date, block]) => {
		const f = fields(block);
		const hrv = positive(f.get('hrv avg'));
		const [, low, high] = f.get('normal range')?.match(/^(\d+)\s*-\s*(\d+)/) ?? [];
		return hrv ? [{ date, hrv, hrv_low: positive(low), hrv_high: positive(high) }] : [];
	});

/** Today's estimate, from `queryEvoLab`. */
export const readVo2max = (text: string) => positive(text.match(/^\W*VO(?:2|₂)\s?max:\s*(\S+)/im)?.[1]);

/** COROS's codes, in the words Garmin uses: the rest of the app knows those. */
const SPORTS: Record<number, string> = {
	100: 'running', 101: 'treadmill_running', 102: 'trail_running', 103: 'track_running', 104: 'hiking',
	200: 'cycling', 201: 'indoor_cycling', 202: 'cycling', 203: 'gravel_cycling', 204: 'mountain_biking', 205: 'mountain_biking', 299: 'cycling',
	300: 'lap_swimming', 301: 'open_water_swimming', 400: 'indoor_cardio', 402: 'strength_training', 700: 'rowing', 701: 'indoor_rowing',
	900: 'walking', 1200: 'indoor_cardio'
};
const NAMES: [RegExp, string][] = [
	[/trail run/i, 'trail_running'], [/(indoor run|treadmill)/i, 'treadmill_running'], [/\brun/i, 'running'], [/strength/i, 'strength_training'],
	[/yoga/i, 'yoga'], [/pilates/i, 'pilates'], [/hik/i, 'hiking'], [/walk/i, 'walking'], [/swim/i, 'lap_swimming'], [/indoor (bike|cycl)/i, 'indoor_cycling'],
	[/\b(bike|cycl|ride)/i, 'cycling'], [/row/i, 'rowing'], [/elliptical/i, 'elliptical'], [/stair/i, 'stair_climbing']
];
const sportOf = (code: number, name: string) => SPORTS[code] ?? NAMES.find(([known]) => known.test(name))?.[1] ?? 'other';

const wallClock = (unix: number) => {
	const date = new Date(unix * 1000);
	return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
};

/** From `querySportRecords`. */
export const readActivities = (text: string): ActivityRow[] =>
	text.split(/^(?=\d+\.\s)/m).flatMap((block): ActivityRow[] => {
		const [, title, date] = block.match(/^\d+\.\s+(.+?)\s+[—–-]\s+(\d{4}-\d{2}-\d{2})/) ?? [];
		const f = fields(block);
		const label = f.get('labelid')?.match(/^\d+/)?.[0];
		const code = number(f.get('sporttype'));
		const duration_s = clock(f.get('duration'));
		const start = Number(block.match(/startTimestamp=(\d{10})/)?.[1]);
		if (!date || !label || code === undefined || !duration_s || !start) return [];

		const [, length, unit] = f.get('distance')?.match(/^([\d.,]+)\s*(km|m)\b/) ?? [];
		const distance_m = length ? Math.round(positive(length)! * (unit === 'km' ? 1000 : 1)) || undefined : undefined;
		const sport = sportOf(code, title);
		const place = f.get('location');
		const known = !/^Sport\(\d+\)$/.test(title);
		return [{
			// The recording is asked for with both numbers.
			id: `coros-${label}`, source: 'coros', source_id: `${label}:${code}`,
			date, start: `${date} ${wallClock(start)}`,
			name: sportLabel(sport) ?? (known ? title : t('Activité')), sport,
			// Indoors, COROS repeats the sport there.
			...(place && place !== title && { place }),
			distance_m, duration_s, speed: distance_m && distance_m / duration_s,
			hr: positive(f.get('avg hr')), kcal: positive(f.get('calories'))
		}];
	});

/** How many activities an answer says it holds, whether or not they could be read. */
export const countRecords = (text: string) =>
	Number(text.match(/\((\d+) records?\)/)?.[1] ?? text.match(/^\d+\.\s/gm)?.length ?? 0);

/** The names of the fields of an answer, without any value: enough to report a new format, with nothing personal. */
export const outline = (text: string) =>
	[...new Set(text.split(/\n|\s\|\s/).flatMap((part) => part.match(/^[\s|]*([A-Za-z][A-Za-z0-9 ()>]{1,40}):\s/)?.[1] ?? []))].slice(0, 30).join(', ') || 'no field';
