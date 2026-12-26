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
import { levelsInView, upcoming } from '#lib/rewards.js';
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

describe('quick read matches full read', () => {
	beforeEach(resetForTests);

	it('gives identical levels, streak, week and pending over several made-up years', () => {
		// Three years of plan, with a main race each spring and summer.
		for (let year = 0; year < 3; year++) {
			const base = on(year * 365);
			saveRace({ date: addDays(base, 120), name: `Printemps ${year}`, main: true });
			saveRace({ date: addDays(base, 240), name: `Été ${year}` });
			for (let week = 0; week < 52; week++) {
				WEEK.forEach((type, i) => {
					if (type === 'Repos') return;
					const date = addDays(base, week * 7 + i);
					const id = addSession({ date, type, title: type, planned_min: type === 'Sortie longue' ? 60 + week : 40 });
					// Most sessions done, a few missed (jokers), some shortened.
					if ((week * 7 + i + year) % 11 === 0) return;
					if ((week + i) % 7 === 0) activity({ id: `${year}-${week}-${i}`, date, duration_s: 1200 });
					else activity({ id: `${year}-${week}-${i}`, date });
					fillFromActivities(date);
					if ((week * 7 + i) % 13 === 0) logFeedback(getSession(id)!, { rating: 7 }, 'Claude');
				});
			}
		}
		// An illness that freezes the streak, reported afterwards.
		openIssue('illness', 'Grippe', on(200), on(210));
		// Outings outside the plan.
		activity({ id: 'extra-1', date: on(500), sport: 'running' });
		activity({ id: 'extra-2', date: on(700), sport: 'strength_training', distance_m: null, duration_s: 1800 });
		activity({ id: 'extra-3', date: on(900), sport: 'hiking', distance_m: 12000, duration_s: 14400 });

		const date = on(1000);
		const quick = readEntries(date, true);
		const full = readEntries(date, false);

		// Same entries, same order.
		expect(quick.entries.map((e) => e.key)).toEqual(full.entries.map((e) => e.key));
		// Every field that levels, streak, week count and the pending filter read is identical.
		for (const [i, q] of quick.entries.entries()) {
			const f = full.entries[i];
			expect(q.date).toBe(f.date);
			expect(q.at).toBe(f.at);
			expect(q.type).toBe(f.type);
			expect(q.done).toBe(f.done);
			expect(q.minutes).toBe(f.minutes);
			expect(q.goals).toEqual(f.goals);
			expect(q.activities.length).toBe(f.activities.length);
			expect(q.fuel).toEqual(f.fuel);
		}
		expect(quick.pauses).toEqual(full.pauses);

		// The computations that the Day screen does on the quick source give the same results.
		expect(computeStreak(quick.entries, quick.pauses, date)).toEqual(computeStreak(full.entries, full.pauses, date));
		expect(countWeek(quick.entries, quick.pauses, date, date)).toEqual(countWeek(full.entries, full.pauses, date, date));

		// rewardsOn (which reads quick) agrees with what the full source gives for streak and week.
		const result = rewardsOn(date);
		expect(result.streak).toEqual(computeStreak(full.entries, full.pauses, date));
		expect(result.count).toEqual(countWeek(full.entries, full.pauses, date, date));
	});

	it('still builds the full recap when a fresh session is pending', () => {
		const ids = WEEK.map((type, i) => type === 'Repos' ? 0 : addSession({ date: on(i), type, title: type, planned_min: 40 }));
		activity({ id: '1', date: on(1) });
		fillFromActivities(on(1));
		const { reward } = rewardsOn(on(1));
		expect(reward).toMatchObject({ key: `s${ids[1]}`, type: 'EF', km: 8, rated: false });
		expect(reward!.facts.length).toBeGreaterThan(0);
		expect(reward!.skills.length).toBeGreaterThan(0);
	});
});
