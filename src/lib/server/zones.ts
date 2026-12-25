/** The runner's heart-rate zones, as set in their watch account. */
import type { HeartZones } from '../types.js';
import { getSetting, setSetting } from './db.js';

const bpm = (value: unknown) => (typeof value === 'number' && value > 0 ? Math.round(value) : null);

/** Garmin gives one entry per sport with zones of its own, and DEFAULT for the others. */
export function readZones(entries: Record<string, unknown>[]): HeartZones | null {
	const entry = entries.find((e) => e.sport === 'RUNNING') ?? entries.find((e) => e.sport === 'DEFAULT');
	if (!entry) return null;
	const floors = [1, 2, 3, 4, 5].flatMap((i) => bpm(entry[`zone${i}Floor`]) ?? []);
	if (floors.length < 5 || floors.some((f, i) => i > 0 && f <= floors[i - 1])) return null;
	return {
		floors,
		max: bpm(entry.maxHeartRateUsed),
		resting: bpm(entry.restingHeartRateUsed),
		threshold: bpm(entry.lactateThresholdHeartRateUsed),
		method: typeof entry.trainingMethod === 'string' ? entry.trainingMethod : null
	};
}

export const saveZones = (zones: HeartZones) => setSetting('hr_zones', JSON.stringify(zones));
export const heartZones = (): HeartZones | null => JSON.parse(getSetting('hr_zones') ?? 'null');

/** First and last bpm of each zone. The last zone is open when the maximum is unknown. */
export function zoneBounds({ floors, max }: HeartZones) {
	return floors.map((from, i) => ({ zone: i + 1, from, to: i < 4 ? floors[i + 1] - 1 : max }));
}
