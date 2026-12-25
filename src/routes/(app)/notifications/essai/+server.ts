import { t } from '#lib/i18n/index.js';
import { findDevice, sendTo, type Outcome } from '#lib/server/push.js';

/** Sends a message to the device that asks for it. */
export const POST = async ({ request }) => {
	const device = findDevice(String((await request.json().catch(() => null))?.endpoint));
	const outcome: Outcome = device
		? await sendTo(device, { title: t('Les notifications fonctionnent'), body: t('Tu recevras un message comme celui-ci après chaque activité.'), path: '/' })
		: 'gone';
	return Response.json({ outcome });
};
