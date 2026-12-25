import { beforeEach, describe, expect, it } from 'vitest';
import { addDays } from '#lib/dates.js';
import { resetForTests } from '#lib/server/db.js';
import { openIssue } from '#lib/server/issues.js';
import { saveFuel } from '#lib/server/nutrition.js';
import { addSession, saveWeek } from '#lib/server/plan.js';
import { saveRace } from '#lib/server/races.js';
import { collectionOn, markSeen, rewardFor, rewardsOn } from '#lib/server/rewards/index.js';
import { computeCairn } from '#lib/server/rewards/cairn.js';
import type { Entry } from '#lib/server/rewards/entry.js';
import { pickFacts, pickTip, summitPassed } from '#lib/server/rewards/facts.js';
import { computeStreak } from '#lib/server/rewards/streak.js';
import { fillFromActivities, getSession, logFeedback } from '#lib/server/sessions.js';
import type { SessionType } from '#lib/types.js';
import { activity } from './helpers.js';

const MONDAY = '2027-01-04';
const on = (offset: number) => addDays(MONDAY, offset);
const WEEK: SessionType[] = ['Repos', 'EF', 'Renfo', 'EF', 'Repos', 'Sortie longue', 'EF'];

const entry = (date: string, type: SessionType | null, over: Partial<Entry> = {}): Entry => ({
	key: `s${date}${type}`, date, at: `${date} 08:00`, type, strength: type === 'Renfo', planned_min: type && type !== 'Repos' ? 40 : null,
	done: type !== 'Repos', minutes: type === 'Repos' ? null : 40, km: type === 'Renfo' || type === 'Repos' ? null : 6, gain_m: null, hr: null,
	easy_share: null, indoor: false, fuel: null, ...over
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

describe('cairn', () => {
	it('takes one stone per session, strength work included', () => {
		expect(computeCairn(season(1), [], MONDAY, on(6))).toMatchObject({ target: 5, complete: true });
	});
	it('excuses what an illness made impossible, not what is still ahead', () => {
		const pauses = [{ start: on(3), end: null }];
		expect(computeCairn(season(1, [3, 5, 6]), pauses, MONDAY, on(4))).toMatchObject({ target: 4, complete: false });
		expect(computeCairn(season(1, [3, 5, 6]), pauses, MONDAY, on(7))).toMatchObject({ target: 2, complete: true });
	});
	it('gives no bigger stone for running longer than planned', () => {
		const size = (minutes: number) => computeCairn([entry(MONDAY, 'EF', { minutes })], [], MONDAY, MONDAY).stones[0].size;
		expect(size(90)).toBe(size(40));
		expect(size(20)).toBeLessThan(size(40));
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
		const easy = entry(later, 'EF', { easy_share: 88 });
		expect(kinds(easy)[0]).toBe('easy');
		expect(pickTip(easy)).toBeNull();
		const hard = entry(later, 'EF', { easy_share: 8 });
		expect(kinds(hard)).not.toContain('easy');
		expect(pickTip(hard)).toContain('8\u00a0%');
	});
	it('does not celebrate a record that went far past the plan', () => {
		expect(kinds(entry(later, 'EF', { minutes: 44, gain_m: 300 }))).toEqual(expect.arrayContaining(['longest', 'climb']));
		const beyond = kinds(entry(later, 'EF', { minutes: 90, gain_m: 300 }));
		expect(beyond).not.toContain('longest');
		expect(beyond).not.toContain('climb');
	});
	it('compares easy running only with recent sessions of the same type', () => {
		const history = [50, 60, 70, 80, 90].map((easy_share, i) => entry(on(i), 'EF', { easy_share }));
		history.push(entry(on(6), 'Sortie longue', { easy_share: 25 }));
		const facts = pickFacts(entry(later, 'EF', { easy_share: 85 }), history);
		expect(facts.find(f => f.kind === 'easy')?.detail).toContain('75\u00a0% en moyenne sur tes 4');
	});
	it('changes from one session to the next', () => {
		const easy = entry(later, 'EF', { easy_share: 88 });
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
		const { reward, cairn } = rewardsOn(on(1));
		expect(reward).toMatchObject({ key: `s${ids[1]}`, type: 'EF', km: 8, completed: false, rated: false });
		expect(reward!.stone).not.toBeNull();
		expect(cairn).toMatchObject({ target: 5 });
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
		expect(first).toMatchObject({ type: 'EF', completed: false });
		expect(first.cairn.stones).toHaveLength(1);
		markSeen(first.key, []);
		expect(rewardsOn(MONDAY).reward).toMatchObject({ type: 'Renfo', completed: true });
	});
	it('gives an unplanned run its facts, but no stone', () => {
		plan();
		activity({ id: '1', date: MONDAY });
		const { reward } = rewardsOn(MONDAY);
		expect(reward).toMatchObject({ key: 'a1', type: null, stone: null, completed: false });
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
		expect(rewardsOn(MONDAY)).toMatchObject({ reward: null, streak: null, cairn: { target: 0 } });
	});
});

describe('weekly collection', () => {
	beforeEach(resetForTests);
	it('keeps the original stones, accounts for pauses and never unlocks a future week', () => {
		const id = addSession({ date: on(0), title: 'Gainage', type: 'Renfo', planned_min: 20 });
		addSession({ date: on(1), title: 'Footing', type: 'EF', planned_min: 30 });
		addSession({ date: on(7), title: 'Objectif', type: 'Course', planned_min: 60 });
		saveWeek({ start: MONDAY, phase: 'Base', goal: 'Retrouver le rythme' });
		saveRace({ date: on(7), name: 'Le tour du lac', main: true });
		logFeedback(getSession(id)!, { rating: 7 }, 'Claude');
		expect(collectionOn(on(0)).cairns).toEqual([]);
		openIssue('illness', 'Grippe', on(1), on(3));
		expect(collectionOn(on(5))).toMatchObject({
			cairns: [{ phase: 'Base', race: 'Le tour du lac', cairn: { start: MONDAY, stones: [{ type: 'Renfo' }] } }],
			finishes: []
		});
	});
});
