import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, today } from '#lib/dates.js';
import { get, resetForTests, run } from '#lib/server/db.js';
import { saveDay } from '#lib/server/watch/sync.js';
import { mcp } from '#lib/server/mcp.js';
import { knownSteps } from '#lib/server/overview.js';
import { addSession, propose } from '#lib/server/plan.js';
import { exportAll, exportSchema, importAll } from '#lib/server/transfer.js';
import { morningTime, saveWakeSteps, wakeTarget } from '#lib/server/wake.js';
import { readZones, saveZones } from '#lib/server/zones.js';
import { SCOPES, type Scope } from '#lib/server/oauth.js';
import type { Day } from '#lib/types.js';

beforeEach(() => {
	resetForTests();
	vi.spyOn(console, 'info').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

async function rawRpc(method: string, params: object, scopes: Scope[] = [...SCOPES]) {
	const response = await mcp.fetch(new Request('https://sentes.example/mcp', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
		body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
	}), { authInfo: { token: '', clientId: 'test', scopes, extra: { name: 'Assistant' } } });
	const body = await response.text();
	return JSON.parse(/^data: (.+)$/m.exec(body)?.[1] ?? body);
}
async function rpc(method: string, params: object, scopes?: Scope[]) {
	const message = await rawRpc(method, params, scopes);
	expect(message.error).toBeUndefined();
	return message.result;
}
async function call(name: string, args: object = {}, scopes?: Scope[]) {
	const { content, isError } = await rpc('tools/call', { name, arguments: args }, scopes);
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

describe('tool scopes', () => {
	it('lists only the tools allowed for the connector', async () => {
		const read = await rpc('tools/list', {}, ['read']);
		const readNames = read.tools.map((tool: { name: string }) => tool.name);
		expect(readNames).toContain('get_today');
		expect(readNames).not.toContain('log_day');
		expect(readNames).not.toContain('decide_plan_change');

		const write = await rpc('tools/list', {}, ['read', 'write']);
		const writeNames = write.tools.map((tool: { name: string }) => tool.name);
		expect(writeNames).toContain('log_day');
		expect(writeNames).toContain('propose_plan_change');
		expect(writeNames).not.toContain('decide_plan_change');
		expect(writeNames).not.toContain('delete_race');
	});

	it('refuses a write call with a read-only token', async () => {
		const denied = await rawRpc('tools/call', { name: 'log_day', arguments: { date: '2030-01-07' } }, ['read']);
		expect(denied.error).toBeDefined();
		expect(await call('get_today', {}, ['read'])).toBeDefined();
	});
});
