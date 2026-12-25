/**
 * Client for COROS's official MCP server, the only access it gives to individuals. Sentes signs in like
 * an assistant would (OAuth 2, public client, PKCE) and only calls tools that read.
 * https://github.com/coroslab/COROS-MCP
 */
import { decrypt, encrypt, safeEqual, sha256, token as randomToken } from '../crypto.js';
import { deleteSetting, getSetting, setSetting } from '../db.js';
import { WatchError } from '../watch/source.js';
import { decodeBase64Limited, FileLimitError, MAX_COROS_RESPONSE_BYTES, MAX_FIT_BYTES, readLimitedText } from '../watch/limits.js';

export class CorosError extends WatchError {}

const TIMEOUT_MS = 30_000;
const SCOPE = 'openid offline_access mcp.tools';
const SIGN_IN_MS = 15 * 60_000;
const RENEW_BEFORE_MS = 3_600_000;

/** An account lives in one region. The common address picks one from where the server is. */
const REGIONS = { auto: 'https://mcp.coros.com', eu: 'https://mcpeu.coros.com', us: 'https://mcpus.coros.com', cn: 'https://mcpcn.coros.com' } as const;
export type Region = keyof typeof REGIONS;
export const isRegion = (value: unknown): value is Region => typeof value === 'string' && Object.hasOwn(REGIONS, value);
const addressOf = (region: Region) => process.env.COROS_MCP_URL ?? REGIONS[region];

/** Where the runner started from, to bring them back there. */
export type From = 'accueil' | 'reglages';
interface Pending { state: string; verifier: string; issuer: string; clientId: string; redirect: string; from: From; at: number }
interface Access { issuer: string; clientId: string; access: string; refresh: string; expiresAt: number }

function readSealed<T>(key: string): T | undefined {
	const sealed = getSetting(key);
	return sealed ? JSON.parse(decrypt(sealed)) : undefined;
}
const seal = (key: string, value: Pending | Access) => setSetting(key, encrypt(JSON.stringify(value)));

export const isConnected = () => getSetting('coros_access') !== undefined;
export function forget() {
	session = undefined;
	deleteSetting('coros_access');
}

const send = (url: string, init: RequestInit = {}) => fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) });

const postJson = (url: string, body: object, headers: Record<string, string> = {}) =>
	send(url, { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });

/** The regional server behind an address. Everything after that goes to this one: a token is worth nothing elsewhere. */
async function findIssuer(address: string): Promise<string> {
	const response = await send(`${address}/.well-known/openid-configuration`, { headers: { Accept: 'application/json' } });
	if (!response.ok) throw new CorosError(response.status, `COROS answered HTTP ${response.status} for its configuration`);
	const { issuer } = (await response.json()) as { issuer?: string };
	if (!issuer || !URL.canParse(issuer)) throw new CorosError(502, 'COROS did not name its server');
	const { origin, protocol, hostname } = new URL(issuer);
	const isTheirs = protocol === 'https:' && (hostname === 'coros.com' || hostname.endsWith('.coros.com'));
	if (!isTheirs && origin !== new URL(address).origin) throw new CorosError(502, 'COROS named a server that is not its own');
	return origin;
}

/** Registers this instance with COROS and returns the page where the runner signs in. */
export async function startSignIn(origin: string, region: Region, from: From): Promise<string> {
	const issuer = await findIssuer(addressOf(region));
	const redirect = `${origin}/coros/retour`;
	const response = await postJson(`${issuer}/connect/register`, {
		client_name: 'Sentes', redirect_uris: [redirect], grant_types: ['authorization_code', 'refresh_token'],
		response_types: ['code'], scope: SCOPE, token_endpoint_auth_method: 'none'
	});
	const { client_id: clientId } = response.ok ? ((await response.json()) as { client_id?: string }) : {};
	if (!clientId) throw new CorosError(response.ok ? 502 : response.status, `COROS did not register the app (HTTP ${response.status})`);

	const pending: Pending = { state: randomToken(), verifier: randomToken(), issuer, clientId, redirect, from, at: Date.now() };
	seal('coros_pending', pending);
	return `${issuer}/oauth2/authorize?${new URLSearchParams({
		response_type: 'code', client_id: clientId, redirect_uri: redirect, scope: SCOPE, state: pending.state,
		code_challenge: sha256(pending.verifier), code_challenge_method: 'S256', resource: `${issuer}/mcp`
	})}`;
}

export const signInFrom = (): From => readSealed<Pending>('coros_pending')?.from ?? 'reglages';

/** The runner is back from COROS. A sign-in serves once. */
export async function finishSignIn(code: string | null, state: string | null) {
	const pending = readSealed<Pending>('coros_pending');
	deleteSetting('coros_pending');
	if (!pending || !state || !safeEqual(state, pending.state) || Date.now() - pending.at > SIGN_IN_MS) throw new CorosError(400, 'This sign-in is unknown or too old');
	if (!code) throw new CorosError(400, 'COROS sent the runner back without a code');
	const { issuer, clientId, redirect, verifier } = pending;
	const access = await askToken(issuer, clientId, { grant_type: 'authorization_code', code, redirect_uri: redirect, code_verifier: verifier });
	session = undefined;
	seal('coros_access', access);
}

async function askToken(issuer: string, clientId: string, params: Record<string, string>, refresh?: string): Promise<Access> {
	const response = await send(`${issuer}/oauth2/token`, {
		method: 'POST', headers: { Accept: 'application/json' }, body: new URLSearchParams({ client_id: clientId, ...params })
	});
	const answer = (await response.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string };
	// `invalid_grant` comes with HTTP 400, and means that the runner has to sign in again.
	if (!response.ok) throw new CorosError(answer.error === 'invalid_grant' || answer.error === 'invalid_client' ? 401 : response.status, `COROS refused the token (HTTP ${response.status})`);
	const next = answer.refresh_token ?? refresh;
	if (!answer.access_token || !next) throw new CorosError(502, 'COROS sent an incomplete token');
	return { issuer, clientId, access: answer.access_token, refresh: next, expiresAt: Date.now() + (Number(answer.expires_in) || 3600) * 1000 };
}

let renewing: Promise<Access> | undefined;

/** Pass the token that was just refused to get another one. */
async function getAccess(refused?: string): Promise<Access> {
	if (renewing) return renewing;
	const known = readSealed<Access>('coros_access');
	if (!known) throw new CorosError(401, 'COROS is not connected');
	if (known.access !== refused && known.expiresAt - Date.now() > RENEW_BEFORE_MS) return known;
	// COROS changes the refresh token at each use and refuses the old one: never two at once, and saved straight away.
	renewing = askToken(known.issuer, known.clientId, { grant_type: 'refresh_token', refresh_token: known.refresh }, known.refresh)
		.then((access) => {
			// Unless the runner disconnected, or signed in again, in the meantime.
			if (readSealed<Access>('coros_access')?.refresh === known.refresh) seal('coros_access', access);
			return access;
		})
		.finally(() => (renewing = undefined));
	return renewing;
}

interface Content { type: string; text?: string; resource?: { blob?: string } }
interface Answer { result?: { content?: Content[]; isError?: boolean; protocolVersion?: string }; error?: { code: number; message: string } }
let session: { id: string | null; version: string } | undefined;

async function rpc(method: string, params: object, retry = true): Promise<NonNullable<Answer['result']>> {
	const { issuer, access } = await getAccess();
	const response = await postJson(`${issuer}/mcp`, { jsonrpc: '2.0', id: 1, method, params }, {
		Accept: 'application/json, text/event-stream', Authorization: `Bearer ${access}`,
		...(session && { 'MCP-Protocol-Version': session.version }), ...(session?.id && { 'Mcp-Session-Id': session.id })
	});
	if (response.status === 401 && retry) {
		await getAccess(access);
		return rpc(method, params, false);
	}
	if (!response.ok) throw new CorosError(response.status, `COROS answered HTTP ${response.status} for ${method}`);
	let body: string;
	try {
		body = await readLimitedText(response, MAX_COROS_RESPONSE_BYTES);
	} catch (error) {
		if (error instanceof FileLimitError) throw new CorosError(413, error.message);
		throw error;
	}
	const { result, error } = readAnswer(body);
	if (error) throw new CorosError(502, `COROS answered “${error.message}”`);
	if (!result) throw new CorosError(502, 'COROS sent an empty answer');
	if (method === 'initialize') session = { id: response.headers.get('mcp-session-id'), version: result.protocolVersion ?? PROTOCOL };
	return result;
}

/** Plain JSON, or the same thing as an event stream. */
function readAnswer(body: string): Answer {
	const messages = /^\s*\{/.test(body)
		? [body]
		: body.replaceAll('\r\n', '\n').split('\n\n').map((event) => event.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trimStart()).join('\n'));
	for (const message of messages) {
		try {
			const answer = JSON.parse(message) as Answer;
			if (answer.result || answer.error) return answer;
		} catch {
			// A comment or a ping between two events.
		}
	}
	return {};
}

const PROTOCOL = '2025-06-18';

async function callTool(name: string, args: Record<string, string | number>): Promise<{ text: string; content: Content[]; failed: boolean }> {
	const call = () => rpc('tools/call', { name, arguments: args });
	const open = () => rpc('initialize', { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: 'Sentes', version: '1' } });
	if (!session) await open();
	const { content = [], isError = false } = await call().catch(async (error) => {
		// A session the server no longer knows.
		if (!(error instanceof CorosError) || error.status !== 404) throw error;
		session = undefined;
		await open();
		return call();
	});
	return { content, text: content.map((c) => unwrap(c.text ?? '')).join('\n').replaceAll('\r\n', '\n'), failed: isError };
}

/** COROS wraps its texts in JSON a second time. */
function unwrap(text: string): string {
	if (!text.startsWith('"')) return text;
	try {
		const inner: unknown = JSON.parse(text);
		return typeof inner === 'string' ? inner : text;
	} catch {
		return text;
	}
}

const PASSING = /temporar|unavailable|try again|time[d ]?\s?out|busy|too many|internal|system error/i;

/** The text a tool answers with. Empty when it has nothing, or does not know this account's watch. */
export async function ask(tool: string, args: Record<string, string | number> = {}): Promise<string> {
	const { text, failed } = await callTool(tool, args);
	if (failed && PASSING.test(text)) throw new CorosError(503, `COROS could not answer ${tool}`);
	if (failed) console.warn(`[coros] ${tool} refused the question`);
	return failed ? '' : text;
}

const FILE_LIMIT = /limit|quota|exceed|too many/i;

/** The original recording. COROS gives 50 a day for all the apps of an account. */
export async function getFile(labelId: string, sportType: number): Promise<Uint8Array> {
	const { content, text, failed } = await callTool('downloadActivityFitFiles', { labelId, sportType });
	const blob = content.find((c) => c.resource?.blob)?.resource?.blob;
	if (blob) {
		try {
			return decodeBase64Limited(blob, MAX_FIT_BYTES);
		} catch (error) {
			if (error instanceof FileLimitError) throw new CorosError(413, error.message);
			throw error;
		}
	}
	if (FILE_LIMIT.test(text)) throw new CorosError(429, 'COROS gives no more recordings today');
	if (failed && PASSING.test(text)) throw new CorosError(503, 'COROS could not send the recording');
	throw new CorosError(404, 'COROS has no recording for this activity');
}
