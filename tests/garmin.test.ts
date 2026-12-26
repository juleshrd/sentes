import { Encoder, Profile } from '@garmin/fitsdk';
import { strToU8, zipSync } from 'fflate';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { addDays, daysBetween, today } from '#lib/dates.js';
import { all, get, getSetting, resetForTests } from '#lib/server/db.js';
import { saveKey } from '#lib/server/garmin/client.js';
import { readFit, readZip } from '#lib/server/watch/fit.js';
import { getLine, listOutings, toGpx } from '#lib/server/routes.js';
import { heartZones } from '#lib/server/zones.js';
import { importPast, sync, syncStatus } from '#lib/server/watch/sync.js';

/** A recording made with Garmin's own encoder. */
function fitFile(records = 400): Uint8Array {
	const encoder = new Encoder();
	// The published types leave out every field.
	const write = (num: number, message: object) => encoder.onMesg(num, message as Parameters<typeof encoder.onMesg>[1]);
	const start = new Date('2030-01-05T08:00:00Z');
	write(Profile.MesgNum.FILE_ID, { type: 'activity', manufacturer: 'garmin', product: 1, timeCreated: start, serialNumber: 1 });
	for (let i = 0; i < records; i++) {
		write(Profile.MesgNum.RECORD, {
			timestamp: new Date(start.getTime() + i * 5000), distance: i * 13, enhancedAltitude: 100 + 30 * Math.sin(i / 40), heartRate: 140,
			// The first seconds, before the watch has found itself.
			...(i >= 5 && { positionLat: Math.round((48 + i / 10_000) * 2 ** 31 / 180), positionLong: Math.round((-7 + Math.sin(i / 50) / 100) * 2 ** 31 / 180) })
		});
	}
	for (const [i, intensity] of ['warmup', 'active', 'rest'].entries()) {
		write(Profile.MesgNum.LAP, { timestamp: start, startTime: start, totalElapsedTime: 300 + i, totalTimerTime: 280 + i, totalDistance: 1000 + i, avgHeartRate: 150 + i, intensity, lapTrigger: 'manual' });
	}
	return encoder.close();
}

it('reads a FIT file', () => {
	const { samples, laps } = readFit(fitFile());
	expect(laps).toEqual([2, 0, 1].map((intensity, i) => ({ seconds: 280 + i, distance_m: 1000 + i, hr: 150 + i, intensity, trigger: 0 })));
	expect(samples).toHaveLength(400);
	expect(samples[100].distance).toBeCloseTo(1300, 0);
	expect(samples[100].altitude).toBeCloseTo(100 + 30 * Math.sin(2.5), 0);
	expect(samples[100]).toMatchObject({ hr: 140 });
	expect(samples[100].time - samples[0].time).toBe(500);
	expect(samples[0].lat).toBeUndefined();
	expect(samples[100].lat).toBeCloseTo(48.01, 5);
	expect(samples[100].lon).toBeCloseTo(-7 + Math.sin(2) / 100, 5);
});
it('refuses what is not a FIT file', () => {
	expect(() => readFit(strToU8('certainly not a recording'))).toThrow();
	expect(readZip(zipSync({ 'readme.txt': strToU8('x') })).samples).toEqual([]);
});

const jwt = `x.${Buffer.from(JSON.stringify({ exp: Date.now() / 1000 + 86_400 })).toString('base64url')}.x`;
let fail = 0;
let downloads = 0;
let refuseFiles = false;
let zones: object[] | undefined;
beforeEach(() => {
	resetForTests();
	fail = downloads = 0;
	refuseFiles = false;
	zones = [{ sport: 'DEFAULT', zone1Floor: 95, zone2Floor: 114, zone3Floor: 133, zone4Floor: 152, zone5Floor: 171, maxHeartRateUsed: 190 }];
	vi.stubEnv('SENTES_SECRET', 'x'.repeat(40));
	vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
		const url = new URL(input);
		const auth = new Headers(init.headers).get('authorization');
		if (url.pathname.includes('personal-api-key')) return auth === 'ApiKey good' ? new Response(jwt) : new Response('', { status: 401 });
		if (fail) return new Response('', { status: fail });
		const date = today();
		if (url.pathname.includes('dailysummaries')) return Response.json({ data: [{ calendarDate: date, heartRate: { restingValue: 48 }, movement: { steps: { value: 9000, distanceInMeters: 7100 } } }] });
		if (url.pathname.includes('sleep')) return Response.json([{ calendarDate: date, sleepTimeSeconds: 27000, sleepScores: { overall: { value: 82 } }, sleepStartTimestampLocal: Date.UTC(2030, 0, 4, 23, 5) }]);
		if (url.pathname.includes('hrv')) return Response.json({ hrvSummaries: [{ calendarDate: date, lastNightAvg: 51, baseline: { balancedLow: 42, balancedUpper: 63 } }] });
		if (url.pathname.includes('maxmet')) return new Response('');
		if (url.pathname.includes('heartRateZones')) return zones ? Response.json(zones) : new Response('', { status: 500 });
		if (url.pathname.includes('activities')) return Response.json([{ activityId: 7, activityName: 'Sortie', activityType: { typeKey: 'trail_running' }, startTimeLocal: `${addDays(date, -1)} 09:10:00`, distance: 5200, duration: 2000, elevationGain: 80 }]);
		if (url.pathname.includes('download') && (refuseFiles || !new Headers(init.headers).get('accept')?.includes('application/x-zip-compressed'))) return new Response('', { status: 406 });
		if (url.pathname.includes('download') && ++downloads) return new Response(zipSync({ '7.fit': fitFile() }) as BodyInit);
		return new Response('', { status: 404 });
	});
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
});

it('imports days, activities and elevation, once', async () => {
	await saveKey('good');
	expect(getSetting('garmin_key')).not.toContain('good');
	await sync();
	await sync();
	for (let i = 0; i < 30; i++) await importPast();
	expect(getSetting('sync_error')).toBeUndefined();
	expect(get('select * from day where date = ?', today())).toMatchObject({ rhr: 48, steps: 9000, distance_m: 7100, run_m: null, sleep_score: 82, hrv: 51, hrv_high: 63, bed: '23:05', vo2max: null });
	const activities = all<{ id: string; track: string }>('select id, track from activity');
	expect(activities).toHaveLength(1);
	expect(JSON.parse(activities[0].track).climbs.length).toBeGreaterThan(0);
	expect(downloads).toBe(1);
	expect(get('select run_m, run_s from day where date = ?', addDays(today(), -1))).toEqual({ run_m: 5200, run_s: 2000 });
	expect(daysBetween(getSetting('past_day')!, today())).toBeGreaterThanOrEqual(730);

	const line = getLine('garmin-7')!;
	expect(line.length).toBeLessThan(200);
	expect(line.at(-1)![2]).toBe(399 * 13);
	const gpx = toGpx({ id: 'garmin-7', name: 'Côte & <bois>' })!;
	expect(gpx.match(/<trkpt /g)).toHaveLength(395);
	expect(gpx).toContain('<name>Côte &#38; &#60;bois&#62;</name>');
	expect(gpx).toContain('<time>2030-01-05T08:00:25.000Z</time>');
	expect(gpx).toContain('<gpxtpx:hr>140</gpxtpx:hr>');
	expect(listOutings(5)[0].path).toMatch(/^M[\d.]+ [\d.]+L/);
});

it('keeps asking for routes that Garmin refuses, and says so', async () => {
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	refuseFiles = true;
	await saveKey('good');
	for (let i = 0; i < 5; i++) await sync();
	expect(listOutings(5)[0]).toMatchObject({ path: null, missing: 'waiting' });
	expect(syncStatus()).toMatchObject({ track_error: true, error: undefined });
	refuseFiles = false;
	await sync();
	expect(listOutings(5)[0].missing).toBeNull();
	expect(syncStatus().track_error).toBe(false);
});

it('says when the key is refused, and recovers', async () => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	await expect(saveKey('bad')).rejects.toThrow();
	await saveKey('good');
	fail = 401;
	await sync();
	expect(getSetting('sync_error')).toBe('key');
	fail = 503;
	await sync();
	expect(getSetting('sync_error')).toBe('network');
	fail = 0;
	await sync();
	expect(getSetting('sync_error')).toBeUndefined();
});

it('reads heart-rate zones, and syncs the rest without them', async () => {
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	await saveKey('good');
	await sync();
	expect(heartZones()).toMatchObject({ floors: [95, 114, 133, 152, 171], max: 190 });
	zones = undefined;
	await sync();
	expect(getSetting('sync_error')).toBeUndefined();
	expect(heartZones()).toMatchObject({ max: 190 });
});
