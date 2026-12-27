import { easeOf } from '#lib/server/effort.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays } from '#lib/dates.js';
import { resetForTests } from '#lib/server/db.js';
import { openIssue } from '#lib/server/issues.js';
import { saveFuel } from '#lib/server/nutrition.js';
import { addSession } from '#lib/server/plan.js';
import { saveRace } from '#lib/server/races.js';
import { markSeen, progressOn, readEntries, rewardFor, rewardsOn, weekToShare } from '#lib/server/rewards/index.js';
import type { Entry } from '#lib/server/rewards/entry.js';
import { pickFacts, pickTip, summitPassed } from '#lib/server/rewards/facts.js';
import { computeSkills, goalsOf } from '#lib/server/rewards/skills.js';
import { computeStreak } from '#lib/server/rewards/streak.js';
import { countWeek } from '#lib/server/rewards/week.js';
import { levelsInView, levelText, upcoming } from '#lib/rewards.js';
import { fillFromActivities, getSession, logFeedback } from '#lib/server/sessions.js';
import type { Block, SessionType } from '#lib/types.js';
import { activity } from './helpers.js';

const CAP = { bpm: 140, agreed: true };

const MONDAY = '2027-01-04';
const on = (offset: number) => addDays(MONDAY, offset);
const WEEK: SessionType[] = ['Repos', 'EF', 'Renfo', 'EF', 'Repos', 'Sortie longue', 'EF'];

const entry = (date: string, type: SessionType | null, over: Partial<Entry> = {}): Entry => ({
	key: `s${date}${type}`, date, at: `${date} 08:00`, type, strength: type === 'Renfo', planned_min: type && type !== 'Repos' ? 40 : null,
	done: type !== 'Repos', minutes: type === 'Repos' ? null : 40, km: type === 'Renfo' || type === 'Repos' ? null : 6, gain_m: null, best: null, hr: null,
	easy: null, indoor: false, fuel: null, goals: [], ...over
});
/** Every session done, except on the given days. */
const season = (weeks: number, missed: number[] = []) =>
	Array.from({ length: weeks * 7 }, (_, i) => entry(on(i), WEEK[i % 7], missed.includes(i) ? { done: false, minutes: null } : {}));

describe('streak', () => {
	it('counts planned rest, and reaches a milestone after a full week', () => {
		expect(computeStreak(season(1), [], on(6))).toMatchObject({ count: 7, milestone: 7, next: 14, jokers: 2 });
	});
	it('does not judge today before it is over', () => {
		const s = computeStreak(season(1, [6]), [], on(6))!;
		expect(s.count).toBe(6);
		expect(s.days.at(-1)!.status).toBe('pending');
	});
	it('covers two missed days a month, then restarts and keeps the best', () => {
		expect(computeStreak(season(2, [1, 2]), [], on(7))).toMatchObject({ count: 6, jokers: 0 });
		expect(computeStreak(season(2, [1, 2, 8]), [], on(9))).toMatchObject({ count: 1, best: 6 });
		expect(computeStreak(season(5, [1, 2]), [], '2027-02-01')!.jokers).toBe(2);
	});
	it('freezes during an illness, even one reported afterwards', () => {
		const sick = season(3, [8, 9, 10, 12, 13]);
		expect(computeStreak(sick, [], on(14))!.count).toBe(1);
		expect(computeStreak(sick, [{ start: on(8), end: on(13) }], on(14))).toMatchObject({ count: 9, jokers: 2 });
	});
	it('is kept by a shortened session, not by two minutes of watch', () => {
		const first = (minutes: number) => [entry(on(1), 'EF', { minutes }), entry(on(2), 'EF')];
		expect(computeStreak(first(12), [], on(1))!.count).toBe(1);
		expect(computeStreak(first(2), [], on(1))!.count).toBe(0);
	});
	it('stops growing when the plan ends, and needs one', () => {
		expect(computeStreak(season(1), [], on(30))!.count).toBe(7);
		expect(computeStreak([entry(on(1), null)], [], on(2))).toBeNull();
	});
});

describe('week', () => {
	it('counts one per session, strength work included', () => {
		expect(countWeek(season(1), [], MONDAY, on(6))).toMatchObject({ done: 5, target: 5, complete: true });
	});
	it('excuses what an illness made impossible, not what is still ahead', () => {
		const pauses = [{ start: on(3), end: null }];
		expect(countWeek(season(1, [3, 5, 6]), pauses, MONDAY, on(4))).toMatchObject({ target: 4, complete: false });
		expect(countWeek(season(1, [3, 5, 6]), pauses, MONDAY, on(7))).toMatchObject({ target: 2, complete: true });
	});
});

describe('levels', () => {
	const session = (type: SessionType, planned_min: number, actual_min: number | null = null, blocks: Block[] = []) => ({ type, planned_min, actual_min, blocks });
	/** A long run of the plan, done in `actual` minutes, or still to do. */
	const long = (day: number, planned: number, actual?: number) =>
		entry(on(day), 'Sortie longue', { done: actual !== undefined, minutes: actual ?? null, goals: goalsOf(session('Sortie longue', planned, actual ?? null), null) });
	const endurance = (entries: Entry[], date: string, pauses: Parameters<typeof computeSkills>[1] = []) => computeSkills(entries, pauses, date)[0];

	it('come from the plan: only a session asking for more than before adds one', () => {
		const skill = endurance([long(0, 60, 62), long(7, 80), long(14, 70), long(21, 100)], on(1));
		expect(skill.levels.map((l) => [l.label, l.passed])).toEqual([['1\u00a0h\u00a000', true], ['1\u00a0h\u00a020', false], ['1\u00a0h\u00a040', false]]);
	});
	it('are never skipped by doing more than planned', () => {
		expect(endurance([long(0, 60, 180), long(7, 80), long(14, 100)], on(1)).passed).toBe(1);
	});
	it('accept a slightly shorter session, not one cut in half', () => {
		expect(endurance([long(0, 60, 55), long(7, 80)], on(1)).passed).toBe(1);
		expect(endurance([long(0, 60, 30), long(7, 80)], on(1)).passed).toBe(0);
	});
	it('missed, wait for the next session that reaches them, or go away', () => {
		const missed = endurance([long(0, 60, 60), long(7, 80), long(14, 90)], on(8));
		expect(missed.levels[1]).toMatchObject({ passed: false, date: on(14) });
		expect(endurance([long(0, 60, 60), long(7, 80)], on(8)).levels).toHaveLength(1);
	});
	it('never go down, and fill up with every session on the way', () => {
		const plan = (done: number) => [long(0, 60, 60), ...[1, 2, 3].map((i) => entry(on(i), 'Renfo', { done: i <= done })), long(5, 80)];
		expect(endurance(plan(0), on(1)).fill).toBe(0);
		expect(endurance(plan(3), on(3))).toMatchObject({ passed: 1, fill: 0.75 });
	});
	it('do not hold an illness against the runner', () => {
		const plan = [long(0, 60, 60), entry(on(1), 'EF'), entry(on(2), 'EF', { done: false }), long(5, 80)];
		expect(endurance(plan, on(3)).fill).toBeCloseTo(1 / 3);
		expect(endurance(plan, on(3), [{ start: on(2), end: on(2) }]).fill).toBe(0.5);
	});
	it('for fuel, need the gut to agree', () => {
		const fuel = { planned_gh: 40, gh: 38, gut: 8, symptoms: [] as string[] };
		const reached = (over = {}) => goalsOf(session('Course', 90, 90), { ...fuel, ...over })[0].reached;
		expect(reached()).toBe(40);
		expect(reached({ gh: 30 })).toBe(0);
		expect(reached({ gut: 5 })).toBe(0);
		expect(reached({ symptoms: ['nausée'] })).toBe(0);
	});
	it('for a beginner, follow the minutes run without walking, up to a whole run', () => {
		const runWalk = (day: number, minutes: number, done = false, over: Partial<Block> = {}) => entry(on(day), 'EF', {
			done, minutes: done ? 34 : null, goals: goalsOf(session('EF', 34, done ? 34 : null, [{ kind: 'run_walk', label: '', reps: 5, minutes, rest_min: 2, ...over }]), null)
		});
		const whole = entry(on(12), 'EF', { done: false, minutes: null, goals: goalsOf(session('EF', 30), null) });
		const plan = [runWalk(0, 1, true), runWalk(2, 2, true), runWalk(4, 3, true), runWalk(6, 5), runWalk(8, 8), runWalk(9, 3), runWalk(10, 10), whole];
		const skills = computeSkills(plan, [], on(5));
		expect(skills).toHaveLength(1);
		expect(skills[0].levels.map((l) => [levelText(l), l.passed])).toEqual([
			['1\u00a0min\u00a0sans marcher', true], ['2\u00a0min\u00a0sans marcher', true], ['3\u00a0min\u00a0sans marcher', true],
			['5\u00a0min\u00a0sans marcher', false], ['8\u00a0min\u00a0sans marcher', false], ['30\u00a0min', false]
		]);
		expect(runWalk(0, 5, true, { done_minutes: 3 }).goals[0]).toMatchObject({ level: 5, reached: 3 });
		expect(runWalk(0, 5, true, { done_reps: 0 }).goals[0].reached).toBe(0);
	});
	it('read climbs, intervals and strength rounds from the blocks', () => {
		const stairs = goalsOf(session('Escaliers', 55, null, [{ kind: 'climbs', label: '', reps: 4 }, { kind: 'climbs', label: '', reps: 6 }]), null);
		expect(stairs).toMatchObject([{ skill: 'climb', level: 10, reached: 10 }]);
		const fast = goalsOf(session('Qualité', 60, null, [{ kind: 'interval', label: '', reps: 5, minutes: 4, done_reps: 3 }]), null);
		expect(fast).toMatchObject([{ skill: 'pace', level: 20, reached: 12, label: '5\u00a0× 4\u00a0min' }]);
		// A free fartlek has no repetitions to compare.
		expect(goalsOf(session('Qualité', 40, null, [{ kind: 'interval', label: '', minutes: 30 }]), null)).toEqual([]);
		const core = (circuit: string, reps: number, done_reps?: number) => goalsOf(session('Renfo', 25, null, [{ kind: 'strength', label: '', circuit, reps, done_reps }]), null);
		const plan = [core('A', 2), core('A', 3, 2), core('B', 3)].map((goals, i) => entry(on(i), 'Renfo', { goals }));
		expect(computeSkills(plan, [], on(1))[0].levels.map((l) => [l.label, l.unit, l.passed])).toEqual([['A', '2 tours', true], ['B', '3 tours', false]]);
	});
	it('show the one just passed and what comes next', () => {
		const levels = Array.from({ length: 9 }, (_, i) => ({ id: `${i}`, label: `${i}`, unit: '', passed: i < 6, date: on(i), session: `s${i}` }));
		const skill = { key: 'endurance' as const, levels, passed: 6, fill: 0 };
		expect(levelsInView(skill)).toMatchObject({ above: 0, levels: [{ id: '4' }, { id: '5' }, { id: '6' }, { id: '7' }, { id: '8' }] });
		expect(upcoming([skill])).toMatchObject([{ skill: 'endurance', id: '6' }]);
	});
});

describe('facts', () => {
	const kinds = (e: Entry, before = season(1), last: Parameters<typeof pickFacts>[2] = []) => pickFacts(e, before, last).map((f) => f.kind);
	const later = on(8);

	it('validates a nutrition level only when the gut agreed', () => {
		const fuel = { planned_gh: 40, gh: 42, gut: 8, symptoms: [] as string[] };
		expect(kinds(entry(later, 'Sortie longue', { fuel }))[0]).toBe('fuel');
		expect(kinds(entry(later, 'Sortie longue', { fuel: { ...fuel, symptoms: ['nausée'] } }))).not.toContain('fuel');
		expect(kinds(entry(later, 'Sortie longue', { fuel: { ...fuel, gut: 5 } }))).not.toContain('fuel');
	});
	it('celebrates easy running, and only advises when it was too hard', () => {
		const easy = entry(later, 'EF', { easy: easeOf(132, CAP) });
		expect(kinds(easy)[0]).toBe('easy');
		expect(pickTip(easy)).toBeNull();
		const hard = entry(later, 'EF', { easy: easeOf(150, CAP) });
		expect(kinds(hard)).not.toContain('easy');
		expect(pickTip(hard)).toContain('ralentis');
		// The watch's own zone 2 is no reason to slow down.
		const unsure = pickTip(entry(later, 'EF', { easy: easeOf(150, { ...CAP, agreed: false }) }));
		expect(unsure).toContain('assistant');
		expect(unsure).not.toContain('ralentis');
	});
	it('does not celebrate a record that went far past the plan', () => {
		expect(kinds(entry(later, 'EF', { minutes: 44, gain_m: 300 }))).toEqual(expect.arrayContaining(['longest', 'climb']));
		const beyond = kinds(entry(later, 'EF', { minutes: 90, gain_m: 300 }));
		expect(beyond).not.toContain('longest');
		expect(beyond).not.toContain('climb');
	});
	it('compares easy running only with recent sessions of the same type', () => {
		const history = [170, 144, 142, 140, 138].map((hr, i) => entry(on(i), 'EF', { easy: easeOf(hr, CAP) }));
		history.push(entry(on(6), 'Sortie longue', { easy: easeOf(180, CAP) }));
		const facts = pickFacts(entry(later, 'EF', { easy: easeOf(135, CAP) }), history);
		expect(facts.find(f => f.kind === 'easy')?.detail).toContain('141 bpm en moyenne sur tes 4');
	});
	it('changes from one session to the next', () => {
		const easy = entry(later, 'EF', { easy: easeOf(132, CAP) });
		expect(kinds(easy, season(1), ['easy'])[0]).not.toBe('easy');
	});
	it('counts weeks of strength work in a row', () => {
		const facts = pickFacts(entry(on(16), 'Renfo'), season(2));
		expect(facts[0]).toMatchObject({ kind: 'strength-weeks', value: '3 semaines' });
	});
	it('always has something to say', () => {
		expect(kinds(entry(MONDAY, 'EF', { minutes: null, km: null }), [])).toEqual(['count']);
	});
	it('passes a summit once', () => {
		expect(summitPassed(1900, 1915)).toBe('Mont Ventoux');
		expect(summitPassed(1915, 2000)).toBeNull();
		expect(summitPassed(17_000, 17_700)).toBe('2 fois l’Everest');
	});
});

describe('rewards from the log', () => {
	beforeEach(() => resetForTests());
	const plan = () => WEEK.map((type, i) => addSession({ date: on(i), type, title: type, planned_min: type === 'Repos' ? undefined : 40 }));

	it('offers a session synced from the watch once', () => {
		const ids = plan();
		activity({ id: '1', date: on(1) });
		fillFromActivities(on(1));
		const { reward, count, skills } = rewardsOn(on(1));
		expect(reward).toMatchObject({ key: `s${ids[1]}`, type: 'EF', km: 8, rated: false, week: { done: 1, target: 5 } });
		expect(reward!.skills[0].levels[0]).toMatchObject({ passed: true, fresh: true });
		expect(skills[0].passed).toBe(1);
		expect(count).toMatchObject({ done: 1, target: 5 });
		markSeen(reward!.key, ['count']);
		expect(rewardsOn(on(1)).reward).toBeNull();
		expect(rewardFor(reward!.key, on(1))).not.toBeNull();
	});
	it('works for a session told to the assistant, without a watch', () => {
		const ids = plan();
		logFeedback(getSession(ids[2])!, { rating: 7 }, 'Claude');
		expect(rewardsOn(on(2)).reward).toMatchObject({ type: 'Renfo', rated: true, minutes: null });
	});
	it('shows a run and strength work of the same day in the order they were done', () => {
		addSession({ date: MONDAY, type: 'Renfo', title: 'Renfo', planned_min: 20 });
		addSession({ date: MONDAY, type: 'EF', title: 'EF', planned_min: 45 });
		activity({ id: '1', date: MONDAY });
		activity({ id: '2', date: MONDAY, start: `${MONDAY} 12:00`, sport: 'strength_training', distance_m: null, duration_s: 1200 });
		fillFromActivities(MONDAY);
		const first = rewardsOn(MONDAY).reward!;
		expect(first).toMatchObject({ type: 'EF', week: { done: 1, complete: false } });
		markSeen(first.key, []);
		expect(rewardsOn(MONDAY).reward).toMatchObject({ type: 'Renfo', week: { complete: true } });
	});
	it('gives an unplanned run its facts, but no level', () => {
		plan();
		activity({ id: '1', date: MONDAY });
		const { reward } = rewardsOn(MONDAY);
		expect(reward).toMatchObject({ key: 'a1', type: null, skills: [], before: {} });
		expect(reward!.facts.length).toBeGreaterThan(0);
	});
	it('reads pauses from pain and illness, and fuel from the test', () => {
		const ids = plan();
		openIssue('illness', 'Grippe', on(1), on(3));
		activity({ id: '1', date: on(5), duration_s: 2400 });
		fillFromActivities(on(5));
		saveFuel(ids[5], { planned_gh: 30, carbs_g: 25, gut: 8 });
		const { reward, streak } = rewardsOn(on(5));
		expect(streak).toMatchObject({ count: 3, jokers: 2 });
		expect(reward!.facts[0].kind).toBe('fuel');
	});
	it('opens the latest day first when a sync brings in several days', () => {
		const ids = plan();
		for (const i of [1, 3]) logFeedback(getSession(ids[i])!, { rating: 7 }, 'Claude');
		expect(rewardsOn(on(3)).reward?.date).toBe(on(3));
		markSeen(`s${ids[3]}`, []);
		expect(rewardsOn(on(3)).reward?.date).toBe(on(1));
	});
	it('leaves old sessions alone', () => {
		plan();
		activity({ id: '1', date: on(1) });
		fillFromActivities(on(1));
		expect(rewardsOn(on(6)).reward).toBeNull();
	});
	it('is quiet on an empty log', () => {
		expect(rewardsOn(MONDAY)).toMatchObject({ reward: null, streak: null, skills: [], count: { target: 0 } });
	});
});

describe('levels from the log', () => {
	beforeEach(resetForTests);
	const long = (day: number, minutes: number) => addSession({ date: on(day), type: 'Sortie longue', title: 'Longue', planned_min: minutes });

	it('mark what a session passed, once, even seen again later', () => {
		const ids = [long(0, 60), long(7, 80), long(14, 100)];
		for (const id of ids.slice(0, 2)) logFeedback(getSession(id)!, { rating: 7 }, 'Claude');
		const fresh = (id: number, day: number) => rewardFor(`s${id}`, on(day))!.skills[0].levels.map((l) => [l.passed, l.fresh]);
		expect(fresh(ids[0], 0)).toEqual([[true, true], [false, false], [false, false]]);
		expect(fresh(ids[1], 7)).toEqual([[true, false], [true, true], [false, false]]);
	});
	it('stop at the main race, and start again after it', () => {
		const id = long(0, 60);
		saveRace({ date: on(6), name: 'Le tour du lac', main: true });
		long(14, 40);
		logFeedback(getSession(id)!, { rating: 7 }, 'Claude');
		expect(progressOn(on(1)).skills[0].levels.map((l) => l.date)).toEqual([on(0)]);
		expect(progressOn(on(8)).skills[0]).toMatchObject({ passed: 0, levels: [{ date: on(14) }] });
	});
	it('can be shared by week, once a session is done', () => {
		vi.useFakeTimers({ now: new Date(`${on(3)}T12:00:00Z`), toFake: ['Date'] });
		const id = long(0, 60);
		long(7, 80);
		expect(weekToShare(on(0))).toBeNull();
		logFeedback(getSession(id)!, { rating: 7 }, 'Claude');
		expect(weekToShare(on(3))).toMatchObject({ start: MONDAY, total: { sessions: 1 }, skills: [{ passed: 1, levels: [{ fresh: true }, { fresh: false }] }] });
		vi.useRealTimers();
	});
});

describe('Today, which reads less than the recap', () => {
	beforeEach(resetForTests);

	/** Three years of plan, two races a year, and what goes with it: missed days, short ones, two sessions a day, illness, outings. */
	function years() {
		activity({ id: 'before', date: on(-20) });
		for (let day = 0; day < 3 * 364; day++) {
			const date = on(day), type = WEEK[day % 7], week = Math.floor(day / 7) % 26;
			if (day % 182 === 170) {
				saveRace({ date, name: `Course ${day}`, main: true });
				addSession({ date, type: 'Course', title: 'Course', planned_min: 240 });
			} else if (type === 'Renfo') {
				addSession({ date, type, title: type, planned_min: 30, blocks: [{ kind: 'strength', label: 'A', circuit: 'A', reps: 2 + Math.floor(week / 9) }] as Block[] });
			} else {
				const blocks = day % 21 === 1 ? [{ kind: 'interval', label: 'Seuil', reps: 3 + (week % 6), minutes: 4 }] : [];
				addSession({ date, type: blocks.length ? 'Qualité' : type, title: type, planned_min: type === 'Repos' ? undefined : type === 'Sortie longue' ? 60 + week * 3 : 40, blocks: blocks as Block[] });
			}
			if (day % 45 === 3) addSession({ date, type: 'Renfo', title: 'En plus', planned_min: 20 });
			if (day % 35 === 4) activity({ id: `ride${day}`, date, sport: 'cycling', duration_s: day % 2 ? 300 : 5400 });
			if (type === 'Repos' || day % 17 === 5 || (day > 400 && day < 412)) continue;
			activity({ id: `run${day}`, date, sport: type === 'Renfo' ? 'strength_training' : 'running', duration_s: day % 23 === 0 ? 400 : 3600 + (week * 180), distance_m: 7000 + day });
			fillFromActivities(date);
		}
		saveRace({ date: on(3 * 364 + 90), name: 'Prochaine', main: true });
		openIssue('illness', 'Grippe', on(401), on(410));
		openIssue('pain', 'Genou', on(700), on(702));
	}
	/** What the whole history gives. */
	function whole(date: string) {
		const { entries, pauses } = readEntries(date);
		return { skills: progressOn(date).skills, count: countWeek(entries, pauses, date, date), streak: computeStreak(entries, pauses, date) };
	}

	it('gives the levels, the week, the streak and the recap of the whole history', () => {
		years();
		const dates = [0, 6, 169, 170, 171, 173, 200, 352, 353, 405, 411, 413, 701, 900, 1090, 1091, 1095].map(on);
		for (const date of dates) {
			const { reward, ...shown } = rewardsOn(date);
			expect(shown, date).toEqual(whole(date));
			if (reward) expect(reward, date).toEqual(rewardFor(reward.key, date));
		}
		// The cases above are not empty ones.
		const last = rewardsOn(on(1091));
		expect(last.streak!.best).toBeGreaterThan(last.streak!.count);
		expect(last.skills.map((s) => s.key)).toEqual(expect.arrayContaining(['endurance', 'strength', 'pace']));
		expect(last.reward).not.toBeNull();
	});

	it('drops the history and reward caches when the database is replaced', () => {
		activity({ id: 'a', date: on(0) });
		expect(rewardsOn(on(1)).reward?.key).toBe('aa');
		expect(readEntries(on(1)).entries).toHaveLength(1);
		resetForTests();
		expect(rewardsOn(on(1)).reward).toBeNull();
		expect(readEntries(on(1)).entries).toHaveLength(0);
	});

	it('gives the same without a plan, and with outings alone', () => {
		activity({ id: 'a', date: on(0) });
		const { reward, ...shown } = rewardsOn(on(1));
		expect(shown).toEqual(whole(on(1)));
		expect(reward).toEqual(rewardFor('aa', on(1)));
	});
});
