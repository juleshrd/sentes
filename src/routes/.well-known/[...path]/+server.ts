import { error } from '@sveltejs/kit';
import { authorizationServer, protectedResource } from '#lib/server/oauth.js';

/** Clients look for these documents with or without the resource path at the end. */
const DOCUMENTS: Record<string, (origin: string) => object> = {
	'oauth-protected-resource': protectedResource,
	'oauth-protected-resource/mcp': protectedResource,
	'oauth-authorization-server': authorizationServer
};
export const GET = ({ params, url }) => {
	const build = DOCUMENTS[params.path];
	if (!build) error(404, 'Not found');
	return Response.json(build(url.origin), { headers: { 'Access-Control-Allow-Origin': '*' } });
};
