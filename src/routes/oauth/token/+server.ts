import { exchange, OAuthError } from '#lib/server/oauth.js';

export const POST = async ({ request }) => {
	const headers = { 'Cache-Control': 'no-store' };
	try {
		return Response.json(exchange(new URLSearchParams(await request.text())), { headers });
	} catch (error) {
		if (error instanceof OAuthError) return Response.json({ error: error.code, error_description: error.message }, { status: error.status, headers });
		throw error;
	}
};
