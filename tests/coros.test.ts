import { Encoder, Profile } from '@garmin/fitsdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, today } from '#lib/dates.js';
import { finishSignIn, startSignIn } from '#lib/server/coros/client.js';
import { outline, readActivities, readDays, readHrv, readNights, readVo2max } from '#lib/server/coros/read.js';
import { all, get, getSetting, resetForTests, setSetting } from '#lib/server/db.js';
import { getLine, listOutings } from '#lib/server/routes.js';
import { addSession } from '#lib/server/plan.js';
import { getActivity, sessionsBetween } from '#lib/server/sessions.js';
import { forgetWatch, sync, syncStatus, useWatch } from '#lib/server/watch/sync.js';

// The texts below have the shape of real answers from December 2026, with made-up figures.
const DAY = (date: string) => `--- ${date.replaceAll('-', '')} ---
Steps: 9,120 | Calories: 700 kcal | Exercise: 34 min
Average Stress: 47
Relaxed: No data
Heart Rate: Avg 70 bpm | Min 45 bpm | Max 160 bpm
Test RHR: 51 bpm
Sleep Summary:
  Total: 7h 0min | Deep: 1h 10min | Light: 4h 10min | REM: 1h 20min | Awake: 20 min
  Sleep HR: Avg 57 bpm | Min 46 bpm | Max 75 bpm`;
const NIGHT = (date: string) => `${date}
Sleep Score: 84
Daily Sleep: 6h 55min (incl. naps)
Main Sleep (asleep): 6h 35min
Deep Sleep Ratio: 19%
Awake Time: 22 min
Main Sleep Window: ${addDays(date, -1)} 23:25 - ${date} 06:22
Naps Total: 20 min`;
const HRV = (date: string) => `HRV Assessment
====
${date}:
  HRV Avg: 41 ms — Above normal
  Normal Range: 33 - 43 ms
  Baseline: 38 ms
${addDays(date, -1)}:
  No data
${addDays(date, -2)}: no official sleep HRV value for this day; raw HRV points omitted.

Sleep HRV Time Series — Last 7 days
====
${date}:
  timestamp=1790000000, timezone=4, hrv=31 ms, status=4, confidence=0.92`;
const startOf = (date: string) => new Date(`${date}T09:10:00`).getTime() / 1000;
const RECORDS = (date: string) => `Sport Records — ${date} to ${date} (2 records)

1. Trail Run — ${date}
   Location: Somewhere
   Time Window: startTimestamp=${startOf(date)} | endTimestamp=${startOf(date) + 2731}
   Duration: 45:31 | Distance: 5.04 km
   Average Pace: 9:02 /km | Avg HR: 139 bpm | Calories: 374 kcal
   LabelId: 480000000000000101 | SportType: 102

2. Strength — ${date}
   Location: Strength
   Time Window: startTimestamp=${startOf(date) + 9000} | endTimestamp=${startOf(date) + 11966}
   Duration: 1:49:26 | Sets: 14
 | Avg HR: 123 bpm | Calories: 202 kcal
   LabelId: 480000000000000202 | SportType: 402`;

describe('reading the texts', () => {
	it('reads a day, and leaves out what is missing', () => {
		expect(readDays(`Daily Health Data — Last 7 days | Resting HR (current): 63 bpm\nNote: sleep entries are dated by their wake-up day.\n\n${DAY('2026-12-16')}\n\n--- 20261212 ---\nSteps: 0 | Calories: 304 kcal\nStress: Avg 39\nTest RHR: No data`)).toEqual([
			{ date: '2026-12-16', steps: 9120, stress: 47, rhr: 51, sleep_s: 24_000, deep_s: 4200, light_s: 15_000, rem_s: 4800, awake_s: 1200 },
			{ date: '2026-12-12', steps: undefined, stress: 39, rhr: undefined }
		]);
	});
	it('reads a night, and takes a score of zero for none', () => {
		expect(readNights(`Sleep Overview\n\n${NIGHT('2026-12-16')}\n\n2026-12-15\nSleep Score: 0\n\n2026-12-14\nSleep detail for this day is not available yet.`)).toEqual([
			{ date: '2026-12-16', sleep_score: 84, sleep_s: 23_700, bed: '23:25', wake: '06:22' },
			{ date: '2026-12-15' }, { date: '2026-12-14' }
		]);
	});
	it('reads the assessed HRV, not the series', () => {
		expect(readHrv(HRV('2026-12-16'))).toEqual([{ date: '2026-12-16', hrv: 41, hrv_low: 33, hrv_high: 43 }]);
	});
	it('reads activities, keeping their long number whole', () => {
		expect(readActivities(RECORDS('2026-12-15'))).toMatchObject([
			{ id: 'coros-480000000000000101', source_id: '480000000000000101:102', start: '2026-12-15 09:10', name: 'Trail', sport: 'trail_running', place: 'Somewhere', distance_m: 5040, duration_s: 2731, hr: 139, kcal: 374 },
			{ name: 'Renforcement', sport: 'strength_training', duration_s: 6566, hr: 123, distance_m: undefined }
		]);
		expect(readActivities(RECORDS('2026-12-15'))[1]).not.toHaveProperty('place');
	});
	it('names a sport it does not know, and ignores a record without its number', () => {
		const record = (title: string, code: number) => `1. ${title} — 2026-10-03\n   Time Window: startTimestamp=1790000000 | endTimestamp=1790007958\n   Duration: 2:12:38 | Distance: 432 m\n   LabelId: 1 | SportType: ${code}`;
		expect(readActivities(record('Sport(9807)', 9807))).toMatchObject([{ name: 'Activité', sport: 'other', duration_s: 7958, distance_m: 432 }]);
		expect(readActivities(record('Wingsuit', 9801))).toMatchObject([{ name: 'Wingsuit', sport: 'other' }]);
		expect(readActivities('1. Run — 2026-12-15\n   Duration: 30:00')).toEqual([]);
	});
	it('reads VO2 max', () => {
		expect(readVo2max('Fitness Assessment\nVO2max: 52\nThreshold Pace: 5:10 /km')).toBe(52);
		expect(readVo2max('VO₂ max: No data')).toBeUndefined();
	});
	it('describes an unknown answer without its values', () => {
		const text = outline(`${DAY('2026-12-16')}\nLocation: Secret Street`);
		expect(text).toContain('Test RHR');
		expect(text).not.toMatch(/Secret|9,120|51/);
	});
});

/** As COROS makes them: totals in the session message, positions in the records. */
function fitFile(): Uint8Array {
	const encoder = new Encoder();
	const write = (num: number, message: object) => encoder.onMesg(num, message as Parameters<typeof encoder.onMesg>[1]);
	const start = new Date('2030-01-05T08:00:00Z');
	write(Profile.MesgNum.FILE_ID, { type: 'activity', manufacturer: 'coros', product: 1, timeCreated: start, serialNumber: 1 });
	for (let i = 0; i < 400; i++) {
		write(Profile.MesgNum.RECORD, {
			timestamp: new Date(start.getTime() + i * 5000), distance: i * 13, enhancedAltitude: 100 + 30 * Math.sin(i / 40), heartRate: 140,
			positionLat: Math.round((48 + i / 10_000) * 2 ** 31 / 180), positionLong: Math.round((-7 + Math.sin(i / 50) / 100) * 2 ** 31 / 180)
		});
	}
	write(Profile.MesgNum.SESSION, { timestamp: start, totalTimerTime: 2600.5, totalAscent: 131, totalDescent: 129, avgHeartRate: 140, maxHeartRate: 171, avgCadence: 84, totalTrainingEffect: 3.4 });
	return encoder.close();
}

const ISSUER = 'https://mcpeu.coros.com';
let calls: { name: string; args: Record<string, unknown> }[];
let grants: string[];
let access: string;
let refresh: string;
let challenge: string;
let answers: Record<string, string | { status: number } | { error: string }>;
let files: 'given' | 'limit';
let stream: boolean;

beforeEach(() => {
	resetForTests();
	[calls, grants, access, refresh, answers, files, stream] = [[], [], 'access-0', 'refresh-0', {}, 'given', false];
	vi.stubEnv('SENTES_SECRET', 'x'.repeat(40));
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
	vi.stubGlobal('fetch', async (input: string, init: RequestInit = {}) => {
		const url = new URL(input);
		if (url.pathname === '/.well-known/openid-configuration') return Response.json({ issuer: ISSUER });
		expect(url.origin).toBe(ISSUER);
		if (url.pathname === '/connect/register') return Response.json({ client_id: 'client' }, { status: 201 });
		if (url.pathname === '/oauth2/token') {
			const form = new URLSearchParams(String(init.body));
			grants.push(form.get('grant_type')!);
			const isRight = form.get('grant_type') === 'authorization_code' ? form.get('code') === 'code' && await matches(form.get('code_verifier')!) : form.get('refresh_token') === refresh;
			if (!isRight || form.get('client_id') !== 'client') return Response.json({ error: 'invalid_grant' }, { status: 400 });
			[access, refresh] = [`access-${grants.length}`, `refresh-${grants.length}`];
			return Response.json({ access_token: access, refresh_token: refresh, expires_in: 2_592_000 });
		}
		if (new Headers(init.headers).get('authorization') !== `Bearer ${access}`) return new Response('', { status: 401 });
		const { method, params } = JSON.parse(String(init.body));
		if (method === 'initialize') return reply({ protocolVersion: '2025-06-18' });
		calls.push({ name: params.name, args: params.arguments });
		return tool(params.name, params.arguments);
	});
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
});

const matches = async (verifier: string) =>
	Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))).toString('base64url') === challenge;
const reply = (result: object) => {
	const body = JSON.stringify({ jsonrpc: '2.0', id: 1, result });
	return stream ? new Response(`: ping\n\nevent: message\ndata: ${body}\n\n`, { headers: { 'content-type': 'text/event-stream' } }) : new Response(body);
};
function tool(name: string, args: Record<string, string>) {
	if (name === 'downloadActivityFitFiles') {
		return files === 'limit'
			? reply({ isError: true, content: [{ type: 'text', text: 'Daily FIT download limit reached.' }] })
			: reply({ content: [{ type: 'text', text: 'Here it is' }, { type: 'resource', resource: { uri: `fit://${args.labelId}.fit`, blob: Buffer.from(fitFile()).toString('base64') } }] });
	}
	const set = answers[name];
	if (typeof set === 'object' && 'status' in set) return new Response('', { status: set.status });
	if (typeof set === 'object') return reply({ isError: true, content: [{ type: 'text', text: set.error }] });
	const isNow = args.endDate === today().replaceAll('-', '');
	const yesterday = addDays(today(), -1);
	const text = set ?? {
		queryDailyHealthData: isNow ? DAY(today()) : 'No data', querySleepOverview: isNow ? NIGHT(today()) : 'No data',
		querySleepHrv: isNow ? HRV(today()) : 'No data', querySportRecords: isNow ? RECORDS(yesterday) : 'Sport Records (0 records)', queryEvoLab: 'VO2max: 52'
	}[name];
	// COROS wraps its texts in JSON.
	return reply({ content: [{ type: 'text', text: JSON.stringify(text) }] });
}

async function signIn() {
	const page = new URL(await startSignIn('https://sentes.example', 'auto', 'reglages'));
	expect(page.origin + page.pathname).toBe(`${ISSUER}/oauth2/authorize`);
	expect(page.searchParams.get('redirect_uri')).toBe('https://sentes.example/coros/retour');
	challenge = page.searchParams.get('code_challenge')!;
	await finishSignIn('code', page.searchParams.get('state'));
}

describe('signing in', () => {
	it('keeps the access encrypted, and refuses a state it does not know', async () => {
		await signIn();
		expect(getSetting('coros_access')).not.toContain('access-1');
		expect(syncStatus()).toMatchObject({ connected: true, brand: 'coros', name: 'COROS' });
		await startSignIn('https://sentes.example', 'auto', 'reglages');
		await expect(finishSignIn('code', 'other')).rejects.toThrow();
		await expect(finishSignIn('code', null)).rejects.toThrow();
	});
	it('refuses to be sent to a server that is not COROS', async () => {
		vi.stubGlobal('fetch', async () => Response.json({ issuer: 'https://coros.com.example.org' }));
		await expect(startSignIn('https://sentes.example', 'auto', 'reglages')).rejects.toThrow('not its own');
	});
	it('renews a refused access once, and keeps the new refresh token', async () => {
		await signIn();
		access = 'changed';
		await sync();
		access = 'changed again';
		await sync();
		expect(grants).toEqual(['authorization_code', 'refresh_token', 'refresh_token']);
		expect(syncStatus().error).toBeUndefined();
	});
	it('asks the runner to sign in again when COROS refuses to renew', async () => {
		await signIn();
		access = refresh = 'revoked';
		await sync();
		expect(syncStatus()).toMatchObject({ connected: true, error: 'key' });
	});
});

describe('the sync', () => {
	it.each([false, true])('imports days, activities and routes, once (event stream: %s)', async (asStream) => {
		stream = asStream;
		const yesterday = addDays(today(), -1);
		addSession({ date: yesterday, type: 'EF', title: 'Footing', planned_min: 45 });
		await signIn();
		await sync();
		await sync();
		expect(syncStatus()).toMatchObject({ error: undefined, format_error: false, track_error: false, activities: 2 });
		expect(get('select * from day where date = ?', today())).toMatchObject({
			steps: 9120, rhr: 51, stress: 47, hrv: 41, hrv_low: 33, hrv_high: 43, sleep_score: 84, sleep_s: 23_700, deep_s: 4200, bed: '23:25', wake: '06:22', vo2max: 52
		});
		expect(get('select run_m from day where date = ?', yesterday)).toEqual({ run_m: 5040 });
		// The list gives a heart rate, the recording gives the rest. The next sync erases nothing.
		expect(getActivity('coros-480000000000000101')).toMatchObject({ hr: 139, hr_max: 171, gain_m: 131, loss_m: 129, moving_s: 2600.5, cadence: 168, te: 3.4, te_anaerobic: null, z1: null });
		expect(sessionsBetween(yesterday, yesterday)[0]).toMatchObject({ done: 1, km: 5.04, gain_m: 131 });
		expect(getLine('coros-480000000000000101')!.length).toBeGreaterThan(10);
		expect(calls.filter((c) => c.name === 'downloadActivityFitFiles')).toEqual([{ name: 'downloadActivityFitFiles', args: { labelId: '480000000000000101', sportType: 102 } }]);
		expect(all('select id from activity')).toHaveLength(2);
	});
	it('stops asking for recordings once the day’s share is used', async () => {
		files = 'limit';
		await signIn();
		await sync();
		await sync();
		expect(calls.filter((c) => c.name === 'downloadActivityFitFiles')).toHaveLength(1);
		expect(listOutings(5)[0].missing).toBe('waiting');
		files = 'given';
		setSetting('coros_files', JSON.stringify({ since: Date.now() - 25 * 3_600_000, count: 45 }));
		await sync();
		expect(listOutings(5)[0].missing).toBeNull();
		expect(syncStatus().track_error).toBe(false);
	});
	it('says when COROS changes its texts, and imports the rest', async () => {
		answers.querySportRecords = `Activities (1 record)\n\n1) Run on ${today()}, 5 km`;
		await signIn();
		await sync();
		expect(syncStatus()).toMatchObject({ error: undefined, format_error: true, activities: 0 });
		expect(get('select steps from day where date = ?', today())).toEqual({ steps: 9120 });
		delete answers.querySportRecords;
		await sync();
		expect(syncStatus()).toMatchObject({ format_error: false, activities: 2 });
	});
	it('goes on without what the watch does not measure, and tries again after a breakdown', async () => {
		answers.querySleepHrv = { error: 'This account does not support HRV' };
		await signIn();
		await sync();
		expect(syncStatus()).toMatchObject({ error: undefined, activities: 2 });
		answers.querySleepHrv = { error: 'COROS API is temporarily unavailable' };
		await sync();
		expect(syncStatus().error).toBe('network');
	});
	it('cuts a period with too many activities in two', async () => {
		const many = Array.from({ length: 100 }, (_, i) => `${i + 1}. Run — ${today()}`).join('\n');
		await signIn();
		answers.querySportRecords = many;
		await sync();
		const asked = calls.filter((c) => c.name === 'querySportRecords');
		expect(asked.length).toBeGreaterThan(100);
		expect(new Set(asked.map((c) => c.args.startDate)).size).toBeGreaterThan(100);
	});
});

it('changes watch: the history starts again, what was recorded stays', async () => {
	await signIn();
	setSetting('garmin_key', 'sealed');
	setSetting('sync_day', today());
	useWatch('coros');
	expect(getSetting('garmin_key')).toBeUndefined();
	expect(getSetting('sync_day')).toBeUndefined();
	await sync();
	expect(syncStatus()).toMatchObject({ brand: 'coros', activities: 2 });
	forgetWatch();
	expect(syncStatus()).toMatchObject({ connected: false, brand: undefined, activities: 2 });
});
