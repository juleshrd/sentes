import { beforeEach, describe, expect, it } from 'vitest';
import { sha256 } from '#lib/server/crypto.js';
import { resetForTests, run } from '#lib/server/db.js';
import { approve, authenticate, connectedClients, disconnect, exchange, OAuthError, parseAuthorize, register, setClientScopes } from '#lib/server/oauth.js';

const ORIGIN = 'https://sentes.example';
const BACK = 'https://assistant.example/callback';
const VERIFIER = 'v'.repeat(50);
beforeEach(resetForTests);

function ask(over: Record<string, string> = {}, clientScope?: string) {
	const client = register({ redirect_uris: [BACK], client_name: 'Claude', ...(clientScope && { scope: clientScope }) });
	const params = new URLSearchParams({
		client_id: client.id, redirect_uri: BACK, response_type: 'code', code_challenge: sha256(VERIFIER),
		code_challenge_method: 'S256', state: 'abc', resource: `${ORIGIN}/mcp`, ...over
	});
	return { client, request: () => parseAuthorize(params, ORIGIN) };
}
const codeOf = (url: string) => new URL(url).searchParams.get('code')!;
const swap = (client: string, code: string, over = {}) =>
	exchange(new URLSearchParams({ grant_type: 'authorization_code', client_id: client, code, redirect_uri: BACK, code_verifier: VERIFIER, ...over }));
const refreshToken = (client: string, refresh_token: string) =>
	exchange(new URLSearchParams({ grant_type: 'refresh_token', client_id: client, refresh_token }));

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
		disconnect(client.id);
		expect(() => refresh(first.refresh_token)).toThrow(OAuthError);
		expect(authenticate(`Bearer ${second.access_token}`)).toBeUndefined();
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

describe('scopes and refresh reuse', () => {
	it('keeps a read-only grant read-only through refresh', () => {
		const { client, request } = ask({ scope: 'read' });
		const first = swap(client.id, codeOf(approve(request(), ORIGIN)));
		expect(authenticate(`Bearer ${first.access_token}`)?.scopes).toEqual(['read']);
		expect(connectedClients()[0]).toMatchObject({ scopes: ['read', 'write', 'delete'], effectiveScopes: ['read'] });
		const second = refreshToken(client.id, first.refresh_token);
		expect(second.scope).toBe('read');
		expect(authenticate(`Bearer ${second.access_token}`)?.scopes).toEqual(['read']);
	});

	it('applies client restrictions to existing tokens without expanding their grant', () => {
		const { client, request } = ask();
		const tokens = swap(client.id, codeOf(approve(request(), ORIGIN)));
		expect(setClientScopes(client.id, 'read')).toBe(true);
		expect(authenticate(`Bearer ${tokens.access_token}`)?.scopes).toEqual(['read']);
		expect(setClientScopes(client.id, 'read write')).toBe(true);
		expect(authenticate(`Bearer ${tokens.access_token}`)?.scopes).toEqual(['read', 'write']);
		expect(connectedClients()[0]).toMatchObject({ scopes: ['read', 'write'], effectiveScopes: ['read', 'write'] });
		expect(setClientScopes(client.id, 'admin')).toBe(false);
	});

	it('refuses a client asking beyond its registered scopes', () => {
		expect(ask({ scope: 'read write' }, 'read').request).toThrow(OAuthError);
		expect(() => register({ redirect_uris: [BACK], scope: 'admin' })).toThrow(OAuthError);
	});

	it('keeps legacy clients and grants at full access when scope rows are absent', () => {
		const { client, request } = ask();
		const tokens = swap(client.id, codeOf(approve(request(), ORIGIN)));
		run('delete from oauth_client_scope');
		run('delete from oauth_grant_scope');
		expect(authenticate(`Bearer ${tokens.access_token}`)?.scopes).toEqual(['read', 'write', 'delete']);
		run('insert into oauth_client_scope (client_id, scope) values (?, ?)', client.id, 'admin');
		expect(authenticate(`Bearer ${tokens.access_token}`)?.scopes).toEqual(['read']);
	});

	it('revokes the whole grant when an old refresh token is reused', () => {
		const { client, request } = ask();
		const first = swap(client.id, codeOf(approve(request(), ORIGIN)));
		const second = refreshToken(client.id, first.refresh_token);
		expect(authenticate(`Bearer ${second.access_token}`)).toBeDefined();
		expect(() => refreshToken('wrong-client', first.refresh_token)).toThrow(OAuthError);
		expect(authenticate(`Bearer ${second.access_token}`)).toBeDefined();
		expect(() => refreshToken(client.id, first.refresh_token)).toThrow(OAuthError);
		expect(authenticate(`Bearer ${second.access_token}`)).toBeUndefined();
		expect(connectedClients()).toEqual([]);
	});

	it('bounds redirect URIs and state, and refuses embedded credentials', () => {
		expect(() => register({ redirect_uris: [`https://user:pass@example.com/${'a'.repeat(10)}`] })).toThrow(OAuthError);
		expect(() => register({ redirect_uris: [`https://example.com/${'a'.repeat(2048)}`] })).toThrow(OAuthError);
		expect(ask({ state: 'x'.repeat(513) }).request).toThrow(OAuthError);
	});
});
