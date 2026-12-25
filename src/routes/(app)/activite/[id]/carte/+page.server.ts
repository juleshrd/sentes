import { t } from '#lib/i18n/index.js';
import { error, redirect } from '@sveltejs/kit';
import { viewSessions } from '#lib/server/overview.js';
import { getLine } from '#lib/server/routes.js';
import { getActivity } from '#lib/server/sessions.js';
import type { Track } from '#lib/types.js';

export const load = ({ params }) => {
	const found = getActivity(params.id);
	if (!found) error(404, t('Cette activité n’existe pas.'));
	const { track, ...activity } = found;
	const line = getLine(activity.id);
	if (!line) redirect(303, `/activite/${activity.id}`);
	const session = viewSessions(activity.date, activity.date).sessions.find((s) => s.activities.some((a) => a.id === activity.id));
	return {
		activity, line,
		track: JSON.parse(track ?? 'null') as Track | null,
		title: session?.title ?? activity.name,
		detail: session ? `/seance/${session.id}` : `/activite/${activity.id}`
	};
};
