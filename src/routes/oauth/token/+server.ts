import { exchange, OAuthError } from '#lib/server/oauth.js';
import { oauthRateLimited, readOAuthBody } from '#lib/server/oauth-http.js';

export const POST = async ({ request, getClientAddress }) => {
	const headers = { 'Cache-Control': 'no-store' };
	if (oauthRateLimited('token', getClientAddress())) {
		return Response.json({ error: 'rate_limited' }, { status: 429, headers: { ...headers, 'Retry-After': '300' } });
	}
	try {
		return Response.json(exchange(new URLSearchParams(await readOAuthBody(request, 8 * 1024))), { headers });
	} catch (error) {
		if (error instanceof OAuthError) return Response.json({ error: error.code, error_description: error.message }, { status: error.status, headers });
		throw error;
	}
};
