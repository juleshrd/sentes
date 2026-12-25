/** Read-only client for Garmin's official Personal API. */
import { decrypt, encrypt } from '../crypto.js';
import { deleteSetting, getSetting, setSetting } from '../db.js';
import { WatchError } from '../watch/source.js';
import { FileLimitError, MAX_ARCHIVE_BYTES, MAX_JSON_BYTES, readLimited, readLimitedText } from '../watch/limits.js';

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
		redirect: 'error',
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
		bearer = await exchangeKey(decrypt(sealed));
		return bearer.token;
	})().finally(() => (renewing = undefined));
	return renewing;
}

async function request(path: string, accept: string, retry = true): Promise<Response> {
	const token = await getBearer();
	const response = await fetch(BASE + path, {
		headers: { Accept: accept, Authorization: `Bearer ${token}` },
		redirect: 'error',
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
	try {
		const text = await readLimitedText(await request(path, 'application/json'), MAX_JSON_BYTES);
		return text ? JSON.parse(text) : null;
	} catch (error) {
		if (error instanceof FileLimitError) throw new GarminError(413, error.message);
		throw error;
	}
}

/** The original recording, as the zip Garmin serves. */
export async function getOriginalFile(activityId: string): Promise<Uint8Array> {
	// Garmin answers 406 when its own name for a zip, x-zip-compressed, is not accepted.
	const response = await request(`/download-service/files/activity/${encodeURIComponent(activityId)}`, 'application/zip, application/x-zip-compressed, application/octet-stream, */*;q=0.1');
	try {
		return await readLimited(response, MAX_ARCHIVE_BYTES);
	} catch (error) {
		if (error instanceof FileLimitError) throw new GarminError(413, error.message);
		throw error;
	}
}
