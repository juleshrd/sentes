import { authenticate } from '#lib/server/oauth.js';
import { assistantSeen } from '#lib/server/notices.js';
import { mcp } from '#lib/server/mcp.js';

const handler = async ({ request, url }: { request: Request; url: URL }) => {
	const client = authenticate(request.headers.get('authorization'));
	if (!client) {
		return Response.json({ error: 'invalid_token' }, {
			status: 401,
			headers: { 'WWW-Authenticate': `Bearer resource_metadata="${url.origin}/.well-known/oauth-protected-resource/mcp"` }
		});
	}
	assistantSeen();
	return mcp.fetch(request, { authInfo: { token: '', clientId: client.id, scopes: [], extra: { name: client.name } } });
};
export { handler as GET, handler as POST, handler as DELETE };
