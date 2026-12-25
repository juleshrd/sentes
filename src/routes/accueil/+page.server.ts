import { fail, redirect } from '@sveltejs/kit';
import { claimPassword, hasPassword, isSetupCode, logIn, MAX_PASSWORD_LENGTH } from '#lib/server/auth.js';
import { clearRateLimit, isRateLimited } from '#lib/server/rate-limit.js';
import { isSecureOrigin, publicOrigin } from '#lib/server/origin.js';
import { locale, t } from '#lib/i18n/index.js';
import { setSetting } from '#lib/server/db.js';
import { connectCoros } from '#lib/server/coros/connect.js';
import { connectWatch } from '#lib/server/garmin/connect.js';
import { syncStatus } from '#lib/server/watch/sync.js';
import { switchLocale } from '#lib/server/locale.js';
import { connectedClients } from '#lib/server/oauth.js';
import { hasPlan } from '#lib/server/sessions.js';
import { listSkills } from '#lib/server/skills.js';
import { lastBrief, morningTime } from '#lib/server/wake.js';

export const load = ({ url }) => {
	const code = url.searchParams.get('code');
	if (!hasPassword()) return { step: 0, codeOk: isSetupCode(code), code };
	return {
		step: Math.min(5, Math.max(1, Number(url.searchParams.get('etape')) || 1)),
		mcp: `${publicOrigin(url)}/mcp`,
		sync: syncStatus(),
		corosFailed: url.searchParams.has('echec'),
		assistants: connectedClients().map((c) => c.name),
		hasPlan: hasPlan(),
		skills: [...listSkills().keys()],
		morning: { time: morningTime(), last: lastBrief() }
	};
};

export const actions = {
	language: async (event) => {
		if (hasPassword() && !event.locals.loggedIn) return fail(403, { message: t('Connecte-toi d’abord.') });
		return switchLocale(event);
	},
	password: async ({ request, cookies, url, getClientAddress }) => {
		const bucket = `setup:${getClientAddress()}`;
		if (isRateLimited(bucket, 8, 15 * 60_000)) return fail(429, { message: t('Trop d’essais. Attends un quart d’heure.') });
		const form = await request.formData();
		const password = String(form.get('password') ?? '');
		if (!isSetupCode(String(form.get('code') ?? '').trim())) return fail(403, { message: t('Code d’installation incorrect.') });
		if (password.length < 10 || password.length > MAX_PASSWORD_LENGTH) return fail(400, { message: t('Choisis entre 10 et 256 caractères.') });
		if (!await claimPassword(password)) return fail(403, { message: t('Code d’installation incorrect.') });
		clearRateLimit(bucket);
		setSetting('locale', locale());
		logIn(cookies, isSecureOrigin(url));
		redirect(303, '/accueil?etape=1');
	},
	key: async ({ request, locals }) => {
		if (!locals.loggedIn) return fail(403, { message: t('Connecte-toi d’abord.') });
		const message = await connectWatch(String((await request.formData()).get('key') ?? ''));
		if (message) return fail(400, { brand: 'garmin', message });
		redirect(303, '/accueil?etape=2');
	},
	coros: async ({ request, locals, url }) => {
		if (!locals.loggedIn) return fail(403, { message: t('Connecte-toi d’abord.') });
		return fail(502, { brand: 'coros', message: await connectCoros(await request.formData(), publicOrigin(url), 'accueil') });
	}
};
