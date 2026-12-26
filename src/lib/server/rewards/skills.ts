/**
 * What the race asks for, cut into skills, each with levels to pass. Every level comes from the
 * plan: a session that asks for more than any before it. Nothing is scored or made up.
 */
import { duration, metres, num, paceSeconds } from '../../format.js';
import { t, tn } from '../../i18n/index.js';
import type { Skill, SkillKey } from '../../rewards.js';
import type { Block, Fuel, Session } from '../../types.js';
import { GUT_OK } from '../nutrition.js';
import { isDone, isPaused, isPlanned, type Pause, type PlanEntry } from './entry.js';

export const SKILLS: SkillKey[] = ['endurance', 'fuel', 'climb', 'pace', 'strength'];
/** The smallest rise worth a level: minutes, g/h, climbs, minutes of effort, rounds. */
const RISE: Record<SkillKey, number> = { endurance: 5, fuel: 5, climb: 1, pace: 2, strength: 1 };
/** For someone who starts running, going from 3 to 5 minutes without walking is a level. */
const riseFrom = (key: SkillKey, before: number) => (key === 'endurance' ? Math.min(RISE.endurance, Math.max(1, before / 2)) : RISE[key]);
/** A session cut by less than this still did what was planned. */
const CLOSE = 0.9;
/** Rates are planned in steps of 10 g/h: being closer to this step than to the one below is enough. */
const FUEL_MARGIN = 5;

/** What a session asks of one skill, and what was reached once done: never more than planned. */
export interface Goal {
	skill: SkillKey;
	/** Levels only compare within a group: a strength circuit, for instance. */
	group: string;
	level: number;
	reached: number;
	label: string;
	unit: string;
}

const repsDone = (b: Block) => Math.min(b.reps!, b.done_reps ?? b.reps!);
/** Minutes of one repetition. By distance and without a pace, at five minutes per kilometre: it only ranks sessions. */
const minutesOf = (b: Block) => b.minutes ?? ((b.metres ?? 0) / 1000) * (b.pace ? paceSeconds(b.pace) / 60 : 5);
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

export function goalsOf(session: Pick<Session, 'type' | 'planned_min' | 'actual_min' | 'blocks'>, fuel: (Pick<Fuel, 'planned_gh' | 'gut' | 'symptoms'> & { gh: number | null }) | null): Goal[] {
	const goals: Goal[] = [];
	const { type, planned_min: planned, actual_min: actual, blocks } = session;
	/** The share of the session that was run. Without a watch, the runner's word is enough. */
	const share = planned && actual !== null ? (actual >= planned * CLOSE ? 1 : actual / planned) : 1;

	// Broken up by walking, what grows is the time run in one go. It then leads to whole runs, in the same column.
	const runWalk = blocks.filter((b) => b.kind === 'run_walk');
	const inOneGo = Math.max(0, ...runWalk.map((b) => b.minutes ?? 0));
	if (inOneGo) {
		goals.push({ skill: 'endurance', group: '', level: inOneGo, reached: Math.max(...runWalk.map((b) => (b.done_reps === 0 ? 0 : Math.min(b.minutes ?? 0, b.done_minutes ?? Infinity)))) * share, label: duration(inOneGo * 60), unit: t('sans marcher') });
	} else if (!runWalk.length && (type === 'Sortie longue' || type === 'EF') && planned) {
		goals.push({ skill: 'endurance', group: '', level: planned, reached: planned * share, label: duration(planned * 60), unit: '' });
	}
	if (fuel?.planned_gh) {
		const well = fuel.gut !== null && fuel.gut >= GUT_OK && !fuel.symptoms?.length && fuel.gh !== null && fuel.gh >= fuel.planned_gh - FUEL_MARGIN;
		goals.push({ skill: 'fuel', group: '', level: fuel.planned_gh, reached: well ? fuel.planned_gh : 0, label: `${fuel.planned_gh}`, unit: 'g/h' });
	}
	const climbs = blocks.filter((b) => b.kind === 'climbs' && b.reps);
	if (climbs.length) {
		const level = sum(climbs.map((b) => b.reps!));
		goals.push({ skill: 'climb', group: '', level, reached: Math.min(sum(climbs.map(repsDone)), level * share), label: `${level}`, unit: tn(level, 'montée', 'montées') });
	}
	const intervals = blocks.filter((b) => b.kind === 'interval' && ((b.minutes && (b.reps ?? 0) > 1) || b.metres));
	if (intervals.length) {
		const level = sum(intervals.map((b) => (b.reps ?? 1) * minutesOf(b)));
		const [only] = intervals;
		const byDistance = intervals.every((b) => b.metres) ? sum(intervals.map((b) => (b.reps ?? 1) * b.metres!)) : 0;
		const each = only.metres ? metres(only.metres) : only.minutes! < 1 ? `${Math.round(only.minutes! * 60)}\u00a0s` : duration(only.minutes! * 60);
		goals.push({
			skill: 'pace', group: '', level,
			reached: Math.min(sum(intervals.map((b) => (b.reps ? repsDone(b) : 1) * Math.min(minutesOf(b), b.done_minutes ?? minutesOf(b)))), level * share),
			label: intervals.length === 1 ? ((only.reps ?? 1) > 1 ? `${only.reps}\u00a0× ${each}` : each) : byDistance ? num(byDistance / 1000, byDistance % 1000 ? 1 : 0) : duration(level * 60),
			unit: intervals.length === 1 ? '' : byDistance ? 'km' : t('d’effort')
		});
	}
	for (const b of blocks) {
		if (b.kind !== 'strength' || !b.circuit || !b.reps) continue;
		goals.push({ skill: 'strength', group: b.circuit, level: b.reps, reached: repsDone(b), label: b.circuit, unit: tn(b.reps, '{n} tour', '{n} tours') });
	}
	return goals;
}

/**
 * Every skill as it stands on `date`, in the sessions of the current preparation. A level missed
 * waits for the next session that reaches it, and goes away when the plan has none.
 */
export function computeSkills(entries: PlanEntry[], pauses: Pause[], date: string): Skill[] {
	// Seen from a past day, what came later is still to do.
	const sessions = entries.filter(isPlanned).map((e) => (e.date > date ? { ...e, done: false } : e)).sort((a, b) => a.at.localeCompare(b.at));
	return SKILLS.flatMap((key) => {
		const highest = new Map<string, number>();
		const steps: Goal[] = [];
		for (const goal of sessions.flatMap((e) => e.goals).filter((g) => g.skill === key)) {
			const before = highest.get(goal.group);
			if (before !== undefined && goal.level < before + riseFrom(key, before)) continue;
			highest.set(goal.group, goal.level);
			steps.push(goal);
		}
		const reaching = (step: Goal, of: 'level' | 'reached') => (e: PlanEntry) =>
			e.goals.some((g) => g.skill === key && g.group === step.group && g[of] >= step.level);
		const levels = steps.flatMap((step) => {
			const passed = sessions.find((e) => isDone(e) && reaching(step, 'reached')(e));
			const next = passed ?? sessions.find((e) => !e.done && e.date >= date && reaching(step, 'level')(e));
			return next ? [{ id: `${step.group}:${step.level}`, label: step.label, unit: step.unit, passed: Boolean(passed), date: next.date, session: next.key }] : [];
		});
		if (!levels.length) return [];

		// Every session on the way counts, whatever it trains: the next level fills up with them.
		const next = levels.find((l) => !l.passed);
		const since = levels.filter((l) => l.passed).map((l) => l.date).sort().at(-1);
		const way = next ? sessions.filter((e) => (since === undefined || e.date > since) && e.date <= next.date
			&& (isDone(e) || e.date >= date || !isPaused(e.date, pauses))) : [];
		return [{ key, levels, passed: levels.filter((l) => l.passed).length, fill: way.length ? way.filter(isDone).length / way.length : 0 }];
	});
}
