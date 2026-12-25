import { browser } from '$app/env';
import { locale, setLocale } from '#lib/i18n/index.js';

if (browser && 'serviceWorker' in navigator) {
	const schedule = () => {
		window.setTimeout(() => {
			void navigator.serviceWorker.register('/service-worker.js', { type: 'module' }).catch(() => {});
		}, 1000);
	};
	if (document.readyState === 'complete') schedule();
	else window.addEventListener('load', schedule, { once: true });
}

let started = false;
/** The language comes before anything is drawn. Changed from another device, it takes a fresh page. */
export const load = async ({ data }) => {
	if (browser && started && data.locale !== locale()) location.reload();
	else await setLocale(data.locale);
	started = true;
	return data;
};
