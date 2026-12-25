import type { SessionType } from './types.js';

/**
 * done: went out. rest: nothing planned. paused: ill or in pain. joker: missed, covered.
 * missed: no joker left. pending: today, not done yet.
 */
export type DayStatus = 'done' | 'rest' | 'paused' | 'joker' | 'missed' | 'pending';

export interface Streak {
	count: number;
	best: number;
	jokers: number;
	/** The next milestone. */
	next: number;
	/** Set when `count` lands exactly on a milestone. */
	milestone: number | null;
	/** The last seven days, oldest first. */
	days: { date: string; status: DayStatus }[];
}

export interface Stone {
	key: string;
	type: SessionType;
	/** 0 to 1. Grows with the time planned, never with time added on top. */
	size: number;
}

/** A week's sessions, as a pile of stones. */
export interface Cairn {
	start: string;
	stones: Stone[];
	target: number;
	complete: boolean;
}

export type FactKind =
	| 'fuel' | 'summit' | 'longest' | 'strength-weeks' | 'easy' | 'easier' | 'climb'
	| 'efficiency' | 'distance' | 'on-plan' | 'strength' | 'ascent' | 'count';

export interface Fact {
	kind: FactKind;
	value: string;
	title: string;
	detail: string;
}

/** Everything the end-of-session screen shows. */
export interface Reward {
	key: string;
	date: string;
	title: string;
	coach: string | null;
	sessionId: number | null;
	/** The recording to share, when there is one. */
	activityId: string | null;
	raceReplay: {
		/** A projected thumbnail in a 160 × 110 viewBox. */
		path: string | null;
		summit: [number, number] | null;
		finish: [number, number] | null;
		highlights: { label: string; value: string; detail: string }[];
	} | null;
	/** Null when it was not in the plan. */
	type: SessionType | null;
	minutes: number | null;
	km: number | null;
	gain_m: number | null;
	hr: number | null;
	/** Elevations along the way, evenly spaced. */
	profile: number[] | null;
	rated: boolean;
	stone: Stone | null;
	cairn: Cairn;
	/** True when this session laid the last stone of the week. */
	completed: boolean;
	streak: Streak | null;
	facts: Fact[];
	/** Neutral advice, never shown as a reward or a penalty. */
	tip: string | null;
	path: { weeks: { start: string; complete: boolean }[]; race: { name: string; in_days: number } | null };
}
