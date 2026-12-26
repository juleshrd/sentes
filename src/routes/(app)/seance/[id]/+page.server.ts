import { t } from '#lib/i18n/index.js';
import { error } from '@sveltejs/kit';
import { circuitsOf } from '#lib/server/circuits.js';
import { lastTime } from '#lib/server/feelings.js';
import { fuelTests, getFuel, listProducts, sodiumOf } from '#lib/server/nutrition.js';
import { rewardFor } from '#lib/server/rewards/index.js';
import { viewSessions } from '#lib/server/overview.js';
import { routeDetailsOf } from '#lib/server/routes.js';
import { repsOf } from '#lib/server/reps.js';
import { getSession } from '#lib/server/sessions.js';
import { heartZones, zoneBounds } from '#lib/server/zones.js';

export const load = ({ params }) => {
	const id = Number(params.id);
	const found = Number.isSafeInteger(id) ? getSession(id) : undefined;
	if (!found) error(404, t('Cette séance n’existe plus.'));
	const session = viewSessions(found.date, found.date).sessions.find((s) => s.id === id)!;
	const zones = heartZones();
	const details = routeDetailsOf(session.activities);
	const fuel = getFuel(id);
	const products = listProducts();
	/** The last time something was taken before this session: where to start from. */
	const tried = session.done || !fuel ? undefined : fuelTests().findLast((f) => f.date < found.date && f.gh && f.gut !== null);
	return {
		session,
		bounds: zones && zoneBounds(zones),
		reward: rewardFor(`s${id}`, found.date),
		tracks: session.activities.map((a) => details.get(a.id)?.track ?? null),
		lines: session.activities.map((a) => details.get(a.id)?.line ?? null),
		reps: repsOf(session.blocks, session.activities),
		circuits: circuitsOf(session.blocks),
		fuel,
		tried: tried && { session_id: tried.session_id, gh: tried.gh!, gut: tried.gut!, symptoms: tried.symptoms ?? [] },
		before: session.done ? null : lastTime(session),
		sodium_mg: fuel ? sodiumOf(fuel.items, products) : null,
		products: products.filter((p) => p.stock !== 0 && p.carbs_g)
	};
};
