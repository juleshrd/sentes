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
const MAX_REDIRECT = 2048;
/** An assistant may send the same refresh twice at once: only a later reuse means that a token leaked. */
const REUSE_MS = 60_000;

export interface Client { id: string; name: string; redirect_uris: string[] }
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
	token_endpoint_auth_methods_supported: ['none'],
	authorization_response_iss_parameter_supported: true
});

function isAllowedRedirect(value: unknown): value is string {
	if (typeof value !== 'string' || value.length > MAX_REDIRECT || !URL.canParse(value)) return false;
	const url = new URL(value);
	const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]';
	return !url.hash && !url.username && !url.password && (url.protocol === 'https:' || (url.protocol === 'http:' && local));
}

export function register(body: unknown): Client {
	const { redirect_uris, client_name } = (body ?? {}) as Record<string, unknown>;
	if (!Array.isArray(redirect_uris) || !redirect_uris.length || redirect_uris.length > 10 || !redirect_uris.every(isAllowedRedirect)) {
		throw new OAuthError('invalid_redirect_uri', 'redirect_uris must be https URLs');
	}
	const client: Client = {
		id: randomUUID(),
		name: typeof client_name === 'string' && client_name.trim() ? client_name.trim().slice(0, 80) : t('Assistant'),
		redirect_uris
	};
	// Registration is open by design. Forget clients that never got a token, so it cannot fill the disk.
	run(
		`delete from oauth_client where id not in (select client_id from oauth_token)
		 and id not in (select id from oauth_client order by created_at desc limit ?)`,
		MAX_CLIENTS - 1
	);
	run('insert into oauth_client values (?, ?, ?, ?)', client.id, client.name, JSON.stringify(redirect_uris), Date.now());
	return client;
}

export function getClient(id: string | null): Client | undefined {
	const row = id ? get<{ id: string; name: string; redirect_uris: string }>('select * from oauth_client where id = ?', id) : undefined;
	return row && { id: row.id, name: row.name, redirect_uris: JSON.parse(row.redirect_uris) };
}

export interface AuthorizeRequest { client: Client; redirectUri: string; state: string | null; challenge: string }

/** Throws when the request cannot be trusted enough to redirect anywhere. */
export function parseAuthorize(params: URLSearchParams, origin: string): AuthorizeRequest {
	const client = getClient(params.get('client_id'));
	if (!client) throw new OAuthError('invalid_client', t('Assistant inconnu. Supprime le connecteur puis ajoute-le à nouveau.'));
	const redirectUri = params.get('redirect_uri') ?? '';
	if (!client.redirect_uris.includes(redirectUri)) throw new OAuthError('invalid_request', t('Adresse de retour non reconnue.'));
	const challenge = params.get('code_challenge') ?? '';
	if (params.get('response_type') !== 'code' || params.get('code_challenge_method') !== 'S256' || !/^[\w-]{43}$/.test(challenge)) {
		throw new OAuthError('invalid_request', t('Demande de connexion incomplète.'));
	}
	const resource = params.get('resource');
	if (resource && resource.replace(/\/$/, '') !== `${origin}/mcp` && resource.replace(/\/$/, '') !== origin) {
		throw new OAuthError('invalid_target', t('Cette demande vise un autre serveur.'));
	}
	return { client, redirectUri, state: params.get('state'), challenge };
}

export function approve(request: AuthorizeRequest, origin: string): string {
	const code = token();
	run('delete from oauth_code where expires_at < ?', Date.now());
	run('insert into oauth_code values (?, ?, ?, ?, ?)', sha256(code), request.client.id, request.redirectUri, request.challenge, Date.now() + CODE_MS);
	return withParams(request, { code, iss: origin });
}

export const deny = (request: AuthorizeRequest, origin: string) =>
	withParams(request, { error: 'access_denied', iss: origin });

function withParams({ redirectUri, state }: AuthorizeRequest, params: Record<string, string>): string {
	const url = new URL(redirectUri);
	for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
	if (state !== null) url.searchParams.set('state', state);
	return url.href;
}

function issue(clientId: string, grantId: string) {
	const access = token();
	const refresh = token();
	const now = Date.now();
	const insert = 'insert into oauth_token (token, kind, grant_id, client_id, expires_at, used_at) values (?, ?, ?, ?, ?, ?)';
	run('delete from oauth_token where expires_at < ?', now);
	run(insert, sha256(access), 'access', grantId, clientId, now + ACCESS_MS, now);
	run(insert, sha256(refresh), 'refresh', grantId, clientId, now + REFRESH_MS, now);
	return { access_token: access, token_type: 'Bearer', expires_in: ACCESS_MS / 1000, refresh_token: refresh };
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
			if (
				!code || code.expires_at < Date.now() || code.client_id !== clientId ||
				code.redirect_uri !== form.get('redirect_uri') ||
				!safeEqual(sha256(form.get('code_verifier') ?? ''), code.challenge)
			) throw invalid();
			return transaction(() => issue(clientId, randomUUID()));
		}
		case 'refresh_token': {
			const hash = sha256(form.get('refresh_token') ?? '');
			const old = get<{ kind: string; client_id: string; grant_id: string; expires_at: number; used_at: number }>(
				"select * from oauth_token where token = ? and kind in ('refresh', 'used')", hash
			);
			if (!old || old.expires_at < Date.now() || old.client_id !== clientId) throw invalid();
			if (old.kind === 'used') {
				// Two parties hold this token, and one of them stole it: both have to sign in again.
				if (Date.now() - old.used_at > REUSE_MS) run('delete from oauth_token where grant_id = ?', old.grant_id);
				throw invalid();
			}
			return transaction(() => {
				run("update oauth_token set kind = 'used', used_at = ? where token = ?", Date.now(), hash);
				return issue(clientId, old.grant_id);
			});
		}
		default:
			throw new OAuthError('unsupported_grant_type', 'Use authorization_code or refresh_token');
	}
}

/** The client behind a bearer token, or undefined. */
export function authenticate(header: string | null): { id: string; name: string } | undefined {
	const bearer = header?.match(/^Bearer (.+)$/i)?.[1];
	if (!bearer) return undefined;
	const hash = sha256(bearer);
	const found = get<{ id: string; name: string }>(
		`select c.id, c.name from oauth_token t join oauth_client c on c.id = t.client_id
		 where t.token = ? and t.kind = 'access' and t.expires_at > ?`, hash, Date.now()
	);
	if (found) run('update oauth_token set used_at = ? where token = ?', Date.now(), hash);
	return found;
}

export const connectedClients = () =>
	all<{ id: string; name: string; used_at: number }>(
		`select c.id, c.name, max(t.used_at) used_at from oauth_client c join oauth_token t on t.client_id = c.id
		 where t.expires_at > ? group by c.id order by used_at desc`, Date.now()
	);
export const disconnect = (clientId: string) => run('delete from oauth_client where id = ?', clientId);
