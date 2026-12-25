import { t } from '#lib/i18n/index.js';
import { error } from '@sveltejs/kit';
import { circuitsOf } from '#lib/server/circuits.js';
import { getFuel, listProducts } from '#lib/server/nutrition.js';
import { rewardFor } from '#lib/server/rewards/index.js';
import { viewSessions } from '#lib/server/overview.js';
import { getLine } from '#lib/server/routes.js';
import { getActivity, getSession } from '#lib/server/sessions.js';
import { heartZones, zoneBounds } from '#lib/server/zones.js';
import type { Track } from '#lib/types.js';

export const load = ({ params }) => {
	const id = Number(params.id);
	const found = Number.isSafeInteger(id) ? getSession(id) : undefined;
	if (!found) error(404, t('Cette séance n’existe plus.'));
	const session = viewSessions(found.date, found.date).sessions.find((s) => s.id === id)!;
	const zones = heartZones();
	return {
		session,
		bounds: zones && zoneBounds(zones),
		reward: rewardFor(`s${id}`, found.date),
		tracks: session.activities.map((a) => JSON.parse(getActivity(a.id)?.track ?? 'null') as Track | null),
		lines: session.activities.map((a) => getLine(a.id)),
		circuits: circuitsOf(session.blocks),
		fuel: getFuel(id),
		products: listProducts().filter((p) => p.stock !== 0 && p.carbs_g)
	};
};
