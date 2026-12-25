import { t } from '#lib/i18n/index.js';
import { error } from '@sveltejs/kit';
import { toGpx } from '#lib/server/routes.js';
import { getActivity } from '#lib/server/sessions.js';

export const GET = ({ params }) => {
	const activity = getActivity(params.id);
	const gpx = activity && toGpx(activity);
	if (!gpx) error(404, t('Cette sortie n’a pas de trace GPS.'));
	return new Response(gpx, {
		headers: { 'Content-Type': 'application/gpx+xml', 'Content-Disposition': `attachment; filename="sentes-${activity.date}.gpx"`, 'Cache-Control': 'no-store' }
	});
};
