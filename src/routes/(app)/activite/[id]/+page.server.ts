import { t } from '#lib/i18n/index.js';
import { error } from '@sveltejs/kit';
import { zoneTimes } from '#lib/server/effort.js';
import { viewSessions } from '#lib/server/overview.js';
import { getLine } from '#lib/server/routes.js';
import { getActivity } from '#lib/server/sessions.js';
import { heartZones, zoneBounds } from '#lib/server/zones.js';
import type { Track } from '#lib/types.js';

export const load = ({ params }) => {
	const found = getActivity(params.id);
	if (!found) error(404, t('Cette activité n’existe pas.'));
	const { track, ...activity } = found;
	const extra = viewSessions(activity.date, activity.date).extra.some((a) => a.id === activity.id);
	const limits = heartZones();
	return { activity, extra, bounds: limits && zoneBounds(limits), track: JSON.parse(track ?? 'null') as Track | null, line: getLine(activity.id), zones: zoneTimes([activity]) };
};
