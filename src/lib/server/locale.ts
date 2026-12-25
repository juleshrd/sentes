import { redirect, type RequestEvent } from '@sveltejs/kit';
import { isLocale, preferredLocale, setLocale } from '../i18n/index.js';
import { hasPassword } from './auth.js';
import { getSetting, setSetting } from './db.js';

/** What was chosen, or the LOCALE variable. An instance from before there was a choice is in French. */
export async function startLocale() {
	const chosen = getSetting('locale') ?? process.env.LOCALE;
	await setLocale(isLocale(chosen) ? chosen : 'fr');
}

/** Before anyone has claimed the instance or chosen, it speaks the language of the browser. */
export async function guessLocale(request: Request) {
	if (hasPassword() || getSetting('locale') || process.env.LOCALE) return;
	await setLocale(preferredLocale(request.headers.get('accept-language')));
}

/** The form action behind the language buttons. Comes back to the same page, loaded afresh. */
export async function switchLocale({ request, url }: Pick<RequestEvent, 'request' | 'url'>): Promise<never> {
	const next = (await request.formData()).get('locale');
	if (isLocale(next)) {
		setSetting('locale', next);
		await setLocale(next);
	}
	const search = new URLSearchParams(url.searchParams);
	search.delete('/language');
	redirect(303, url.pathname + (search.size ? `?${search}` : ''));
}
