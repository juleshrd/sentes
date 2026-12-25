import type { Cookies } from '@sveltejs/kit';
import { deleteSetting, get, getSetting, run, setSetting } from './db.js';
import { hashPassword, safeEqual, sha256, token, verifyPassword } from './crypto.js';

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

let failures: number[] = [];
/** A password check limited to 8 failures per 15 minutes, for the whole instance: it has one user. */
export async function checkPassword(password: string): Promise<'ok' | 'wrong' | 'locked'> {
	const since = Date.now() - 15 * 60_000;
	failures = failures.filter((t) => t > since);
	if (failures.length >= 8) return 'locked';
	const stored = getSetting('password');
	// Counted before the slow hash, so that parallel guesses cannot slip through.
	const attempt = Date.now();
	failures.push(attempt);
	if (!stored || !(await verifyPassword(password, stored))) return 'wrong';
	failures = [];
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
