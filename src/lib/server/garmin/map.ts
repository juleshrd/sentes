/** Turns Garmin's JSON into rows of ours. Every field may be missing. */
import { t } from '../../i18n/index.js';
import type { Activity, Day } from '../../types.js';

type Json = Record<string, any>;
const n = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const int = (value: unknown): number | null => (n(value) === null ? null : Math.round(value as number));

/** Lists come bare, or wrapped in an object under one of these names. */
export function list(json: unknown, ...names: string[]): Json[] {
	if (Array.isArray(json)) return json.filter(Boolean);
	for (const name of names) {
		const inner = (json as Json | null)?.[name];
		if (Array.isArray(inner)) return inner.filter(Boolean);
	}
	return [];
}

type PartialDay = Partial<Day> & { date: string };

export const daySummary = (d: Json): PartialDay => ({
	date: d.calendarDate,
	steps: int(d.movement?.steps?.value),
	step_goal: int(d.movement?.steps?.goal),
	distance_m: int(d.movement?.steps?.distanceInMeters),
	rhr: int(d.heartRate?.restingValue),
	stress: int(d.stress?.avgLevel),
	battery_max: int(d.bodyBattery?.maxValue),
	battery_min: int(d.bodyBattery?.minValue)
});

/** Garmin's "local" timestamps are milliseconds whose UTC reading is the wall clock. */
const wallClock = (ms: unknown) => (n(ms) === null ? null : new Date(ms as number).toISOString().slice(11, 16));

export const sleep = (s: Json): PartialDay => ({
	date: s.calendarDate,
	sleep_s: int(s.sleepTimeSeconds),
	sleep_score: int(s.sleepScores?.overall?.value),
	deep_s: int(s.deepSleepSeconds),
	rem_s: int(s.remSleepSeconds),
	light_s: int(s.lightSleepSeconds),
	awake_s: int(s.awakeSleepSeconds),
	sleep_stress: n(s.avgSleepStress),
	bed: wallClock(s.sleepStartTimestampLocal),
	wake: wallClock(s.sleepEndTimestampLocal)
});

export const hrv = (h: Json): PartialDay => ({
	date: h.calendarDate,
	hrv: int(h.lastNightAvg),
	hrv_low: int(h.baseline?.balancedLow),
	hrv_high: int(h.baseline?.balancedUpper)
});

export const vo2max = (v: Json): PartialDay | null =>
	v.generic?.calendarDate ? { date: v.generic.calendarDate, vo2max: n(v.generic.vo2MaxPreciseValue) ?? n(v.generic.vo2MaxValue) } : null;

export function activity(a: Json): Activity | null {
	const start = typeof a.startTimeLocal === 'string' ? a.startTimeLocal.replace('T', ' ').slice(0, 16) : null;
	if (!a.activityId || !start || n(a.duration) === null) return null;
	return {
		id: `garmin-${a.activityId}`,
		source: 'garmin',
		source_id: String(a.activityId),
		date: start.slice(0, 10),
		start,
		name: String(a.activityName ?? t('Activité')),
		sport: String(a.activityType?.typeKey ?? a.activityType ?? 'other'),
		place: a.locationName ?? null,
		distance_m: n(a.distance) || null,
		duration_s: a.duration,
		moving_s: n(a.movingDuration),
		gain_m: n(a.elevationGain),
		loss_m: n(a.elevationLoss),
		hr: n(a.averageHR),
		hr_max: n(a.maxHR),
		speed: n(a.averageSpeed),
		gap_speed: n(a.avgGradeAdjustedSpeed),
		cadence: n(a.averageRunningCadenceInStepsPerMinute),
		power: n(a.avgPower),
		kcal: n(a.calories),
		te: n(a.aerobicTrainingEffect),
		te_anaerobic: n(a.anaerobicTrainingEffect),
		z1: n(a.hrTimeInZone_1),
		z2: n(a.hrTimeInZone_2),
		z3: n(a.hrTimeInZone_3),
		z4: n(a.hrTimeInZone_4),
		z5: n(a.hrTimeInZone_5)
	};
}
