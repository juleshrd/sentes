import { get } from '#lib/server/db.js';

/** For the container's health check. */
export const GET = () => {
	get('select 1');
	return new Response('ok');
};
