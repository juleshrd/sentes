/** The time the runner aims to get up. It moves in steps, each valid until the next one starts. */
import { addDays, isWeekend, today } from '../dates.js';
import type { WakeStep } from '../types.js';
import { all, get, run, transaction, upsert } from './db.js';

export const listWakeSteps = () => all<WakeStep>('select * from wake_step order by start');

/** Replaces every step from the earliest one given. The ones before stay, so past days keep their target. */
export function saveWakeSteps(steps: { start: string; wake?: string | null; weekend?: string | null }[]) {
	if (!steps.length) return;
	const first = steps.map((s) => s.start).sort()[0];
	transaction(() => {
		run('delete from wake_step where start >= ?', first);
		for (const { start, wake, weekend } of steps) upsert('wake_step', 'start', { start, wake: wake ?? null, weekend: weekend ?? null });
	});
}

export function wakeTarget(date: string, steps = listWakeSteps()): string | null {
	const step = steps.findLast((s) => s.start <= date);
	return (step && isWeekend(date) && step.weekend) || step?.wake || null;
}

const MORNING_NIGHTS = 14;
const AFTER_WAKING = 45;

/** When to send the morning word: a while after the usual wake-up, so that the watch has had time to send the night. */
export function morningTime(): string {
	const minutes = all<{ wake: string }>('select wake from day where wake is not null and date > ?', addDays(today(), -MORNING_NIGHTS))
		.map(({ wake }) => Number(wake.slice(0, 2)) * 60 + Number(wake.slice(3, 5)))
		.sort((a, b) => a - b);
	if (!minutes.length) return '08:00';
	const time = Math.min(23 * 60 + 45, Math.ceil((minutes[Math.floor(minutes.length / 2)] + AFTER_WAKING) / 15) * 15);
	return `${String(Math.floor(time / 60)).padStart(2, '0')}:${String(time % 60).padStart(2, '0')}`;
}

/** The latest morning word and who wrote it: a recent one often means a daily task already runs. */
export const lastBrief = () =>
	get<{ date: string; by: string | null }>('select date, brief_by as "by" from day where brief is not null order by date desc limit 1');
