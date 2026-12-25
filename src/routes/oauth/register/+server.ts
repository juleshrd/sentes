import { OAuthError, register } from '#lib/server/oauth.js';

export const POST = async ({ request }) => {
	try {
		const client = register(await request.json().catch(() => null));
		return Response.json({
			client_id: client.id,
			client_name: client.name,
			redirect_uris: client.redirect_uris,
			grant_types: ['authorization_code', 'refresh_token'],
			response_types: ['code'],
			token_endpoint_auth_method: 'none'
		}, { status: 201, headers: { 'Cache-Control': 'no-store' } });
	} catch (error) {
		if (error instanceof OAuthError) return Response.json({ error: error.code, error_description: error.message }, { status: error.status });
		throw error;
	}
};
