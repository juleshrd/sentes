/**
 * Reads the few fields the app needs from a FIT recording: time, position,
 * distance, elevation and heart rate, then the totals of the activity.
 */
import { unzipSync } from 'fflate';
import { FileLimitError, MAX_ARCHIVE_BYTES, MAX_FIT_BYTES, MAX_SAMPLES } from './limits.js';

export interface Sample {
	/** Seconds since FIT's own epoch, see `FIT_EPOCH`. */
	time: number;
	distance: number;
	altitude: number | null;
	hr: number | null;
	/** Degrees. Missing indoors, and until the watch has found itself. */
	lat?: number;
	lon?: number;
}
/** The figures the watch worked out for the whole activity. Null when it did not. */
export interface Totals {
	moving_s: number | null;
	gain_m: number | null;
	loss_m: number | null;
	hr: number | null;
	hr_max: number | null;
	cadence: number | null;
	power: number | null;
	te: number | null;
	te_anaerobic: number | null;
}
export interface Recording { samples: Sample[]; totals: Totals | null }
/** 31 December 1989, in Unix seconds. */
export const FIT_EPOCH = 631_065_600;

interface Field { num: number; size: number }
interface Definition { little: boolean; mesg: number; fields: Field[]; size: number }

const SESSION = 18, RECORD = 20;
const TIMESTAMP = 253, LATITUDE = 0, LONGITUDE = 1, ALTITUDE = 2, HEART_RATE = 3, DISTANCE = 5, ENHANCED_ALTITUDE = 78;
/** Field number, bytes and scale of each total in a session message. */
const TOTALS: Record<number, [keyof Totals, size: number, scale: number]> = {
	8: ['moving_s', 4, 1000], 16: ['hr', 1, 1], 17: ['hr_max', 1, 1], 18: ['cadence', 1, 1], 20: ['power', 2, 1],
	22: ['gain_m', 2, 1], 23: ['loss_m', 2, 1], 24: ['te', 1, 10], 137: ['te_anaerobic', 1, 10]
};
const DEGREES = 180 / 2 ** 31;
const NO_POSITION = 0x7fffffff;

export function readZip(zip: Uint8Array): Recording {
	if (zip.length > MAX_ARCHIVE_BYTES) throw new FileLimitError(`Archive exceeds ${MAX_ARCHIVE_BYTES} bytes`);
	let selected = false;
	const files = unzipSync(zip, {
		filter: (file) => {
			if (selected || !/\.fit$/i.test(file.name)) return false;
			if (file.originalSize > MAX_FIT_BYTES) throw new FileLimitError(`FIT file exceeds ${MAX_FIT_BYTES} bytes`);
			selected = true;
			return true;
		}
	});
	const file = Object.values(files)[0];
	return file ? readFit(file) : { samples: [], totals: null };
}

export function readFit(bytes: Uint8Array): Recording {
	if (bytes.length > MAX_FIT_BYTES) throw new FileLimitError(`FIT file exceeds ${MAX_FIT_BYTES} bytes`);
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	if (bytes.length < 14 || view.getUint32(8, true) !== 0x5449462e) throw new Error('Not a FIT file');
	let pos = view.getUint8(0);
	const end = Math.min(pos + view.getUint32(4, true), bytes.length);
	const definitions: (Definition | undefined)[] = [];
	const samples: Sample[] = [];
	let totals: Totals | null = null;
	let time = 0;

	while (pos < end) {
		const header = view.getUint8(pos++);
		const compressed = (header & 0x80) !== 0;
		const local = compressed ? (header >> 5) & 0x3 : header & 0xf;

		if (!compressed && header & 0x40) {
			const little = view.getUint8(pos + 1) === 0;
			const mesg = view.getUint16(pos + 2, little);
			const count = view.getUint8(pos + 4);
			pos += 5;
			const fields: Field[] = [];
			let size = 0;
			for (let i = 0; i < count; i++, pos += 3) {
				fields.push({ num: view.getUint8(pos), size: view.getUint8(pos + 1) });
				size += view.getUint8(pos + 1);
			}
			if (header & 0x20) {
				const developer = view.getUint8(pos++);
				for (let i = 0; i < developer; i++, pos += 3) size += view.getUint8(pos + 1);
			}
			definitions[local] = { little, mesg, fields, size };
			continue;
		}

		const definition = definitions[local];
		if (!definition) throw new Error('Damaged FIT file');
		if (pos + definition.size > end) break;
		if (compressed) time += ((header & 0x1f) - (time & 0x1f) + 32) % 32;

		let distance: number | null = null, altitude: number | null = null, hr: number | null = null;
		let lat = NO_POSITION, lon = NO_POSITION;
		let at = pos;
		if (definition.mesg === SESSION) {
			// Several sports in one file make several sessions: no single one speaks for the whole.
			totals = totals === null ? readTotals(view, pos, definition) : NO_TOTALS;
			pos += definition.size;
			continue;
		}
		for (const { num, size } of definition.fields) {
			const u32 = size === 4 ? view.getUint32(at, definition.little) : 0xffffffff;
			const u16 = size === 2 ? view.getUint16(at, definition.little) : 0xffff;
			if (num === TIMESTAMP && u32 !== 0xffffffff) time = u32;
			if (definition.mesg === RECORD) {
				if (num === DISTANCE && u32 !== 0xffffffff) distance = u32 / 100;
				else if (num === ENHANCED_ALTITUDE && u32 !== 0xffffffff) altitude = u32 / 5 - 500;
				else if (num === ALTITUDE && u16 !== 0xffff) altitude ??= u16 / 5 - 500;
				else if (num === LATITUDE && size === 4) lat = view.getInt32(at, definition.little);
				else if (num === LONGITUDE && size === 4) lon = view.getInt32(at, definition.little);
				else if (num === HEART_RATE && size === 1 && view.getUint8(at) !== 0xff) hr = view.getUint8(at);
			}
			at += size;
		}
		pos += definition.size;
		if (distance === null) continue;
		const placed = lat !== NO_POSITION && lon !== NO_POSITION && (lat !== 0 || lon !== 0);
		if (samples.length >= MAX_SAMPLES) throw new FileLimitError(`FIT file exceeds ${MAX_SAMPLES} samples`);
		samples.push({ time, distance, altitude, hr, ...(placed && { lat: lat * DEGREES, lon: lon * DEGREES }) });
	}
	return { samples, totals };
}

const NO_TOTALS: Totals = { moving_s: null, gain_m: null, loss_m: null, hr: null, hr_max: null, cadence: null, power: null, te: null, te_anaerobic: null };

function readTotals(view: DataView, at: number, { fields, little }: Definition): Totals {
	const totals = { ...NO_TOTALS };
	for (const { num, size } of fields) {
		const [name, expected, scale] = TOTALS[num] ?? [];
		if (name && size === expected) {
			const value = size === 1 ? view.getUint8(at) : size === 2 ? view.getUint16(at, little) : view.getUint32(at, little);
			// All bits set is how FIT says it does not know.
			if (value !== 2 ** (8 * size) - 1) totals[name] = value / scale!;
		}
		at += size;
	}
	return totals;
}
