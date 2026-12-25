import { browser } from '$app/env';
import { locale, setLocale } from '#lib/i18n/index.js';

let started = false;
/** The language comes before anything is drawn. Changed from another device, it takes a fresh page. */
export const load = async ({ data }) => {
	if (browser && started && data.locale !== locale()) location.reload();
	else await setLocale(data.locale);
	started = true;
	return data;
};
