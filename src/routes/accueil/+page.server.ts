import { fail, redirect } from '@sveltejs/kit';
import { claimPassword, hasPassword, isSetupCode, logIn } from '#lib/server/auth.js';
import { locale, t } from '#lib/i18n/index.js';
import { setSetting } from '#lib/server/db.js';
import { connectCoros } from '#lib/server/coros/connect.js';
import { connectWatch } from '#lib/server/garmin/connect.js';
import { pastImport, syncStatus } from '#lib/server/watch/sync.js';
import { switchLocale } from '#lib/server/locale.js';
import { connectedClients } from '#lib/server/oauth.js';
import { hasPlan } from '#lib/server/sessions.js';
import { getSurface, setSurface } from '#lib/server/road.js';
import { SURFACES } from '#lib/terrain.js';
import { listSkills } from '#lib/server/skills.js';
import { lastBrief, morningTime } from '#lib/server/wake.js';

export const load = ({ url }) => {
	const code = url.searchParams.get('code');
	if (!hasPassword()) return { step: 0, codeOk: isSetupCode(code), code };
	return {
		step: Math.min(5, Math.max(1, Number(url.searchParams.get('etape')) || 1)),
		mcp: `${url.origin}/mcp`,
		sync: syncStatus(),
		past: pastImport(),
		corosFailed: url.searchParams.has('echec'),
		assistants: connectedClients().map((c) => c.name),
		hasPlan: hasPlan(),
		surface: getSurface(),
		skills: [...listSkills().keys()],
		morning: { time: morningTime(), last: lastBrief() }
	};
};

export const actions = {
	surface: async ({ request, locals }) => {
		if (!locals.loggedIn) return fail(403, { message: t('Connecte-toi d’abord.') });
		const asked = (await request.formData()).get('surface');
		const chosen = SURFACES.find((s) => s === asked);
		if (chosen) setSurface(chosen);
	},
	language: async (event) => {
		if (hasPassword() && !event.locals.loggedIn) return fail(403, { message: t('Connecte-toi d’abord.') });
		return switchLocale(event);
	},
	password: async ({ request, cookies, url }) => {
		const form = await request.formData();
		const password = String(form.get('password') ?? '');
		if (!isSetupCode(String(form.get('code') ?? '').trim())) return fail(403, { message: t('Code d’installation incorrect.') });
		if (password.length < 10) return fail(400, { message: t('Choisis au moins 10 caractères.') });
		if (!(await claimPassword(password))) return fail(403, { message: t('Code d’installation incorrect.') });
		setSetting('locale', locale());
		logIn(cookies, url.protocol === 'https:');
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
		return fail(502, { brand: 'coros', message: await connectCoros(await request.formData(), url.origin, 'accueil') });
	}
};
