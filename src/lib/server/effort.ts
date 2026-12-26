import type { Activity, SessionType } from '../types.js';
import { getSetting, setSetting } from './db.js';
import { heartZones, zoneBounds } from './zones.js';

/** Sessions meant to be run easy. */
export const isEasyType = (type: SessionType | string) => type === 'EF' || type === 'Récup' || type === 'Sortie longue';
/** Seconds spent in each heart-rate zone, over several activities. Null when there are none. */
export function zoneTimes(activities: Pick<Activity, 'z1' | 'z2' | 'z3' | 'z4' | 'z5'>[]): number[] | null {
	const sums = [0, 0, 0, 0, 0];
	for (const a of activities) [a.z1, a.z2, a.z3, a.z4, a.z5].forEach((z, i) => (sums[i] += z ?? 0));
	return sums.some(Boolean) ? sums : null;
}

export interface EasyCap {
	bpm: number;
	/** True once the runner agreed on it. Otherwise it is only the top of zone 2 in the watch. */
	agreed: boolean;
}

/** The average heart rate not to pass on an easy run. The only one in the app: every screen and every tip uses it. */
export function easyCap(): EasyCap | null {
	const agreed = getSetting('easy_hr');
	if (agreed) return { bpm: Number(agreed), agreed: true };
	const zones = heartZones();
	return zones && { bpm: zoneBounds(zones)[1].to!, agreed: false };
}
/** Null goes back to the watch. */
export const saveEasyCap = (bpm: number | null) => setSetting('easy_hr', bpm === null ? '' : String(bpm));

/** An easy run against the cap. */
export interface Ease { hr: number; cap: number; agreed: boolean; over: boolean }

export function easeOf(hr: number | null, cap: EasyCap | null): Ease | null {
	if (hr === null || !cap) return null;
	const rounded = Math.round(hr);
	return { hr: rounded, cap: cap.bpm, agreed: cap.agreed, over: rounded > cap.bpm };
}

/** Average heart rate over several activities, by time. */
export function averageHr(activities: Pick<Activity, 'hr' | 'duration_s'>[]): number | null {
	const measured = activities.filter((a) => a.hr !== null);
	const seconds = measured.reduce((total, a) => total + a.duration_s, 0);
	return seconds ? measured.reduce((total, a) => total + a.hr! * a.duration_s, 0) / seconds : null;
}
