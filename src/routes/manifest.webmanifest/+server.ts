import { locale, t } from '#lib/i18n/index.js';

export const GET = () =>
	new Response(JSON.stringify({
		name: 'Sentes', short_name: 'Sentes', description: t('Entraînement trail et course à pied, sur ton serveur'), lang: locale(),
		id: '/', start_url: '/', display: 'standalone', background_color: '#F6F7F9', theme_color: '#F6F7F9',
		icons: [
			{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
			{ src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
			{ src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
		]
	}), { headers: { 'Content-Type': 'application/manifest+json' } });
