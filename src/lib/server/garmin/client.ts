/** Read-only client for Garmin's official Personal API. */
import { encrypt, tryDecrypt } from '../crypto.js';
import { deleteSetting, getSetting, setSetting } from '../db.js';
import { WatchError } from '../watch/source.js';

const BASE = process.env.GARMIN_API_URL ?? 'https://personal.connectapi.garmin.com';
const TOKEN_PATH = '/personalapitoken-service/personal-api/personal-api-key/token';
const TIMEOUT_MS = 30_000;

export class GarminError extends WatchError {}

let bearer: { token: string; expiresAt: number } | undefined;

export const hasKey = () => getSetting('garmin_key') !== undefined;

/** Checks the key with Garmin, then stores it encrypted. */
export async function saveKey(key: string) {
	bearer = await exchangeKey(key);
	setSetting('garmin_key', encrypt(key));
}

export function forgetKey() {
	bearer = undefined;
	deleteSetting('garmin_key');
}

async function exchangeKey(key: string) {
	const response = await fetch(BASE + TOKEN_PATH, {
		method: 'POST',
		headers: { Accept: '*/*', Authorization: `ApiKey ${key}` },
		signal: AbortSignal.timeout(TIMEOUT_MS)
	});
	if (!response.ok) throw new GarminError(response.status, `Garmin refused the key (HTTP ${response.status})`);
	const token = (await response.text()).trim();
	return { token, expiresAt: tokenExpiry(token) };
}

function tokenExpiry(jwt: string): number {
	try {
		const { exp } = JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString());
		if (Number.isFinite(Number(exp))) return Number(exp) * 1000;
	} catch {
		// Not a JWT: fall through to a short, safe lifetime.
	}
	return Date.now() + 3_600_000;
}

let renewing: Promise<string> | undefined;

/** Pass the token that was just refused to get another one. Calls made together share one exchange. */
async function getBearer(refused?: string): Promise<string> {
	if (bearer && bearer.token !== refused && bearer.expiresAt - Date.now() > 5 * 60_000) return bearer.token;
	renewing ??= (async () => {
		const sealed = getSetting('garmin_key');
		if (!sealed) throw new GarminError(401, 'No Garmin key');
		const key = tryDecrypt(sealed);
		if (!key) throw new GarminError(401, 'The Garmin key was saved with another SENTES_SECRET');
		bearer = await exchangeKey(key);
		return bearer.token;
	})().finally(() => (renewing = undefined));
	return renewing;
}

async function request(path: string, accept: string, retry = true): Promise<Response> {
	const token = await getBearer();
	const response = await fetch(BASE + path, {
		headers: { Accept: accept, Authorization: `Bearer ${token}` },
		signal: AbortSignal.timeout(TIMEOUT_MS)
	});
	if (response.status === 401 && retry) {
		await getBearer(token);
		return request(path, accept, false);
	}
	if (!response.ok) throw new GarminError(response.status, `Garmin answered HTTP ${response.status} for ${path.split('?')[0]}`);
	return response;
}

/** Returns null when Garmin has nothing, which it says with an empty body. */
export async function getJson(path: string): Promise<unknown> {
	const text = await (await request(path, 'application/json')).text();
	return text ? JSON.parse(text) : null;
}

/** The original recording, as the zip Garmin serves. */
export async function getOriginalFile(activityId: string): Promise<Uint8Array> {
	return new Uint8Array(await (await requestFile(activityId)).arrayBuffer());
}
/** Throws what `getOriginalFile` would, without downloading anything. */
export async function checkOriginalFile(activityId: string): Promise<void> {
	await (await requestFile(activityId)).body?.cancel();
}
// Garmin answers 406 when its own name for a zip, x-zip-compressed, is not accepted.
const requestFile = (activityId: string) =>
	request(`/download-service/files/activity/${activityId}`, 'application/zip, application/x-zip-compressed, application/octet-stream, */*;q=0.1');
