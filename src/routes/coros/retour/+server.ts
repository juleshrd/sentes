import { redirect } from '@sveltejs/kit';
import { finishSignIn, signInFrom } from '#lib/server/coros/client.js';
import { useWatch } from '#lib/server/watch/sync.js';

/** COROS sends the runner back here after they sign in. */
export const GET = async ({ url }) => {
	const from = signInFrom();
	try {
		await finishSignIn(url.searchParams.get('code'), url.searchParams.get('state'));
	} catch (error) {
		console.error('[coros]', error instanceof Error ? error.message : error);
		redirect(303, from === 'accueil' ? '/accueil?etape=1&montre=coros&echec' : '/reglages?montre=coros&echec#garmin');
	}
	useWatch('coros');
	redirect(303, from === 'accueil' ? '/accueil?etape=2' : '/reglages#garmin');
};
