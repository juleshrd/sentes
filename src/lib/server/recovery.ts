/**
 * The recovery score. The API gives neither Training Readiness nor a recovery
 * figure, so this compares last night with the runner's own previous 30 days:
 * HRV 40 %, sleep score 35 %, resting heart rate 25 %. An average night scores 65.
 */
import { t } from '../i18n/index.js';
import { addDays } from '../dates.js';
import type { Day } from '../types.js';
import { all } from './db.js';

const WINDOW_DAYS = 30;
const MIN_NIGHTS = 7;
const WEIGHTS = { hrv: 0.4, sleep: 0.35, rhr: 0.25 };

export interface RecoveryPart { key: keyof typeof WEIGHTS; value: number; score: number; weight: number; mean: number | null }
export interface Recovery { score: number; label: string; parts: RecoveryPart[] }

export function label(score: number): string {
	return score >= 80 ? t('Très bonne') : score >= 60 ? t('Correcte') : score >= 40 ? t('Moyenne') : t('Basse');
}

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

/** 65 at the mean, 20 points per standard deviation. `floor` keeps very steady series from overreacting. */
function against(value: number, history: number[], direction: 1 | -1, floor: number) {
	if (history.length < MIN_NIGHTS) return null;
	const m = mean(history);
	const deviation = Math.max(floor, Math.sqrt(mean(history.map((h) => (h - m) ** 2))));
	return Math.max(0, Math.min(100, Math.round(65 + (20 * direction * (value - m)) / deviation)));
}

export function computeRecovery(day: Day | undefined, previous: Day[]): Recovery | null {
	if (!day || (day.hrv === null && day.sleep_score === null)) return null;
	const history = (key: 'hrv' | 'rhr') => previous.flatMap((d) => d[key] ?? []);
	const parts: RecoveryPart[] = [];
	const add = (key: RecoveryPart['key'], value: number | null, score: number | null, average: number | null) => {
		if (value !== null && score !== null) parts.push({ key, value, score, weight: WEIGHTS[key], mean: average });
	};
	const hrvs = history('hrv'), rates = history('rhr');
	// HRV is skewed: its logarithm is what varies evenly from night to night.
	add('hrv', day.hrv, day.hrv && against(Math.log(day.hrv), hrvs.map(Math.log), 1, 0.08), hrvs.length ? Math.round(mean(hrvs)) : null);
	add('sleep', day.sleep_score, day.sleep_score, null);
	add('rhr', day.rhr, day.rhr && against(day.rhr, rates, -1, 1.5), rates.length ? Math.round(mean(rates)) : null);
	const total = parts.reduce((sum, p) => sum + p.weight, 0);
	// One signal alone is not a score.
	if (parts.length < 2) return null;
	const score = Math.round(parts.reduce((sum, p) => sum + p.score * p.weight, 0) / total);
	return { score, label: label(score), parts };
}

export const daysBetweenDates = (from: string, to: string) =>
	all<Day>('select * from day where date between ? and ? order by date', from, to);

export function recoveryOn(date: string): Recovery | null {
	const days = daysBetweenDates(addDays(date, -WINDOW_DAYS), date);
	return computeRecovery(days.find((d) => d.date === date), days.filter((d) => d.date < date));
}
