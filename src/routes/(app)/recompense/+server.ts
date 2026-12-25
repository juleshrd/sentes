import { t } from '#lib/i18n/index.js';
import { error } from '@sveltejs/kit';
import * as z from 'zod';
import { markSeen } from '#lib/server/rewards/index.js';

const schema = z.object({
	key: z.string().regex(/^[as][\w-]{1,80}$/),
	kinds: z.array(z.string().regex(/^[a-z-]{1,20}$/)).max(3)
});

/** The runner has seen the end of a session: do not offer it again. */
export const POST = async ({ request }) => {
	const seen = schema.safeParse(await request.json().catch(() => null));
	if (!seen.success) error(400, t('Séance inconnue.'));
	markSeen(seen.data.key, seen.data.kinds);
	return new Response(null, { status: 204 });
};
