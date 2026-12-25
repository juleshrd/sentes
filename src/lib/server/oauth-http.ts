import { OAuthError } from './oauth.js';
import { isRateLimited } from './rate-limit.js';

export async function readOAuthBody(request: Request, max: number): Promise<string> {
	const declared = Number(request.headers.get('content-length'));
	if (Number.isFinite(declared) && declared > max) throw new OAuthError('invalid_request', 'Request body is too large', 413);
	const body = await request.text();
	if (new TextEncoder().encode(body).byteLength > max) throw new OAuthError('invalid_request', 'Request body is too large', 413);
	return body;
}

export function oauthRateLimited(action: 'register' | 'token', address: string): boolean {
	const limits = { register: [10, 60_000], token: [30, 300_000] } as const;
	const [limit, window] = limits[action];
	return isRateLimited(`oauth:${action}:${address}`, limit, window);
}
