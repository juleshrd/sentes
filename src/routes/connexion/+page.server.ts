import { t } from '#lib/i18n/index.js';
import { fail, redirect } from '@sveltejs/kit';
import { checkPassword, hasPassword, logIn } from '#lib/server/auth.js';
import { isSecureOrigin } from '#lib/server/origin.js';

/** Only paths of this app: `//host` or `/\host` would leave it. */
const safePath = (value: string | null) => (value && /^\/(?![/\\])/.test(value) ? value : '/');

export const load = ({ locals, url }) => {
	if (!hasPassword()) redirect(303, '/accueil');
	if (locals.loggedIn) redirect(303, safePath(url.searchParams.get('suite')));
};

export const actions = {
	default: async ({ request, cookies, url, getClientAddress }) => {
		const result = await checkPassword(String((await request.formData()).get('password') ?? ''), getClientAddress());
		if (result === 'locked') return fail(429, { message: t('Trop d’essais. Attends un quart d’heure.') });
		if (result === 'wrong') return fail(400, { message: t('Mot de passe incorrect.') });
		logIn(cookies, isSecureOrigin(url));
		redirect(303, safePath(url.searchParams.get('suite')));
	}
};
