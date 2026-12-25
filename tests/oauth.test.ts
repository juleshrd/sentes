import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sha256 } from '#lib/server/crypto.js';
import { resetForTests } from '#lib/server/db.js';
import { approve, authenticate, disconnect, exchange, OAuthError, parseAuthorize, register } from '#lib/server/oauth.js';

const ORIGIN = 'https://sentes.example';
const BACK = 'https://assistant.example/callback';
const VERIFIER = 'v'.repeat(50);
beforeEach(resetForTests);
afterEach(() => vi.useRealTimers());

function ask(over: Record<string, string> = {}) {
	const client = register({ redirect_uris: [BACK], client_name: 'Claude' });
	const params = new URLSearchParams({
		client_id: client.id, redirect_uri: BACK, response_type: 'code', code_challenge: sha256(VERIFIER),
		code_challenge_method: 'S256', state: 'abc', resource: `${ORIGIN}/mcp`, ...over
	});
	return { client, request: () => parseAuthorize(params, ORIGIN) };
}
const codeOf = (url: string) => new URL(url).searchParams.get('code')!;
const swap = (client: string, code: string, over = {}) =>
	exchange(new URLSearchParams({ grant_type: 'authorization_code', client_id: client, code, redirect_uri: BACK, code_verifier: VERIFIER, ...over }));

describe('authorization', () => {
	it('goes from consent to a working token', () => {
		const { client, request } = ask();
		const back = approve(request(), ORIGIN);
		expect(new URL(back).searchParams.get('state')).toBe('abc');
		const tokens = swap(client.id, codeOf(back));
		expect(authenticate(`Bearer ${tokens.access_token}`)).toMatchObject({ name: 'Claude' });
		expect(authenticate(`Bearer ${tokens.refresh_token}`)).toBeUndefined();
	});
	it('accepts a code once', () => {
		const { client, request } = ask();
		const code = codeOf(approve(request(), ORIGIN));
		swap(client.id, code);
		expect(() => swap(client.id, code)).toThrow(OAuthError);
	});
	it('needs the right verifier', () => {
		const { client, request } = ask();
		const code = codeOf(approve(request(), ORIGIN));
		expect(() => swap(client.id, code, { code_verifier: 'other' })).toThrow(OAuthError);
	});
	it('replaces refresh tokens and stops when disconnected', () => {
		const { client, request } = ask();
		const first = swap(client.id, codeOf(approve(request(), ORIGIN)));
		const refresh = (refresh_token: string) => exchange(new URLSearchParams({ grant_type: 'refresh_token', client_id: client.id, refresh_token }));
		const second = refresh(first.refresh_token);
		expect(() => refresh(first.refresh_token)).toThrow(OAuthError);
		disconnect(client.id);
		expect(authenticate(`Bearer ${second.access_token}`)).toBeUndefined();
	});
	it('cuts the whole access when an old refresh token comes back later, not on a double send', () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		const { client, request } = ask();
		const first = swap(client.id, codeOf(approve(request(), ORIGIN)));
		const refresh = (refresh_token: string) => exchange(new URLSearchParams({ grant_type: 'refresh_token', client_id: client.id, refresh_token }));
		const second = refresh(first.refresh_token);
		expect(() => refresh(first.refresh_token)).toThrow(OAuthError);
		expect(authenticate(`Bearer ${second.access_token}`)).toBeDefined();
		vi.setSystemTime(Date.now() + 5 * 60_000);
		expect(() => refresh(first.refresh_token)).toThrow(OAuthError);
		expect(authenticate(`Bearer ${second.access_token}`)).toBeUndefined();
		expect(() => refresh(second.refresh_token)).toThrow(OAuthError);
	});
	it.each([
		['another address', { redirect_uri: 'https://evil.example' }],
		['no PKCE', { code_challenge_method: 'plain' }],
		['another server', { resource: 'https://other.example/mcp' }]
	])('refuses %s', (_, over) => expect(ask(over).request).toThrow(OAuthError));
	it.each(['http://evil.example', 'javascript:alert(1)', 'nope'])('refuses to register %s', (uri) =>
		expect(() => register({ redirect_uris: [uri] })).toThrow(OAuthError)
	);
});
