import { error, redirect } from '@sveltejs/kit';
import { approve, deny, OAuthError, parseAuthorize } from '#lib/server/oauth.js';

function read(url: URL) {
	try {
		return parseAuthorize(url.searchParams, url.origin);
	} catch (e) {
		if (e instanceof OAuthError) error(400, e.message);
		throw e;
	}
}

export const load = ({ url }) => {
	const { client, redirectUri, scopes } = read(url);
	return { name: client.name, host: new URL(redirectUri).host, redirectUri, scopes };
};

export const actions = {
	default: async ({ request, url }) => {
		const asked = read(url);
		const accepted = (await request.formData()).get('choice') === 'yes';
		redirect(303, accepted ? approve(asked, url.origin) : deny(asked, url.origin), { external: true });
	}
};
