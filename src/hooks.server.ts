import { redirect } from '@sveltejs/kit';
import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { locale } from '#lib/i18n/index.js';
import { hasPassword, isLoggedIn, setupCode } from '#lib/server/auth.js';
import { seedDemo } from '#lib/server/demo.js';
import { refill } from '#lib/server/plan.js';
import { startSchedule } from '#lib/server/watch/sync.js';
import { appSeen } from '#lib/server/notices.js';
import { guessLocale, startLocale } from '#lib/server/locale.js';
import { explored } from '#lib/server/explored.js';
import { startVersionCheck } from '#lib/server/version.js';

export const init: ServerInit = async () => {
	await startLocale();
	if (process.env.DEMO === '1') await seedDemo();
	if (!hasPassword()) setupCode();
	// An update may match recordings with the plan in a better way.
	refill();
	startSchedule();
	startVersionCheck();
	// Ready before the first visit.
	explored();
};

/** Reached by assistants, without a cookie: they check their own token. */
const MACHINE = ['/mcp', '/oauth/token', '/oauth/register', '/.well-known/'];
const OPEN = [...MACHINE, '/connexion', '/skills/', '/sante', '/manifest.webmanifest'];

/** The address of the app, when it is set. Any other address that leads here is an old one. */
const HOME = process.env.ORIGIN && URL.canParse(process.env.ORIGIN) ? new URL(process.env.ORIGIN) : undefined;

const matches = (path: string, prefixes: string[]) =>
	prefixes.some((p) => (p.endsWith('/') ? path.startsWith(p) : path === p));

export const handle: Handle = async ({ event, resolve }) => {
	const { pathname, search, origin } = event.url;
	const { method, headers } = event.request;

	// Pages move to the current address. Assistants connected before the move keep
	// working on the old one, and the health check comes in by IP.
	const reading = method === 'GET' || method === 'HEAD';
	if (HOME && reading && headers.get('host') !== HOME.host && !matches(pathname, [...MACHINE, '/sante'])) {
		return new Response(null, { status: 308, headers: { Location: HOME.origin + pathname + search } });
	}

	if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS' && !matches(pathname, MACHINE)) {
		if (headers.get('origin') !== origin) return new Response('Cross-site request refused', { status: 403 });
	}

	await guessLocale(event.request);
	event.locals.loggedIn = isLoggedIn(event.cookies);
	if (event.locals.loggedIn && reading && event.route.id !== null && !matches(pathname, OPEN)) appSeen();
	if (!event.locals.loggedIn && !matches(pathname, OPEN) && event.route.id !== null) {
		// Until a password exists, /accueil checks the setup code itself.
		if (pathname !== '/accueil' || hasPassword()) {
			if (!hasPassword()) redirect(303, '/accueil');
			redirect(303, `/connexion?suite=${encodeURIComponent(pathname + search)}`);
		}
	}

	const response = await resolve(event, { transformPageChunk: ({ html }) => html.replace('%lang%', locale()) });
	response.headers.set('X-Content-Type-Options', 'nosniff');
	response.headers.set('Referrer-Policy', 'same-origin');
	response.headers.set('X-Frame-Options', 'DENY');
	if (HOME?.protocol === 'https:') response.headers.set('Strict-Transport-Security', 'max-age=31536000');
	if (response.headers.get('content-type')?.startsWith('text/html')) {
		response.headers.set('Cache-Control', 'no-store');
	} else if (pathname.startsWith('/_app/immutable/')) {
		// Build-stamped assets: cache forever, they change hash with each release.
		response.headers.set('Cache-Control', 'public, max-age=31536000, immutable');
	} else if (pathname === '/inter-latin.woff2' || pathname.startsWith('/icon') || pathname === '/cretes.svg' || pathname === '/manifest.webmanifest') {
		// Static assets that rarely change.
		response.headers.set('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
	}
	return response;
};
