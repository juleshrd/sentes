import { error } from '@sveltejs/kit';
import { authorizationServer, protectedResource } from '#lib/server/oauth.js';
import { publicOrigin } from '#lib/server/origin.js';

/** Clients look for these documents with or without the resource path at the end. */
const DOCUMENTS: Record<string, (origin: string) => object> = {
	'oauth-protected-resource': protectedResource,
	'oauth-protected-resource/mcp': protectedResource,
	'oauth-authorization-server': authorizationServer
};
export const GET = ({ params, url }) => {
	const build = DOCUMENTS[params.path];
	if (!build) error(404, 'Not found');
	return Response.json(build(publicOrigin(url)), { headers: { 'Access-Control-Allow-Origin': '*' } });
};
