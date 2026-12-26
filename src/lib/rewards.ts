import type { Message } from './i18n/index.js';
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

/** Planned sessions of a week. */
export interface WeekCount {
	start: string;
	done: number;
	target: number;
	complete: boolean;
}

/** What a race asks for: lasting, eating, climbing, holding a pace, taking the load. */
export type SkillKey = 'endurance' | 'fuel' | 'climb' | 'pace' | 'strength';
export const SKILL_LABELS: Record<SkillKey, Message> = {
	endurance: 'Durer', fuel: 'Manger', climb: 'Grimper', pace: 'Tenir l’allure', strength: 'Encaisser'
};

export interface Level {
	id: string;
	label: string;
	unit: string;
	passed: boolean;
	/** When it was passed, or the next planned session that reaches it. */
	date: string;
	/** Key of that session: `s` and its id. */
	session: string;
	/** Passed by the session, or during the week, being shown. */
	fresh?: boolean;
}

export interface Skill {
	key: SkillKey;
	/** In the order of the plan. */
	levels: Level[];
	passed: number;
	/** From 0 to 1: the sessions done on the way to the next level. */
	fill: number;
}

export const levelText = (level: Pick<Level, 'label' | 'unit'>) => [level.label, level.unit].filter(Boolean).join('\u00a0');

/** More would be too small to read on a phone. */
const SHOWN = 5;
/** The part of a skill to draw, from the level before the first one still open, or just passed. */
export function levelsInView({ levels }: Skill) {
	const open = levels.findIndex((l) => l.fresh || !l.passed);
	const from = Math.max(0, Math.min((open < 0 ? levels.length : open) - 1, levels.length - SHOWN));
	return { levels: levels.slice(from, from + SHOWN), above: Math.max(0, levels.length - from - SHOWN) };
}

/** The next level of each skill, the soonest first. */
export const upcoming = (skills: Skill[]) =>
	skills.flatMap((skill) => {
		const level = skill.levels.find((l) => !l.passed);
		return level ? [{ skill: skill.key, ...level }] : [];
	}).sort((a, b) => a.date.localeCompare(b.date));

export type FactKind =
	| 'record' | 'fuel' | 'summit' | 'longest' | 'strength-weeks' | 'easy' | 'easier' | 'climb'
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
	/** The levels just after this session, those it passed marked `fresh`. Empty when it was not in the plan. */
	skills: Skill[];
	/** How full the next level of each skill was just before. */
	before: Partial<Record<SkillKey, number>>;
	week: WeekCount;
	streak: Streak | null;
	facts: Fact[];
	/** Neutral advice, never shown as a reward or a penalty. */
	tip: string | null;
	race: { name: string; in_days: number } | null;
}
