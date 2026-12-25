import { markVersionSeen } from '#lib/server/version.js';

/** The runner has read what is new in this version. */
export const POST = () => {
	markVersionSeen();
	return new Response(null, { status: 204 });
};
