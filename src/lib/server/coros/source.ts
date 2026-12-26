import { addDays, daysBetween, today } from '../../dates.js';
import { getSetting, setSetting } from '../db.js';
import { readFit } from '../watch/fit.js';
import type { ActivityRow, DayRow, WatchSource } from '../watch/source.js';
import { ask, CorosError, forget, getFile, isConnected } from './client.js';
import { countRecords, outline, readActivities, readDays, readHrv, readNights, readVo2max } from './read.js';

const HRV_DAYS = 7;
const RECORDS = 100;
const DAY_MS = 24 * 3_600_000;
/** COROS gives 50 recordings per 24 hours, shared with the runner's other apps: leave them a few. */
const FILES_PER_DAY = 45;

const compact = (date: string) => date.replaceAll('-', '');
const range = (from: string, to: string) => ({ startDate: compact(from), endDate: compact(to) });

const hasValue = (row: DayRow) => Object.entries(row).some(([name, value]) => name !== 'date' && value !== undefined);

/** An answer that holds dates but nothing readable: COROS changed its texts. The rest of the sync goes on. */
function check(tool: string, text: string, rows: DayRow[]): DayRow[] {
	if (!rows.some(hasValue) && /\d{4}-?\d{2}-?\d{2}/.test(text) && !/no .{0,40}(data|record|value)|not available/i.test(text)) unknownFormat(tool, text);
	return rows;
}
function unknownFormat(tool: string, text: string) {
	console.warn(`[coros] ${tool} answers in a format this version of Sentes does not know. Its fields: ${outline(text)}`);
	setSetting('format_error', '1');
}

const filesTaken = () => {
	const known = JSON.parse(getSetting('coros_files') ?? 'null') as { since: number; count: number } | null;
	return known && Date.now() - known.since < DAY_MS ? known : { since: Date.now(), count: 0 };
};

export const coros: WatchSource = {
	brand: 'coros',
	isConnected,
	forget,
	filesLeft: () => Math.max(0, FILES_PER_DAY - filesTaken().count),

	// One question at a time: nobody knows how many COROS bears at once.
	async days(from, to) {
		const days = await ask('queryDailyHealthData', range(from, to));
		const nights = await ask('querySleepOverview', range(from, to));
		const rows = [...check('queryDailyHealthData', days, readDays(days)), ...check('querySleepOverview', nights, readNights(nights))];
		for (let start = from; start <= to; start = addDays(start, HRV_DAYS)) {
			const last = addDays(start, HRV_DAYS - 1);
			const hrv = await ask('querySleepHrv', range(start, last < to ? last : to));
			rows.push(...check('querySleepHrv', hrv, readHrv(hrv)));
		}
		return rows.filter((row) => row.date >= from && row.date <= to && hasValue(row));
	},

	activities: listActivities,

	async extras() {
		const vo2max = readVo2max(await ask('queryEvoLab', { section: 'overview' }));
		return vo2max ? [{ date: today(), vo2max }] : [];
	},

	async file(sourceId) {
		const [label, code] = sourceId.split(':');
		const { since, count } = filesTaken();
		const taken = (n: number) => setSetting('coros_files', JSON.stringify({ since, count: n }));
		// Counted before asking: a download that breaks off counts too.
		taken(count + 1);
		try {
			const recording = readFit(await getFile(label, Number(code)));
			const { totals } = recording;
			// On foot, FIT counts the steps of one leg.
			if (totals?.cadence && /^10\d$/.test(code) && totals.cadence < 120) totals.cadence *= 2;
			return recording;
		} catch (error) {
			if (error instanceof CorosError && error.status === 429) taken(FILES_PER_DAY);
			throw error;
		}
	}
};

/** COROS has no pages: a period with too many activities is cut in two. */
async function* listActivities(from: string, to: string, size = RECORDS): AsyncGenerator<ActivityRow[]> {
	const text = await ask('querySportRecords', { ...range(from, to), limit: size });
	const count = countRecords(text);
	const days = daysBetween(from, to);
	if (size === RECORDS && count >= RECORDS && days > 0) {
		const middle = addDays(from, Math.floor(days / 2));
		yield* listActivities(addDays(middle, 1), to);
		yield* listActivities(from, middle);
		return;
	}
	const rows = readActivities(text);
	if (count && !rows.length) unknownFormat('querySportRecords', text);
	yield rows;
}
