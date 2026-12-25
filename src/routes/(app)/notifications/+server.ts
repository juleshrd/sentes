import { t } from '#lib/i18n/index.js';
import { error } from '@sveltejs/kit';
import * as z from 'zod';
import { forgetDevice, saveDevice } from '#lib/server/push.js';
import { publicOrigin } from '#lib/server/origin.js';

const key = (length: number) => z.string().max(200).refine((k) => Buffer.from(k, 'base64url').length === length);
const schema = z.object({
	endpoint: z.url({ protocol: /^https$/ }).max(2000),
	keys: z.object({ p256dh: key(65), auth: key(16) })
});

/** Turns notifications on for a device. Called again when Settings open, in case the server lost it. */
export const POST = async ({ request, url }) => {
	const device = schema.safeParse(await request.json().catch(() => null));
	if (!device.success) error(400, t('Appareil inconnu.'));
	saveDevice({ endpoint: device.data.endpoint, ...device.data.keys, origin: publicOrigin(url) });
	return new Response(null, { status: 204 });
};

export const DELETE = async ({ request }) => {
	forgetDevice(String((await request.json().catch(() => null))?.endpoint));
	return new Response(null, { status: 204 });
};
