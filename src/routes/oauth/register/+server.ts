import { OAuthError, register } from '#lib/server/oauth.js';
import { oauthRateLimited, readOAuthBody } from '#lib/server/oauth-http.js';

export const POST = async ({ request, getClientAddress }) => {
	const headers = { 'Cache-Control': 'no-store' };
	if (oauthRateLimited('register', getClientAddress())) {
		return Response.json({ error: 'rate_limited' }, { status: 429, headers: { ...headers, 'Retry-After': '60' } });
	}
	try {
		const body = await readOAuthBody(request, 16 * 1024);
		let metadata: unknown = null;
		try {
			metadata = JSON.parse(body);
		} catch {
			metadata = null;
		}
		const client = register(metadata);
		return Response.json({
			client_id: client.id,
			client_name: client.name,
			redirect_uris: client.redirect_uris,
			scope: client.scopes.join(' '),
			grant_types: ['authorization_code', 'refresh_token'],
			response_types: ['code'],
			token_endpoint_auth_method: 'none'
		}, { status: 201, headers });
	} catch (error) {
		if (error instanceof OAuthError) return Response.json({ error: error.code, error_description: error.message }, { status: error.status, headers });
		throw error;
	}
};
