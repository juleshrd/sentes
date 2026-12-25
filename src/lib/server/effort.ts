import { t } from '../i18n/index.js';
import type { Activity, SessionType } from '../types.js';

/** Sessions meant to be run easy. */
export const isEasyType = (type: SessionType | string) => type === 'EF' || type === 'Récup' || type === 'Sortie longue';
/** About 80 % of an easy run belongs in zones 1 and 2. */
export const EASY_TARGET = 80;

/** Seconds spent in each heart-rate zone, over several activities. Null when there are none. */
export function zoneTimes(activities: Pick<Activity, 'z1' | 'z2' | 'z3' | 'z4' | 'z5'>[]): number[] | null {
	const sums = [0, 0, 0, 0, 0];
	for (const a of activities) [a.z1, a.z2, a.z3, a.z4, a.z5].forEach((z, i) => (sums[i] += z ?? 0));
	return sums.some(Boolean) ? sums : null;
}

/** The share of time, in percent, spent in zones 1 and 2. */
export function easyShare(activities: Parameters<typeof zoneTimes>[0]): number | null {
	const zones = zoneTimes(activities);
	return zones && Math.round(((zones[0] + zones[1]) / zones.reduce((a, b) => a + b, 0)) * 100);
}
