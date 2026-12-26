import type { SessionType } from '../../types.js';
import type { Ease } from '../effort.js';
import type { Best } from '../recording.js';
import type { Goal } from './skills.js';

/** A planned session, done or not, or an outing that was not planned. */
export interface Entry {
	key: string;
	date: string;
	/** Sorts entries in the order they were done. */
	at: string;
	/** Null when it was not in the plan. */
	type: SessionType | null;
	strength: boolean;
	planned_min: number | null;
	done: boolean;
	minutes: number | null;
	km: number | null;
	gain_m: number | null;
	hr: number | null;
	/** Against the cap of easy runs. Null for the other sessions. */
	easy: Ease | null;
	/** Best times over the usual distances, set on hard sessions and races only: an easy run is no place for a record. */
	best: Best | null;
	/** On a treadmill the distance is only an estimate. */
	indoor: boolean;
	fuel: { planned_gh: number | null; gh: number | null; gut: number | null; symptoms: string[] | null } | null;
	/** What it asks of each skill. */
	goals: Goal[];
}

/** What levels, streak and week look at. */
export type PlanEntry = Pick<Entry, 'key' | 'date' | 'at' | 'type' | 'done' | 'minutes' | 'goals'>;

/** Illness or pain. `end` is null while it lasts. */
export interface Pause { start: string; end: string | null }

/** Going out is enough: how long is the plan's business. */
export const MIN_MINUTES = 10;
export const isDone = (e: Pick<Entry, 'type' | 'done' | 'minutes'>) => e.done && e.type !== 'Repos' && (e.minutes === null || e.minutes >= MIN_MINUTES);
export const isPlanned = (e: Pick<Entry, 'type'>) => e.type !== null && e.type !== 'Repos';
export const isPaused = (date: string, pauses: Pause[]) =>
	pauses.some((p) => p.start <= date && (p.end === null || date <= p.end));
