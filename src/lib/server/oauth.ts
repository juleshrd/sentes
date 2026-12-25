/**
 * A small OAuth 2.1 authorization server, so that Claude, ChatGPT or Mistral can
 * reach /mcp once the owner has said yes: dynamic registration, PKCE (S256 only),
 * rotating refresh tokens. Tokens are stored hashed.
 */
import { t } from '../i18n/index.js';
import { randomUUID } from 'node:crypto';
import { all, get, run, transaction } from './db.js';
import { safeEqual, sha256, token } from './crypto.js';

const CODE_MS = 5 * 60_000;
const ACCESS_MS = 60 * 60_000;
const REFRESH_MS = 90 * 86_400_000;
const MAX_CLIENTS = 50;
const MAX_REDIRECT_BYTES = 2048;
const MAX_STATE_BYTES = 512;

export const SCOPES = ['read', 'write', 'delete'] as const;
export type Scope = (typeof SCOPES)[number];
const ALL_SCOPES: Scope[] = [...SCOPES];
const scopeText = (scopes: Scope[]) => SCOPES.filter((scope) => scopes.includes(scope)).join(' ');

export interface Client { id: string; name: string; redirect_uris: string[]; scopes: Scope[] }
export interface AuthenticatedClient { id: string; name: string; scopes: Scope[] }
export class OAuthError extends Error {
	constructor(readonly code: string, message: string, readonly status = 400) {
		super(message);
	}
}

export const protectedResource = (origin: string) => ({
	resource: `${origin}/mcp`,
	authorization_servers: [origin],
	bearer_methods_supported: ['header'],
	resource_name: 'Sentes'
});

export const authorizationServer = (origin: string) => ({
	issuer: origin,
	authorization_endpoint: `${origin}/oauth/authorize`,
	token_endpoint: `${origin}/oauth/token`,
	registration_endpoint: `${origin}/oauth/register`,
	response_types_supported: ['code'],
	grant_types_supported: ['authorization_code', 'refresh_token'],
	code_challenge_methods_supported: ['S256'],
	scopes_supported: SCOPES,
	token_endpoint_auth_methods_supported: ['none'],
	authorization_response_iss_parameter_supported: true
});

function parseScopes(value: unknown): Scope[] {
	if (typeof value !== 'string') throw new OAuthError('invalid_scope', 'scope must be a space-separated string');
	const requested = value.trim() ? value.trim().split(/\s+/) : [];
	if (!requested.length || requested.some((scope) => !SCOPES.includes(scope as Scope))) {
		throw new OAuthError('invalid_scope', `scope must only contain: ${SCOPES.join(', ')}`);
	}
	return SCOPES.filter((scope) => requested.includes(scope));
}

function storedScopes(value: string | null | undefined): Scope[] {
	if (value === null || value === undefined) return [...ALL_SCOPES];
	try {
		return parseScopes(value);
	} catch {
		return ['read'];
	}
}

const intersect = (a: Scope[], b: Scope[]) => SCOPES.filter((scope) => a.includes(scope) && b.includes(scope));

function cleanupOAuthRows() {
	run('delete from oauth_code_scope where code not in (select code from oauth_code)');
	run('delete from oauth_grant_scope where grant_id not in (select grant_id from oauth_token)');
	run(
		`delete from oauth_used_refresh where expires_at < ? or client_id not in (select id from oauth_client)
		 or grant_id not in (select grant_id from oauth_token)`, Date.now()
	);
}

function isAllowedRedirect(value: unknown): value is string {
	if (typeof value !== 'string' || value.length > MAX_REDIRECT_BYTES || !URL.canParse(value)) return false;
	const url = new URL(value);
	const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]';
	return !url.hash && !url.username && !url.password && (url.protocol === 'https:' || (url.protocol === 'http:' && local));
}

export function register(body: unknown): Client {
	const { redirect_uris, client_name, scope } = (body ?? {}) as Record<string, unknown>;
	if (!Array.isArray(redirect_uris) || !redirect_uris.length || redirect_uris.length > 10 || !redirect_uris.every(isAllowedRedirect)) {
		throw new OAuthError('invalid_redirect_uri', 'redirect_uris must be https URLs of at most 2048 characters');
	}
	const client: Client = {
		id: randomUUID(),
		name: typeof client_name === 'string' && client_name.trim() ? client_name.trim().slice(0, 80) : t('Assistant'),
		redirect_uris,
		scopes: scope === undefined ? [...ALL_SCOPES] : parseScopes(scope)
	};
	// Registration is open by design. Forget clients that never got a token, so it cannot fill the disk.
	transaction(() => {
		run(
			`delete from oauth_client where id not in (select client_id from oauth_token)
			 and id not in (select id from oauth_client order by created_at desc limit ?)`,
			MAX_CLIENTS - 1
		);
		run('insert into oauth_client (id, name, redirect_uris, created_at) values (?, ?, ?, ?)', client.id, client.name, JSON.stringify(redirect_uris), Date.now());
		run('insert into oauth_client_scope (client_id, scope) values (?, ?)', client.id, scopeText(client.scopes));
		cleanupOAuthRows();
	});
	return client;
}

export function getClient(id: string | null): Client | undefined {
	const row = id ? get<{ id: string; name: string; redirect_uris: string; scope: string | null }>(
		`select c.id, c.name, c.redirect_uris, s.scope from oauth_client c
		 left join oauth_client_scope s on s.client_id = c.id where c.id = ?`, id
	) : undefined;
	return row && { id: row.id, name: row.name, redirect_uris: JSON.parse(row.redirect_uris), scopes: storedScopes(row.scope) };
}

export interface AuthorizeRequest { client: Client; redirectUri: string; state: string | null; challenge: string; scopes: Scope[] }

/** Throws when the request cannot be trusted enough to redirect anywhere. */
export function parseAuthorize(params: URLSearchParams, origin: string): AuthorizeRequest {
	const client = getClient(params.get('client_id'));
	if (!client) throw new OAuthError('invalid_client', t('Assistant inconnu. Supprime le connecteur puis ajoute-le à nouveau.'));
	const redirectUri = params.get('redirect_uri') ?? '';
	if (!client.redirect_uris.includes(redirectUri)) throw new OAuthError('invalid_request', 'Adresse de retour non reconnue.');
	const challenge = params.get('code_challenge') ?? '';
	if (params.get('response_type') !== 'code' || params.get('code_challenge_method') !== 'S256' || !/^[\w-]{43}$/.test(challenge)) {
		throw new OAuthError('invalid_request', t('Demande de connexion incomplète.'));
	}
	const resource = params.get('resource');
	if (resource && (resource.length > MAX_REDIRECT_BYTES || (resource.replace(/\/$/, '') !== `${origin}/mcp` && resource.replace(/\/$/, '') !== origin))) {
		throw new OAuthError('invalid_target', 'Cette demande vise un autre serveur.');
	}
	const state = params.get('state');
	if (state && state.length > MAX_STATE_BYTES) throw new OAuthError('invalid_request', 'State is too long.');
	const scopes = params.has('scope') ? parseScopes(params.get('scope')) : [...client.scopes];
	if (scopes.some((scope) => !client.scopes.includes(scope))) throw new OAuthError('invalid_scope', 'This client may not request that scope.');
	return { client, redirectUri, state, challenge, scopes };
}

export function approve(request: AuthorizeRequest, origin: string): string {
	const code = token();
	const hash = sha256(code);
	transaction(() => {
		run('delete from oauth_code where expires_at < ?', Date.now());
		cleanupOAuthRows();
		run(
			'insert into oauth_code (code, client_id, redirect_uri, challenge, expires_at) values (?, ?, ?, ?, ?)',
			hash, request.client.id, request.redirectUri, request.challenge, Date.now() + CODE_MS
		);
		run('insert into oauth_code_scope (code, scope) values (?, ?)', hash, scopeText(request.scopes));
	});
	return withParams(request, { code, iss: origin, scope: scopeText(request.scopes) });
}

export const deny = (request: AuthorizeRequest, origin: string) =>
	withParams(request, { error: 'access_denied', iss: origin });

function withParams({ redirectUri, state }: AuthorizeRequest, params: Record<string, string>): string {
	const url = new URL(redirectUri);
	for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
	if (state !== null) url.searchParams.set('state', state);
	return url.href;
}

function issue(clientId: string, grantId: string, scopes: Scope[]) {
	const access = token();
	const refresh = token();
	const now = Date.now();
	const insert = 'insert into oauth_token (token, kind, grant_id, client_id, expires_at, used_at) values (?, ?, ?, ?, ?, ?)';
	run('delete from oauth_token where expires_at < ?', now);
	run(insert, sha256(access), 'access', grantId, clientId, now + ACCESS_MS, now);
	run(insert, sha256(refresh), 'refresh', grantId, clientId, now + REFRESH_MS, now);
	run(
		`insert into oauth_grant_scope (grant_id, scope) values (?, ?)
		 on conflict (grant_id) do update set scope = excluded.scope`, grantId, scopeText(scopes)
	);
	cleanupOAuthRows();
	return { access_token: access, token_type: 'Bearer', expires_in: ACCESS_MS / 1000, refresh_token: refresh, scope: scopeText(scopes) };
}

export function exchange(form: URLSearchParams) {
	const clientId = form.get('client_id') ?? '';
	const invalid = () => new OAuthError('invalid_grant', 'The grant is invalid or expired');
	switch (form.get('grant_type')) {
		case 'authorization_code': {
			const hash = sha256(form.get('code') ?? '');
			// Taken out first: a code works once, even when the rest of the request is wrong.
			const code = get<{ client_id: string; redirect_uri: string; challenge: string; expires_at: number }>(
				'delete from oauth_code where code = ? returning *', hash
			);
			const granted = get<{ scope: string }>('select scope from oauth_code_scope where code = ?', hash);
			run('delete from oauth_code_scope where code = ?', hash);
			if (
				!code || code.expires_at < Date.now() || code.client_id !== clientId ||
				code.redirect_uri !== form.get('redirect_uri') ||
				!safeEqual(sha256(form.get('code_verifier') ?? ''), code.challenge)
			) throw invalid();
			return transaction(() => issue(clientId, randomUUID(), storedScopes(granted?.scope)));
		}
		case 'refresh_token': {
			const hash = sha256(form.get('refresh_token') ?? '');
			const old = get<{ client_id: string; grant_id: string; expires_at: number }>(
				"select * from oauth_token where token = ? and kind = 'refresh'", hash
			);
			if (!old) {
				const reused = get<{ grant_id: string; client_id: string; expires_at: number }>('select * from oauth_used_refresh where token = ?', hash);
				if (reused && reused.client_id === clientId && reused.expires_at > Date.now()) {
					transaction(() => {
						run('delete from oauth_token where grant_id = ?', reused.grant_id);
						cleanupOAuthRows();
					});
				}
				throw invalid();
			}
			if (old.expires_at < Date.now() || old.client_id !== clientId) throw invalid();
			const granted = get<{ scope: string }>('select scope from oauth_grant_scope where grant_id = ?', old.grant_id);
			return transaction(() => {
				run('delete from oauth_token where token = ?', hash);
				run(
					'insert into oauth_used_refresh (token, grant_id, client_id, expires_at) values (?, ?, ?, ?)',
					hash, old.grant_id, clientId, Date.now() + REFRESH_MS
				);
				run('update oauth_used_refresh set expires_at = ? where grant_id = ?', Date.now() + REFRESH_MS, old.grant_id);
				return issue(clientId, old.grant_id, storedScopes(granted?.scope));
			});
		}
		default:
			throw new OAuthError('unsupported_grant_type', 'Use authorization_code or refresh_token');
	}
}

/** The client behind a bearer token, or undefined. */
export function authenticate(header: string | null): AuthenticatedClient | undefined {
	const bearer = header?.match(/^Bearer (.+)$/i)?.[1];
	if (!bearer) return undefined;
	const hash = sha256(bearer);
	const found = get<{ id: string; name: string; client_scope: string | null; grant_scope: string | null }>(
		`select c.id, c.name, cs.scope client_scope, gs.scope grant_scope from oauth_token t
		 join oauth_client c on c.id = t.client_id
		 left join oauth_client_scope cs on cs.client_id = c.id
		 left join oauth_grant_scope gs on gs.grant_id = t.grant_id
		 where t.token = ? and t.kind = 'access' and t.expires_at > ?`, hash, Date.now()
	);
	if (!found) return undefined;
	run('update oauth_token set used_at = ? where token = ?', Date.now(), hash);
	return { id: found.id, name: found.name, scopes: intersect(storedScopes(found.client_scope), storedScopes(found.grant_scope)) };
}

export const connectedClients = () => {
	const rows = all<{ id: string; name: string; used_at: number; client_scope: string | null; grant_scope: string | null }>(
		`select c.id, c.name, t.used_at, cs.scope client_scope, gs.scope grant_scope from oauth_client c
		 join oauth_token t on t.client_id = c.id
		 left join oauth_client_scope cs on cs.client_id = c.id
		 left join oauth_grant_scope gs on gs.grant_id = t.grant_id
		 where t.expires_at > ? order by t.used_at desc`, Date.now()
	);
	const clients = new Map<string, { id: string; name: string; used_at: number; scopes: Scope[]; effectiveScopes: Scope[] }>();
	for (const row of rows) {
		const scopes = storedScopes(row.client_scope);
		const effective = intersect(scopes, storedScopes(row.grant_scope));
		const known = clients.get(row.id);
		if (known) {
			known.used_at = Math.max(known.used_at, row.used_at);
			known.effectiveScopes = SCOPES.filter((scope) => known.effectiveScopes.includes(scope) || effective.includes(scope));
		} else {
			clients.set(row.id, { id: row.id, name: row.name, used_at: row.used_at, scopes, effectiveScopes: effective });
		}
	}
	return [...clients.values()];
};

export function setClientScopes(clientId: string, value: unknown): boolean {
	let scopes: Scope[];
	try {
		scopes = parseScopes(value);
	} catch {
		return false;
	}
	if (!getClient(clientId)) return false;
	run(
		`insert into oauth_client_scope (client_id, scope) values (?, ?)
		 on conflict (client_id) do update set scope = excluded.scope`, clientId, scopeText(scopes)
	);
	return true;
}

export const disconnect = (clientId: string) => transaction(() => {
	run('delete from oauth_client where id = ?', clientId);
	cleanupOAuthRows();
});
