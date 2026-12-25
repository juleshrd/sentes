import { authenticate } from '#lib/server/oauth.js';
import { assistantSeen } from '#lib/server/notices.js';
import { mcp } from '#lib/server/mcp.js';
import { isRateLimited } from '#lib/server/rate-limit.js';

const handler = async ({ request, url }: { request: Request; url: URL }) => {
	const client = authenticate(request.headers.get('authorization'));
	if (!client) {
		return Response.json({ error: 'invalid_token' }, {
			status: 401,
			headers: { 'WWW-Authenticate': `Bearer resource_metadata="${url.origin}/.well-known/oauth-protected-resource/mcp"` }
		});
	}
	if (isRateLimited(`mcp:${client.id}`, 120, 60_000)) {
		return Response.json({ error: 'rate_limited' }, { status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': '60' } });
	}
	assistantSeen();
	return mcp.fetch(request, { authInfo: { token: '', clientId: client.id, scopes: client.scopes, extra: { name: client.name } } });
};
export { handler as GET, handler as POST, handler as DELETE };
