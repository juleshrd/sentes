import type { Cookies } from '@sveltejs/kit';
import { deleteSetting, get, getSetting, run, setSetting, transaction } from './db.js';
import { hashPassword, safeEqual, sha256, token, verifyPassword } from './crypto.js';
import { clearRateLimit, isRateLimited } from './rate-limit.js';

const COOKIE = 'sentes';
const LIFETIME_MS = 90 * 86_400_000;

export const hasPassword = () => getSetting('password') !== undefined;

/**
 * The code that lets the owner claim a new instance. It comes from SETUP_CODE,
 * or is made up and printed in the server log. It stops working once a password exists.
 */
export function setupCode(): string {
	const fromEnv = process.env.SETUP_CODE;
	if (fromEnv) return fromEnv;
	let code = getSetting('setup_code');
	if (!code) {
		code = token().slice(0, 16);
		setSetting('setup_code', code);
		console.log(`[sentes] First launch: open /accueil?code=${code}`);
	}
	return code;
}
export const isSetupCode = (code: string | null | undefined) =>
	!hasPassword() && !!code && safeEqual(code, setupCode());

export async function setPassword(password: string) {
	setSetting('password', await hashPassword(password));
	deleteSetting('setup_code');
}

/** Sets the first password. False when someone else did while this one was being hashed. */
export async function claimPassword(password: string): Promise<boolean> {
	const hash = await hashPassword(password);
	return transaction(() => {
		if (hasPassword()) return false;
		setSetting('password', hash);
		deleteSetting('setup_code');
		return true;
	});
}

/** Limited to 8 failures per 15 minutes and per visitor, so that a stranger cannot lock the owner out. */
export async function checkPassword(password: string, visitor: string): Promise<'ok' | 'wrong' | 'locked'> {
	const bucket = `password:${visitor}`;
	// Counted before the slow hash, so that parallel guesses cannot slip through.
	if (isRateLimited(bucket, 8, 15 * 60_000)) return 'locked';
	const stored = getSetting('password');
	if (!stored || !(await verifyPassword(password, stored))) return 'wrong';
	clearRateLimit(bucket);
	return 'ok';
}

export function logIn(cookies: Cookies, secure: boolean) {
	const value = token();
	run('delete from login where expires_at < ?', Date.now());
	run('insert into login (token, expires_at) values (?, ?)', sha256(value), Date.now() + LIFETIME_MS);
	cookies.set(COOKIE, value, {
		path: '/', httpOnly: true, sameSite: 'lax', secure, maxAge: LIFETIME_MS / 1000
	});
}

export function logOut(cookies: Cookies) {
	const value = cookies.get(COOKIE);
	if (value) run('delete from login where token = ?', sha256(value));
	cookies.delete(COOKIE, { path: '/' });
}

export function isLoggedIn(cookies: Cookies): boolean {
	const value = cookies.get(COOKIE);
	return !!value && !!get('select 1 from login where token = ? and expires_at > ?', sha256(value), Date.now());
}
