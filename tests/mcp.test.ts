import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, today } from '#lib/dates.js';
import { get, resetForTests, run } from '#lib/server/db.js';
import { fitness } from '#lib/server/fitness.js';
import { saveDay } from '#lib/server/watch/sync.js';
import { mcp } from '#lib/server/mcp.js';
import { knownSteps } from '#lib/server/overview.js';
import { addSession, propose } from '#lib/server/plan.js';
import { listCompanions } from '#lib/server/companions.js';
import { journal } from '#lib/server/journal.js';
import { exportAll, exportSchema, importAll } from '#lib/server/transfer.js';
import { morningTime, saveWakeSteps, wakeTarget } from '#lib/server/wake.js';
import { readZones, saveZones } from '#lib/server/zones.js';
import type { Day } from '#lib/types.js';
import { activity } from './helpers.js';

beforeEach(resetForTests);

async function rpc(method: string, params: object) {
	const response = await mcp.fetch(new Request('https://sentes.example/mcp', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
		body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
	}));
	const body = await response.text();
	const message = JSON.parse(/^data: (.+)$/m.exec(body)?.[1] ?? body);
	expect(message.error).toBeUndefined();
	return message.result;
}
async function call(name: string, args: object = {}) {
	const { content, isError } = await rpc('tools/call', { name, arguments: args });
	expect(content[0]).toMatchObject({ type: 'text', text: expect.any(String) });
	return isError ? content[0].text : JSON.parse(content[0].text);
}

it('answers with text from every reading tool, even when there is nothing to read', async () => {
	const { tools } = await rpc('tools/list', {});
	const range = { from: '2030-01-01', to: '2030-01-31' };
	const args: Record<string, object> = {
		get_plan: range, get_days: range, list_activities: range,
		get_activity: { id: 'none' }, get_plan_proposal: { proposal_id: 1 }, read_skill: { name: 'sentes-coach' }
	};
	const reading = tools.filter((t: { annotations: { readOnlyHint?: boolean } }) => t.annotations.readOnlyHint);
	expect(reading.length).toBeGreaterThan(10);
	for (const { name } of reading) await call(name, args[name]);
	for (const [name, a] of [['get_races'], ['get_issues'], ['get_days', range], ['list_activities', range]] as const) expect(await call(name, a)).toEqual([]);
});

describe('steps', () => {
	const date = '2030-01-07';
	it('keeps a correction when the watch syncs again, until it is taken back', async () => {
		saveDay({ date, steps: 3000, rhr: 50 });
		expect((await call('log_day', { date, steps: 12_000 })).day).toMatchObject({ steps: 12_000, steps_watch: 3000, worn: true });
		saveDay({ date, steps: 3400, rhr: 50 });
		expect((await call('get_days', { from: date, to: date }))[0]).toMatchObject({ steps: 12_000, steps_watch: 3400 });
		await call('log_day', { date, steps: null });
		expect((await call('get_days', { from: date, to: date }))[0]).toMatchObject({ steps: 3400 });
	});
	it('leaves a partly worn day out of averages, unless the real count is known', async () => {
		saveDay({ date, steps: 3000, rhr: 50 });
		const steps = () => knownSteps(get<Day>('select * from day where date = ?', date)!);
		expect(steps()).toBe(3000);
		expect((await call('log_day', { date, worn_part: true })).day.worn).toBe('part');
		expect(steps()).toBeNull();
		await call('log_day', { date, steps: 9000 });
		expect(steps()).toBe(9000);
	});
});

describe('wake-up target', () => {
	it('moves in steps, with weekends and pauses', async () => {
		await call('save_profile', { wake_targets: [{ from: '2030-01-07', wake: '08:00', weekend: '09:00' }, { from: '2030-01-14', wake: null }, { from: '2030-01-21', wake: '07:00' }] });
		expect(['2030-01-06', '2030-01-11', '2030-01-12', '2030-01-13', '2030-01-14', '2030-01-26'].map((d) => wakeTarget(d))).toEqual([null, '08:00', '09:00', '09:00', null, '07:00']);
		saveWakeSteps([{ start: '2030-01-14', wake: '07:30' }]);
		expect((await call('get_profile')).wake_targets).toEqual([{ from: '2030-01-07', wake: '08:00', weekend: '09:00' }, { from: '2030-01-14', wake: '07:30' }]);
	});
});

describe('morning word', () => {
	// Before 4 a.m., the day under way would be the one before.
	beforeEach(() => void vi.useFakeTimers({ now: new Date('2026-12-25T09:00:00'), toFake: ['Date'] }));
	afterEach(() => void vi.useRealTimers());
	it('is suggested after the usual wake-up, and shows when one already arrives', async () => {
		expect(morningTime()).toBe('08:00');
		expect(await call('get_today')).not.toHaveProperty('last_brief');
		['07:05', '07:10', '10:30'].forEach((wake, i) => saveDay({ date: addDays(today(), -i), wake }));
		expect(morningTime()).toBe('08:00');
		saveDay({ date: today(), wake: '06:20' });
		saveDay({ date: addDays(today(), -2), wake: '06:30' });
		expect(morningTime()).toBe('07:15');
		await call('log_day', { brief: 'Bonne nuit, sortie facile.' });
		expect((await call('get_today')).last_brief).toEqual({ date: today(), by: 'Assistant' });
	});
	it('has a method that every assistant can read', async () => {
		expect((await call('read_skill', { name: 'sentes-matin' })).text).toContain('log_day');
	});
});

describe('week review', () => {
	it('is written through log_day, and read with the figures of its week', async () => {
		addSession({ date: '2030-01-08', type: 'EF', title: 'Endurance', planned_min: 40 });
		const saved = await call('log_day', { date: '2030-01-14', week_review: { week: '2030-01-13', text: 'Semaine courte.', adjust: 'Mardi en facile.' } });
		expect(saved).toEqual({ saved: true, week_review: { week: '2030-01-07', text: 'Semaine courte.', adjust: 'Mardi en facile.', by: 'Assistant' } });
		// Nothing was said about the day itself.
		expect(await call('get_days', { from: '2030-01-14', to: '2030-01-14' })).toEqual([]);
		const review = { text: 'Semaine courte.', adjust: 'Mardi en facile.', by: 'Assistant' };
		expect((await call('get_today', { date: '2030-01-14' })).last_week).toMatchObject({ start: '2030-01-07', planned_min: 40, done: 0, total: 1, missed: [{ date: '2030-01-08' }], review });
		expect((await call('get_plan', { from: '2030-01-07', to: '2030-01-13' })).weeks).toMatchObject([{ start: '2030-01-07', review }]);
	});
	it('refuses a week to come', async () => {
		expect(await call('log_day', { date: '2030-01-13', week_review: { week: '2030-01-14', text: 'Bien.' } })).toContain('not started');
	});
});

describe('heart-rate zones', () => {
	const floors = { zone1Floor: 95, zone2Floor: 114, zone3Floor: 133, zone4Floor: 152, zone5Floor: 171, maxHeartRateUsed: 190 };
	it('gives the limits for running in bpm', async () => {
		expect((await call('get_profile')).hr_zones).toMatch(/^Unknown/);
		saveZones(readZones([{ sport: 'CYCLING', ...floors, zone1Floor: 80 }, { sport: 'DEFAULT', ...floors }])!);
		expect((await call('get_today')).hr_zones).toEqual({
			max: 190,
			zones: [{ zone: 1, from: 95, to: 113 }, { zone: 2, from: 114, to: 132 }, { zone: 3, from: 133, to: 151 }, { zone: 4, from: 152, to: 170 }, { zone: 5, from: 171, to: 190 }]
		});
	});
	it('keeps one cap for easy runs, told from the watch until agreed, and exports it', async () => {
		expect((await call('get_profile')).easy_cap).toMatch(/^Unknown/);
		saveZones(readZones([{ sport: 'DEFAULT', ...floors }])!);
		expect((await call('get_today')).easy_cap).toEqual({ bpm: 132, from: expect.stringContaining('not agreed') });
		expect((await call('save_profile', { easy_hr_cap: 141 })).easy_cap).toEqual({ bpm: 141, agreed: true });
		expect((await call('get_profile')).easy_cap).toEqual({ bpm: 141, agreed: true });
		const file = exportSchema.parse(JSON.parse(JSON.stringify(exportAll())));
		await call('save_profile', { easy_hr_cap: null });
		expect((await call('get_profile')).easy_cap.bpm).toBe(132);
		importAll(file);
		expect((await call('get_profile')).easy_cap.bpm).toBe(141);
	});
	it('ignores an answer it cannot trust', () => {
		expect(readZones([])).toBeNull();
		expect(readZones([{ sport: 'DEFAULT', ...floors, zone3Floor: null }])).toBeNull();
	});
});

describe('reading a proposal', () => {
	const add = (date: string) => ({ op: 'add' as const, session: { date, type: 'EF' as const, title: 'Endurance', planned_min: 40 } });
	it('shows a short one whole, next to what it changes', async () => {
		const session_id = addSession({ date: '2030-01-07', type: 'EF', title: 'Endurance', planned_min: 40 });
		const { id } = propose('Fatigue', [{ op: 'update', session_id, set: { planned_min: 20 } }], 'Claude');
		expect(await call('get_plan_proposal', { proposal_id: id })).toMatchObject({
			status: 'pending', total_changes: 1, dates: ['2030-01-07', '2030-01-07'],
			changes: [{ op: 'update', set: { planned_min: 20 }, now: { date: '2030-01-07', planned_min: 40 } }]
		});
	});
	it('outlines a long one, then gives a period', async () => {
		const { id } = propose('Import', [...Array.from({ length: 70 }, (_, i) => add(addDays('2030-01-07', i))), { op: 'week', week: { start: '2030-01-07', phase: 'Base' } }], 'Claude');
		const whole = await call('get_plan_proposal', { proposal_id: id });
		expect(whole).toMatchObject({ operations: { add: 70, week: 1 }, added_by_type: { EF: 70 } });
		expect(whole.weeks).toHaveLength(10);
		expect(whole.weeks[0]).toEqual({ start: '2030-01-07', phase: 'Base', sessions: 7, planned_min: 280 });
		expect(whole.changes).toBeUndefined();
		expect((await call('get_plan_proposal', { proposal_id: id, from: '2030-02-01', to: '2030-02-03' })).shown).toBe(3);
		expect(get('select status from proposal where id = ?', id)).toEqual({ status: 'pending' });
	});
});

it('exports corrections and wake-up steps, and keeps them when a file has none', () => {
	saveDay({ date: today(), steps: 100, rhr: 50 });
	saveWakeSteps([{ start: '2030-01-07', wake: '07:00' }]);
	run("update day set steps_manual = 9000, nap_min = 20");
	const file = JSON.parse(JSON.stringify(exportAll()));
	importAll(exportSchema.parse({ sentes: 1 }));
	expect(wakeTarget('2030-01-08')).toBe('07:00');
	resetForTests();
	importAll(exportSchema.parse(file));
	expect(JSON.parse(JSON.stringify(exportAll()))).toEqual(file);
});

describe('who the runner trained with', () => {
	const day = (n: number) => `2030-01-0${n}`;
	const log = (n: number, companions: string[], more = {}) =>
		call('log_session', { unplanned: { date: day(n), type: 'EF', title: 'Footing' }, companions, ...more });

	it('keeps one name per person, and tells how often they came', async () => {
		await log(1, ['Zoé', 'ma sœur']);
		expect((await log(2, ['zoe', 'ZOÉ', 'Max'])).session.companions).toEqual(['Zoé', 'Max']);
		expect((await call('get_today', { date: day(3) })).companions).toEqual([
			{ name: 'Zoé', sessions: 2, last: day(2) }, { name: 'Max', sessions: 1, last: day(2) }, { name: 'ma sœur', sessions: 1, last: day(1) }
		]);
		expect(journal(10, null, 'zoe').matching).toBe(2);
		expect(journal(10, null, 'Max').months[0].entries).toHaveLength(1);
	});
	it('changes the list only for a correction', async () => {
		const { session: { id: session_id } } = await log(1, ['Zoe']);
		const later = await call('log_session', { session_id, companions: ['Max'], rating: 8 });
		expect(later).toMatchObject({ kept: ['companions'], session: { companions: ['Zoe'], rating: 8 } });
		expect((await call('log_session', { session_id, companions: ['Zoé', 'Max'], overwrite: true })).session.companions).toEqual(['Zoé', 'Max']);
		expect((await call('log_session', { session_id, feeling: 'Facile' })).session.companions).toEqual(['Zoé', 'Max']);
		expect((await call('log_session', { session_id, companions: [], overwrite: true })).session).not.toHaveProperty('companions');
	});
	it('survives an export', async () => {
		await log(1, ['Zoé']);
		const file = JSON.parse(JSON.stringify(exportAll()));
		resetForTests();
		importAll(exportSchema.parse(file));
		expect(listCompanions()).toEqual([{ name: 'Zoé', sessions: 1, last: day(1) }]);
	});
});

describe('effort and tags on a session', () => {
	const day = (n: number) => `2030-01-0${n}`;
	const log = (n: number, more = {}) =>
		call('log_session', { unplanned: { date: day(n), type: 'EF', title: 'Footing' }, ...more });

	it('saves effort like rating: first value kept, unless overwrite', async () => {
		const { session: { id: session_id } } = await log(1, { effort: 'hard', rating: 8 });
		const later = await call('log_session', { session_id, effort: 'easy' });
		expect(later).toMatchObject({ kept: ['effort'], session: { effort: 'hard' } });
		expect((await call('log_session', { session_id, effort: 'very_hard', overwrite: true })).session.effort).toBe('very_hard');
	});

	it('adds tags up across calls, without duplicates', async () => {
		const { session: { id: session_id } } = await log(1, { tags: ['legs_heavy'] });
		expect((await call('log_session', { session_id, tags: ['too_fast'] })).session.tags).toEqual(['legs_heavy', 'too_fast']);
		expect((await call('log_session', { session_id, tags: ['legs_heavy'] })).session.tags).toEqual(['legs_heavy', 'too_fast']);
	});

	it('replaces tags with overwrite, and [] empties the list', async () => {
		const { session: { id: session_id } } = await log(1, { tags: ['legs_heavy', 'tired'] });
		expect((await call('log_session', { session_id, tags: ['legs_fresh'], overwrite: true })).session.tags).toEqual(['legs_fresh']);
		expect((await call('log_session', { session_id, tags: ['tired', 'tired'], overwrite: true })).session.tags).toEqual(['tired']);
		// Empty arrays are dropped from the answer: absent means empty.
		expect((await call('log_session', { session_id, tags: [], overwrite: true })).session.tags ?? []).toEqual([]);
	});

	it('refuses an unknown tag code', async () => {
		expect(await log(1, { tags: ['invented_code'] })).toContain('Invalid');
	});

	it('refuses an unknown effort level', async () => {
		expect(await log(1, { effort: 'extreme' })).toContain('Invalid');
	});

	it('stays unrated with only tags or effort', async () => {
		await log(1, { tags: ['legs_heavy'], effort: 'hard' });
		const { unrated } = await call('get_today', { date: day(1) });
		expect(unrated).toHaveLength(1);
	});

	it('suggests tags when feeling or context is sent without them', async () => {
		const withFeeling = await log(1, { feeling: 'Jambes lourdes' });
		expect(withFeeling.next).toContain('legs_heavy');
		const withContext = await log(2, { context: 'Pluie' });
		expect(withContext.next).toContain('tags');
		const withTags = await log(3, { feeling: 'Bien', tags: ['legs_fresh'] });
		expect(withTags).not.toHaveProperty('next');
		const bare = await log(4, { rating: 7 });
		expect(bare).not.toHaveProperty('next');
	});

	it('survives an export and import', async () => {
		await log(1, { effort: 'moderate', tags: ['legs_heavy', 'too_fast'], rating: 7 });
		const file = JSON.parse(JSON.stringify(exportAll()));
		resetForTests();
		importAll(exportSchema.parse(file));
		const { sessions } = await call('get_plan', { from: day(1), to: day(1) });
		expect(sessions[0]).toMatchObject({ effort: 'moderate', tags: ['legs_heavy', 'too_fast'], rating: 7 });
	});

	it('imports a file from before effort and tags existed', async () => {
		await log(1, { rating: 8 });
		const file = JSON.parse(JSON.stringify(exportAll()));
		for (const s of file.sessions) { delete s.effort; delete s.tags; }
		resetForTests();
		importAll(exportSchema.parse(file));
		const { sessions } = await call('get_plan', { from: day(1), to: day(1) });
		expect(sessions[0].effort ?? null).toBeNull();
		expect(sessions[0].tags ?? []).toEqual([]);
	});
});

describe('what recurring tags say', () => {
	it('counts said tags, flags hard easy runs and compares both sides without inferring a cause', async () => {
		vi.useFakeTimers({ now: new Date('2030-01-31T12:00:00Z'), toFake: ['Date'] });
		try {
			const log = async (date: string, tags: string[], rating: number, hr: number, effort?: string) => {
				const session_id = addSession({ date, type: 'EF', title: `Endurance ${date}`, planned_min: 40 });
				activity({ id: `run-${session_id}`, date, hr, duration_s: 2400 });
				await call('log_session', { session_id, tags, rating, ...(effort && { effort }) });
			};
			await log('2030-01-20', ['legs_heavy'], 8, 140, 'hard');
			await log('2030-01-22', ['legs_heavy'], 6, 150);
			await log('2030-01-24', ['legs_heavy'], 10, 160);
			await log('2030-01-21', [], 6, 130);
			await log('2030-01-23', [], 8, 135);
			await log('2030-01-25', [], 8, 140);
			// Planned but never run: on neither side.
			addSession({ date: '2030-01-26', type: 'EF', title: 'Missed' });
			const { signals } = await call('get_today', { date: '2030-01-31' });
			expect(signals.said).toEqual([{
				tag: 'legs_heavy', count: 3, dates: ['2030-01-20', '2030-01-22', '2030-01-24'], before: 0,
				easy: { with: { runs: 3, rating: 8, hr: 150 }, without: { runs: 3, rating: 7.3, hr: 135 } }
			}]);
			expect(signals.easy_felt_hard).toEqual([{ date: '2030-01-20', title: 'Endurance 2030-01-20' }]);
			expect(fitness().feelings).toEqual([{ tag: 'legs_heavy', count: 3, where: { type: 'EF', count: 3, of: 6 }, weeks: [false, false, false, false, true, false] }]);
		} finally {
			vi.useRealTimers();
		}
	});

	it('leaves the comparison out below three runs on either side', async () => {
		for (const [date, tags] of [['2030-01-20', ['legs_heavy']], ['2030-01-21', ['legs_heavy']], ['2030-01-22', []]] as const) {
			await call('log_session', { unplanned: { date, type: 'EF', title: 'Endurance' }, tags, rating: 8 });
		}
		const { signals } = await call('get_today', { date: '2030-01-31' });
		expect(signals.said).toEqual([{ tag: 'legs_heavy', count: 2, dates: ['2030-01-20', '2030-01-21'], before: 0 }]);
	});
});

describe('structured nutrition', () => {
	it('counts symptoms per product and gives sodium only from known items, across export and import', async () => {
		await call('save_product', { name: 'Tablets', kind: 'electrolytes', sodium_mg: 400, stock: 10 });
		for (const [date, symptoms] of [['2030-01-07', ['bloating', 'custom text']], ['2030-01-14', ['bloating']]] as const) {
			await call('log_session', {
				unplanned: { date, type: 'Sortie longue', title: 'Long run' }, actual_min: 60,
				fuel: { items: [{ product: 'Tablets', quantity: 2 }], symptoms }
			});
		}
		const read = async () => {
			const nutrition = await call('get_nutrition');
			expect(nutrition.tests[0]).toMatchObject({ carbs_g: 0, sodium_mg: 800, symptoms: ['bloating', 'custom text'] });
			expect(nutrition.products[0].symptoms).toEqual(['bloating', 'custom text']);
			expect(nutrition.products[0].symptom_counts).toEqual(expect.arrayContaining([
				{ symptom: 'bloating', tests: 2 }, { symptom: 'custom text', tests: 1 }
			]));
		};
		await read();
		const file = JSON.parse(JSON.stringify(exportAll()));
		resetForTests();
		importAll(exportSchema.parse(file));
		await read();
	});
});

describe('pain that comes back', () => {
	it('links earlier follow-ups and refuses a second open pain with the issue_id to reuse', async () => {
		const first = await call('log_issue', { kind: 'pain', label: 'Left knee', date: '2030-01-01', body_part: 'knee', side: 'left', severity: 3 });
		await call('log_issue', { issue_id: first.id, date: '2030-01-05', closed: true });
		const second = await call('log_issue', { kind: 'pain', label: 'Knee pain again', date: '2030-02-01', body_part: 'knee', side: 'left' });
		const earlier = [{ id: first.id, start: '2030-01-01', end: '2030-01-05' }];
		expect(second.earlier).toEqual(earlier);
		expect((await call('get_issues')).find((issue: { id: number }) => issue.id === second.id).earlier).toEqual(earlier);
		expect((await call('get_today', { date: '2030-02-01' })).issues).toMatchObject([{ id: second.id, earlier }]);
		expect(await call('log_issue', { kind: 'pain', label: 'Left knee', date: '2030-02-02', body_part: 'knee', side: 'left' })).toContain(`issue_id ${second.id}`);
		expect(await call('get_issues')).toHaveLength(2);
		// One from the past, told today and already over, is not today's pain.
		expect(await call('log_issue', { kind: 'pain', label: 'Knee last summer', date: '2029-07-01', body_part: 'knee', side: 'left', closed: true })).toMatchObject({ body_part: 'knee' });
	});

	it('adds an area to an existing follow-up, refuses it for illness, and survives export and old files', async () => {
		expect(await call('log_issue', { kind: 'illness', label: 'Flu', body_part: 'knee' })).toContain('only for pain');
		expect(await call('log_issue', { kind: 'pain', label: 'Knee', body_part: 'toe' })).toContain('Invalid');
		const opened = await call('log_issue', { kind: 'pain', label: 'Knee', date: '2030-01-01' });
		const updated = await call('log_issue', { issue_id: opened.id, body_part: 'knee', side: 'both' });
		expect(updated).toMatchObject({ body_part: 'knee', side: 'both' });
		expect(await call('log_issue', { issue_id: opened.id, body_part: 'knee', side: 'both' })).toMatchObject({ body_part: 'knee', side: 'both' });
		const file = JSON.parse(JSON.stringify(exportAll()));
		resetForTests();
		importAll(exportSchema.parse(file));
		expect(await call('get_issues')).toMatchObject([{ body_part: 'knee', side: 'both' }]);
		for (const issue of file.issues) { delete issue.body_part; delete issue.side; }
		resetForTests();
		importAll(exportSchema.parse(file));
		const [old] = await call('get_issues');
		expect(old.body_part ?? null).toBeNull();
		expect(old.side ?? null).toBeNull();
	});
});

describe('days the runner cannot train', () => {
	it('validates avoid_days, keeps or clears them, and warns without refusing the proposal', async () => {
		expect(await call('remember', { kind: 'history', text: 'Old injury', avoid_days: [2] })).toContain('only for availability');
		expect(await call('remember', { kind: 'availability', text: 'Never on Tuesdays', avoid_days: [8] })).toContain('Invalid');
		const saved = await call('remember', { kind: 'availability', text: 'Never on Tuesdays', avoid_days: [2, 2] });
		const fact_id = saved.saved.id;
		expect(saved.saved.avoid_days).toEqual([2]);
		expect((await call('remember', { fact_id, kind: 'availability', text: 'Never on Tuesdays' })).saved.avoid_days).toEqual([2]);
		expect((await call('remember', { fact_id, kind: 'availability', text: 'Never on Tuesdays', avoid_days: [] })).saved.avoid_days ?? []).toEqual([]);
		await call('remember', { fact_id, kind: 'availability', text: 'Never on Tuesdays', avoid_days: [2] });
		const proposed = await call('propose_plan_change', {
			summary: 'Two sessions', changes: [
				{ op: 'add', session: { date: '2030-01-08', type: 'EF', title: 'Tuesday run' } },
				{ op: 'add', session: { date: '2030-01-08', type: 'Repos', title: 'Rest' } }
			]
		});
		const warnings = [{ date: '2030-01-08', title: 'Tuesday run', fact_id, fact: 'Never on Tuesdays' }];
		expect(proposed.warnings).toEqual(warnings);
		expect((await call('get_plan_proposal', { proposal_id: proposed.proposal_id })).warnings).toEqual(warnings);
		expect(await call('decide_plan_change', { proposal_id: proposed.proposal_id, decision: 'apply' })).toMatchObject({ status: 'applied' });
		expect((await call('get_plan', { from: '2030-01-08', to: '2030-01-08' })).sessions).toHaveLength(2);
	});

	it('checks the whole proposal when a later call adds to it', async () => {
		const saved = await call('remember', { kind: 'availability', text: 'Never on Tuesdays', avoid_days: [] });
		const first = await call('propose_plan_change', {
			summary: 'First batch',
			changes: [{ op: 'add', session: { date: '2030-01-08', type: 'EF', title: 'Tuesday run' } }]
		});
		expect(first.warnings ?? []).toEqual([]);
		await call('remember', { fact_id: saved.saved.id, kind: 'availability', text: 'Never on Tuesdays', avoid_days: [2] });
		const second = await call('propose_plan_change', {
			summary: 'Second batch', proposal_id: first.proposal_id,
			changes: [{ op: 'add', session: { date: '2030-01-07', type: 'EF', title: 'Monday run' } }]
		});
		expect(second.warnings).toEqual([{ date: '2030-01-08', title: 'Tuesday run', fact_id: saved.saved.id, fact: 'Never on Tuesdays' }]);
	});
});

describe('log_session refused call', () => {
	it('leaves the plan unchanged when a block does not exist', async () => {
		const args = { unplanned: { date: '2030-01-07', type: 'EF', title: 'Run' }, blocks: [{ index: 0, done_reps: 3 }] };
		expect(await call('log_session', args)).toContain('Block 0 does not exist');
		expect(await call('log_session', args)).toContain('Block 0 does not exist');
		expect(get('select count(*) n from session')).toEqual({ n: 0 });
	});
});

describe('past midnight', () => {
	afterEach(() => void vi.useRealTimers());
	it('stays on the day before until the runner sleeps, unless a date is given', async () => {
		vi.useFakeTimers({ now: new Date('2026-12-26T00:33:00'), toFake: ['Date'] });
		expect(await call('get_today')).toMatchObject({ date: '2026-12-25', still_up: expect.any(String) });
		expect((await call('log_day', { steps: 9000 })).day.date).toBe('2026-12-25');
		expect(await call('get_today', { date: '2026-12-26' })).not.toHaveProperty('still_up');
		saveDay({ date: '2026-12-26', sleep_s: 20_000 });
		const after = await call('get_today');
		expect(after.date).toBe('2026-12-26');
		expect(after).not.toHaveProperty('still_up');
	});
});
