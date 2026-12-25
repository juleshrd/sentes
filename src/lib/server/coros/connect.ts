import { redirect } from '@sveltejs/kit';
import { t } from '../../i18n/index.js';
import { type From, isRegion, startSignIn } from './client.js';

/** Sends the runner to COROS. Returns a message when it cannot. */
export async function connectCoros(form: FormData, origin: string, from: From): Promise<string> {
	const region = form.get('region');
	let page: string;
	try {
		page = await startSignIn(origin, isRegion(region) ? region : 'auto', from);
	} catch (error) {
		console.error('[coros]', error instanceof Error ? error.message : error);
		return t('COROS ne répond pas. Réessaie dans quelques minutes.');
	}
	redirect(303, page, { external: true });
}
