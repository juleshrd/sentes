/** Web Push: messages to the runner's own devices, encrypted so that the browser's push service cannot read them. */
import {
	createCipheriv, createECDH, createPrivateKey, generateKeyPairSync, hkdfSync, randomBytes, sign, type JsonWebKey
} from 'node:crypto';
import { encrypt, sha256, tryDecrypt } from './crypto.js';
import { all, get, getSetting, run, setSetting, upsert } from './db.js';

/** A phone that stays off longer than this has nothing to learn from the message. */
const KEEP_S = 6 * 3600;
const JWT_S = 12 * 3600;
const TIMEOUT_MS = 15_000;

export interface Device { endpoint: string; p256dh: string; auth: string; origin: string }
export interface Message { title: string; body: string; path: string }

export const hasDevices = () => get('select 1 from device limit 1') !== undefined;
export const saveDevice = (device: Device) => upsert('device', 'endpoint', { ...device });
export const forgetDevice = (endpoint: string) => run('delete from device where endpoint = ?', endpoint);
export const findDevice = (endpoint: string) => get<Device>('select * from device where endpoint = ?', endpoint);

const bytes = (text: string) => Buffer.from(text, 'base64url');

/** What identifies this instance to push services. Made on first use, then kept with the data. */
function identity() {
	const sealed = getSetting('push_key');
	const known = sealed && tryDecrypt(sealed);
	const jwk: JsonWebKey = known ? JSON.parse(known) : generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' });
	if (!known) {
		// Devices only accept messages signed with the key they were turned on with.
		if (sealed) run('delete from device');
		setSetting('push_key', encrypt(JSON.stringify(jwk)));
	}
	return {
		key: createPrivateKey({ key: jwk, format: 'jwk' }),
		publicKey: Buffer.concat([Buffer.of(4), bytes(jwk.x!), bytes(jwk.y!)]).toString('base64url')
	};
}
export const publicKey = () => identity().publicKey;

/** RFC 8291, in a single record. The last two parameters are only given by the test. */
export function seal(text: string, device: Pick<Device, 'p256dh' | 'auth'>, salt = randomBytes(16), privateKey?: Buffer): Buffer {
	const ecdh = createECDH('prime256v1');
	if (privateKey) ecdh.setPrivateKey(privateKey);
	else ecdh.generateKeys();
	const [ours, theirs] = [ecdh.getPublicKey(), bytes(device.p256dh)];
	const derive = (secret: Buffer, salt: Buffer, info: (string | Buffer)[], length: number) =>
		Buffer.from(hkdfSync('sha256', secret, salt, Buffer.concat(info.map((i) => Buffer.from(i as string))), length));
	const secret = derive(ecdh.computeSecret(theirs), bytes(device.auth), ['WebPush: info\0', theirs, ours], 32);
	const cipher = createCipheriv('aes-128-gcm', derive(secret, salt, ['Content-Encoding: aes128gcm\0'], 16), derive(secret, salt, ['Content-Encoding: nonce\0'], 12));
	const recordSize = Buffer.alloc(4);
	recordSize.writeUInt32BE(4096);
	return Buffer.concat([salt, recordSize, Buffer.of(ours.length), ours, cipher.update(text), cipher.update(Buffer.of(2)), cipher.final(), cipher.getAuthTag()]);
}

/** Apple asks not to renew these more than once an hour. */
const passes = new Map<string, { value: string; until: number }>();

function authorization({ endpoint, origin }: Device): string {
	const { key, publicKey } = identity();
	const aud = new URL(endpoint).origin;
	const name = `${aud} ${origin} ${publicKey}`;
	const now = Math.floor(Date.now() / 1000);
	let pass = passes.get(name);
	if (!pass || pass.until < now + 3600) {
		const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
		const claims = `${encode({ typ: 'JWT', alg: 'ES256' })}.${encode({ aud, exp: now + JWT_S, sub: origin })}`;
		const signature = sign('sha256', Buffer.from(claims), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
		passes.set(name, (pass = { value: `vapid t=${claims}.${signature}, k=${publicKey}`, until: now + JWT_S }));
	}
	return pass.value;
}

export type Outcome = 'sent' | 'gone' | 'failed';

export async function sendTo(device: Device, { title, body, path }: Message): Promise<Outcome> {
	const tag = sha256(path).slice(0, 32);
	// Safari shows this format and opens the page by itself. Other browsers go through the service worker.
	const payload = JSON.stringify({ web_push: 8030, notification: { title, body, tag, navigate: device.origin + path } });
	try {
		const response = await fetch(device.endpoint, {
			method: 'POST',
			headers: {
				Authorization: authorization(device), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream',
				TTL: String(KEEP_S), Urgency: 'high', Topic: tag
			},
			body: new Uint8Array(seal(payload, device)),
			redirect: 'error',
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
		if (response.ok) return 'sent';
		// The app was removed from the device, or its permission withdrawn.
		if (response.status === 404 || response.status === 410) {
			forgetDevice(device.endpoint);
			return 'gone';
		}
		console.error(`[push] HTTP ${response.status}`, (await response.text()).slice(0, 200));
	} catch (error) {
		console.error('[push]', error instanceof Error ? error.message : error);
	}
	return 'failed';
}

/** False when every device failed for a reason that may pass. */
export async function sendToAll(message: Message): Promise<boolean> {
	const outcomes = await Promise.all(all<Device>('select * from device').map((d) => sendTo(d, message)));
	return !outcomes.includes('failed') || outcomes.includes('sent');
}
