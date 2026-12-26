import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, verify } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, today } from '#lib/dates.js';
import { all, getSetting, resetForTests, run } from '#lib/server/db.js';
import { saveKey } from '#lib/server/garmin/client.js';
import { lookForActivity, sync, syncIfStale, syncStatus } from '#lib/server/watch/sync.js';
import { announce, appSeen, assistantSeen, messageFor, sendAccessNotice, sendNotices } from '#lib/server/notices.js';
import { addSession } from '#lib/server/plan.js';
import { hasDevices, publicKey, saveDevice, seal, sendTo } from '#lib/server/push.js';
import { getActivity } from '#lib/server/sessions.js';
import { activity } from './helpers.js';

const phone = createECDH('prime256v1');
phone.generateKeys();
const auth = randomBytes(16);
const device = {
	endpoint: 'https://push.example/abc', origin: 'https://sentes.example',
	p256dh: phone.getPublicKey().toString('base64url'), auth: auth.toString('base64url')
};

/** What the phone does with a message. */
function unseal(body: Buffer) {
	const [salt, ours, box] = [body.subarray(0, 16), body.subarray(21, 86), body.subarray(86)];
	const derive = (secret: Buffer, salt: Buffer, info: Buffer, length: number) => Buffer.from(hkdfSync('sha256', secret, salt, info, length));
	const secret = derive(phone.computeSecret(ours), auth, Buffer.concat([Buffer.from('WebPush: info\0'), phone.getPublicKey(), ours]), 32);
	const decipher = createDecipheriv('aes-128-gcm', derive(secret, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16), derive(secret, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
	decipher.setAuthTag(box.subarray(-16));
	const text = Buffer.concat([decipher.update(box.subarray(0, -16)), decipher.final()]);
	expect(text.at(-1)).toBe(2);
	return JSON.parse(text.subarray(0, -1).toString()).notification as { title: string; body: string; navigate: string };
}

let received: { headers: Headers; message: ReturnType<typeof unseal> }[];
let status: number;
let garmin: { id: number; date: string }[];
let requests: string[];
/** What Garmin answers when asked for a token. */
let keyStatus: number;
/** Each test starts a day after the last one, so that nothing kept in memory carries over. */
let clock = new Date(2030, 0, 1, 12).getTime();
const later = (minutes: number) => vi.setSystemTime(Date.now() + minutes * 60_000);

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime((clock += 86_400_000));
	resetForTests();
	[received, status, garmin, requests, keyStatus] = [[], 201, [], [], 200];
	vi.stubEnv('SENTES_SECRET', 'x'.repeat(40));
	vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
		const url = new URL(input);
		if (url.host === 'push.example') {
			received.push({ headers: new Headers(init.headers), message: unseal(Buffer.from(init.body as Uint8Array)) });
			return new Response(status === 201 ? null : 'no', { status });
		}
		if (url.pathname.includes('personal-api-key')) return new Response('token', { status: keyStatus });
		requests.push(url.pathname);
		if (!url.pathname.includes('activities')) return new Response('');
		return Response.json(garmin.map(({ id, date }) => ({
			activityId: id, activityName: 'Annecy Course', activityType: { typeKey: 'running' }, startTimeLocal: `${date} 09:10:00`, distance: 400, duration: 2000
		})));
	});
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
});

it('encrypts as in the example of RFC 8291', () => {
	const body = seal('When I grow up, I want to be a watermelon', {
		p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg'
	}, Buffer.from('DGv6ra1nlYgDCS1FRnbzlw', 'base64url'), Buffer.from('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', 'base64url'));
	expect(body.toString('base64url')).toBe('DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});

it('signs with a key that stays the same, stored encrypted', async () => {
	const key = publicKey();
	expect(publicKey()).toBe(key);
	expect(getSetting('push_key')).not.toContain('"d"');
	expect(await sendTo(device, { title: 'a', body: 'b', path: '/x' })).toBe('sent');
	const { headers, message } = received[0];
	expect(message.navigate).toBe('https://sentes.example/x');
	const [, token, k] = /^vapid t=(.+), k=(.+)$/.exec(headers.get('authorization')!)!;
	expect(k).toBe(key);
	const [head, claims, signature] = token.split('.');
	const raw = Buffer.from(key, 'base64url');
	const jwk = { kty: 'EC', crv: 'P-256', x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33).toString('base64url') };
	expect(verify('sha256', Buffer.from(`${head}.${claims}`), { key: createPublicKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url'))).toBe(true);
	expect(JSON.parse(Buffer.from(claims, 'base64url').toString())).toMatchObject({ aud: 'https://push.example', sub: 'https://sentes.example' });
});

it('forgets a device that is gone', async () => {
	saveDevice(device);
	status = 410;
	expect(await sendTo(device, { title: 'a', body: 'b', path: '/' })).toBe('gone');
	expect(hasDevices()).toBe(false);
});

it('announces a new activity once, and never the first import', async () => {
	saveDevice(device);
	await saveKey('good');
	garmin = [{ id: 1, date: today() }];
	await sync();
	later(1);
	await sendNotices();
	expect(received).toHaveLength(0);

	garmin.push({ id: 2, date: today() }, { id: 3, date: addDays(today(), -3) });
	later(1);
	await sync();
	await sync();
	later(1);
	await sendNotices();
	await sendNotices();
	expect(received.map((r) => r.message)).toMatchObject([{ title: 'Activité chargée, viens la voir\u00a0!', body: 'Course à pied\u00a0: elle t’attend dans Sentes.', navigate: 'https://sentes.example/activite/garmin-2' }]);
	expect(JSON.stringify(received[0].message)).not.toContain('Annecy');
});

it('looks for activities with one request, by day, and only for a device', async () => {
	await saveKey('good');
	await sync();
	const look = async () => {
		later(6);
		requests = [];
		await lookForActivity();
		return requests.length;
	};
	expect(await look()).toBe(0);
	saveDevice(device);
	expect(await look()).toBe(1);
	await lookForActivity();
	expect(requests).toHaveLength(1);
	garmin = [{ id: 9, date: today() }];
	expect(await look()).toBeGreaterThan(1);
	expect(getActivity('garmin-9')).toBeDefined();
	expect(all('select * from notice')).toHaveLength(1);
	expect(await look()).toBe(1);
	later(11 * 60);
	expect(await look()).toBe(0);
});

it('opens the planned session, with one message for all its recordings', async () => {
	saveDevice(device);
	const id = addSession({ date: today(), type: 'EF', title: 'Footing genou fragile', planned_min: 45 });
	run('update session set done = 1 where id = ?', id);
	for (const a of ['one', 'two']) announce(activity({ id: a, date: today() }));
	later(1);
	await sendNotices();
	expect(received.map((r) => r.message)).toMatchObject([{ title: 'Activité chargée, viens voir tes paliers\u00a0!', navigate: `https://sentes.example/seance/${id}?fin` }]);
	expect(all('select * from notice')).toEqual([]);
});

it('says nothing when the runner has opened the app or told the session', async () => {
	saveDevice(device);
	announce(activity({ id: 'seen', date: today() }));
	later(1);
	appSeen();
	await sendNotices();

	const id = addSession({ date: today(), type: 'EF', title: 'Footing', planned_min: 45 });
	const told = activity({ id: 'told', date: today() });
	expect(messageFor(told)).not.toBeNull();
	announce(told);
	assistantSeen();
	later(1);
	await sendNotices();
	expect(all('select * from notice')).toHaveLength(1);
	run('update session set rating = 8 where id = ?', id);
	later(5);
	await sendNotices();
	expect(all('select * from notice')).toEqual([]);
	expect(received).toEqual([]);
});

it('tries again when the push service is down', async () => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	saveDevice(device);
	announce(activity({ id: 'a', date: today() }));
	status = 503;
	later(1);
	await sendNotices();
	status = 201;
	await sendNotices();
	await sendNotices();
	expect(received).toHaveLength(2);
});

describe('when the watch account refuses its key', () => {
	/** The clock of the app, for some hours. The token in memory is short-lived, so the key serves again and again. */
	async function live(hours: number) {
		for (let i = 0; i < hours * 6; i++) {
			later(10);
			syncIfStale(60);
			if (syncStatus().syncing) await sync();
			await sendAccessNotice();
		}
	}
	beforeEach(async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		saveDevice(device);
		await saveKey('good');
		await sync();
	});

	it('says so once per incident, and never for a passing trouble', async () => {
		keyStatus = 401;
		await live(2);
		await live(24);
		expect(received.map((r) => r.message)).toMatchObject([{
			title: 'Ta montre n’est plus reliée à Sentes', navigate: 'https://sentes.example/reglages#garmin'
		}]);

		keyStatus = 200;
		await saveKey('new');
		await sync();
		await live(24);
		expect(received).toHaveLength(1);
		keyStatus = 403;
		await live(26);
		expect(received).toHaveLength(2);
	});

	it('stays silent when Garmin is down, or refuses only once', async () => {
		keyStatus = 503;
		await live(26);
		keyStatus = 401;
		while (syncStatus().error !== 'key') await live(1 / 6);
		keyStatus = 200;
		await live(26);
		expect(received).toEqual([]);
	});

	it('waits for the morning and for a push service that is down', async () => {
		keyStatus = 401;
		vi.setSystemTime(new Date().setHours(23, 0));
		await live(3);
		expect(received).toEqual([]);
		status = 503;
		await live(7);
		expect(received.length).toBeGreaterThan(0);
		status = 201;
		await live(24);
		expect(received.length).toBeLessThan(8);
		const { length } = received;
		await live(12);
		expect(received).toHaveLength(length);
	});

	it('goes on after a restore without the secret: new push key, and the watch to connect again', async () => {
		const before = publicKey();
		vi.stubEnv('SENTES_SECRET', 'y'.repeat(40));
		expect(publicKey()).not.toBe(before);
		expect(hasDevices()).toBe(false);
		later(120);
		await sync();
		expect(syncStatus().error).toBe('key');
	});
});
