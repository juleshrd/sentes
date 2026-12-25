import { t } from '#lib/i18n/index.js';
import { error } from '@sveltejs/kit';
import { viewSessions } from '#lib/server/overview.js';
import { getLine } from '#lib/server/routes.js';
import { weekToShare } from '#lib/server/rewards/index.js';
import { getActivity } from '#lib/server/sessions.js';
import type { Track } from '#lib/types.js';

export const load = ({ params }) => {
	const found = getActivity(params.id);
	if (!found) error(404, t('Cette activité n’existe pas.'));
	const { track, ...activity } = found;
	const session = viewSessions(activity.date, activity.date).sessions.find((s) => s.activities.some((a) => a.id === activity.id));
	// Garmin puts the town in front of the sport: the story already shows it.
	const name = activity.place && activity.name.startsWith(`${activity.place} `) ? activity.name.slice(activity.place.length).replace(/^[\s-]+/, '') : activity.name;
	return {
		activity, title: session?.title ?? name, type: session?.type ?? null, line: getLine(activity.id),
		track: JSON.parse(track ?? 'null') as Track | null,
		week: session ? weekToShare(activity.date) : null
	};
};
