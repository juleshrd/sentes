import { t } from '#lib/i18n/index.js';
import { fail, redirect } from '@sveltejs/kit';
import { checkPassword, logIn, logOut, MAX_PASSWORD_LENGTH, setPassword } from '#lib/server/auth.js';
import { run } from '#lib/server/db.js';
import { connectWatch } from '#lib/server/garmin/connect.js';
import { connectCoros } from '#lib/server/coros/connect.js';
import { forgetWatch, sync, syncStatus } from '#lib/server/watch/sync.js';
import { switchLocale } from '#lib/server/locale.js';
import { connectedClients, disconnect, setClientScopes } from '#lib/server/oauth.js';
import { publicKey } from '#lib/server/push.js';
import { forget, listFacts } from '#lib/server/profile.js';
import { exportSchema, importAll, isEmpty, MAX_IMPORT_BYTES } from '#lib/server/transfer.js';
import { setChecking, versionStatus } from '#lib/server/version.js';
import { isSecureOrigin, publicOrigin } from '#lib/server/origin.js';

export const load = ({ url }) => ({
	sync: syncStatus(),
	corosFailed: url.searchParams.has('echec'),
	assistants: connectedClients(),
	mcp: `${publicOrigin(url)}/mcp`,
	facts: listFacts(),
	empty: isEmpty(),
	pushKey: publicKey(),
	version: versionStatus()
});

export const actions = {
	language: (event) => switchLocale(event),
	key: async ({ request }) => {
		const error = await connectWatch(String((await request.formData()).get('key') ?? ''));
		return error ? fail(400, { section: 'key', brand: 'garmin', message: error }) : { section: 'key', ok: true, message: t('Clé enregistrée. L’import commence.') };
	},
	coros: async ({ request, url }) => fail(502, { section: 'key', brand: 'coros', message: await connectCoros(await request.formData(), publicOrigin(url), 'reglages') }),
	watch_forget: () => {
		forgetWatch();
	},
	sync: async () => {
		await sync();
	},
	disconnect: async ({ request }) => {
		disconnect(String((await request.formData()).get('id')));
	},
	assistant_scope: async ({ request }) => {
		const form = await request.formData();
		if (!setClientScopes(String(form.get('id')), String(form.get('scope')))) {
			return fail(400, { section: 'assistants', message: t('Permissions invalides.') });
		}
		return { section: 'assistants', ok: true, message: t('Permissions enregistrées.') };
	},
	fact: async ({ request }) => {
		forget(Number((await request.formData()).get('id')));
	},
	version_check: async ({ request }) => {
		setChecking((await request.formData()).get('on') === '1');
	},
	import: async ({ request }) => {
		const form = await request.formData();
		const file = form.get('file');
		const problem = (message: string) => fail(400, { section: 'import', message });
		if (!(file instanceof File) || !file.size) return problem(t('Choisis un fichier Sentes.'));
		if (file.size > MAX_IMPORT_BYTES) return problem(t('Le fichier dépasse la limite de 4 Mo.'));
		if (!isEmpty() && form.get('replace') !== 'on') return problem(t('Coche la case pour confirmer le remplacement.'));
		let json: unknown;
		try {
			json = JSON.parse(await file.text());
		} catch {
			return problem(t('Ce fichier n’est pas un export Sentes.'));
		}
		const parsed = exportSchema.safeParse(json);
		if (!parsed.success) {
			const { path, message } = parsed.error.issues[0];
			return problem(t('Fichier refusé, à « {path} » : {problem}', { path: path.join('.'), problem: message }));
		}
		importAll(parsed.data);
		return { section: 'import', ok: true, message: t('{sessions} séances et {races} courses importées.', { sessions: parsed.data.sessions.length, races: parsed.data.races.length }) };
	},
	password: async ({ request, cookies, url, getClientAddress }) => {
		const form = await request.formData();
		const next = String(form.get('next') ?? '');
		if (next.length < 10 || next.length > MAX_PASSWORD_LENGTH) return fail(400, { section: 'password', message: t('Choisis entre 10 et 256 caractères.') });
		if ((await checkPassword(String(form.get('current') ?? ''), getClientAddress())) !== 'ok') return fail(400, { section: 'password', message: t('Mot de passe actuel incorrect.') });
		await setPassword(next);
		run('delete from login');
		logIn(cookies, isSecureOrigin(url));
		return { section: 'password', ok: true, message: t('Mot de passe changé. Tes autres appareils sont déconnectés.') };
	},
	logout: ({ cookies, setHeaders }) => {
		logOut(cookies);
		setHeaders({ 'Clear-Site-Data': '"cache", "storage"' });
		redirect(303, '/connexion');
	}
};
