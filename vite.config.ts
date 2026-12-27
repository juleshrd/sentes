import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

const MAPS = ['https://tiles.openfreemap.org', 'https://data.geopf.fr'] as const;

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				runes: ({ filename }) => (filename.includes('node_modules') ? undefined : true)
			},
			adapter: adapter({ precompress: true }),
			serviceWorker: { register: false },
			// Small stylesheets travel inside the HTML rather than as separate render-blocking
			// requests: on a phone's first open, each saved round trip counts. The HTML is
			// no-store and the pages the service worker saves carry their styles, so nothing
			// is lost offline; the CSP already allows inline styles.
			inlineStyleThreshold: 4096,
			// Maps are the only thing the browser fetches elsewhere. No form-action: signing an
			// assistant in ends with a redirect to that assistant.
			csp: {
				directives: {
					'default-src': ['self'],
					'script-src': ['self'],
					'style-src': ['self', 'unsafe-inline'],
					'img-src': ['self', 'data:', 'blob:', ...MAPS],
					'font-src': ['self', 'data:'],
					'connect-src': ['self', ...MAPS],
					'worker-src': ['self', 'blob:'],
					'object-src': ['none'],
					'base-uri': ['self'],
					'frame-ancestors': ['none']
				}
			},
			// The built-in check would also reject OAuth token requests, which are sent
			// server to server without an Origin header. hooks.server.ts does the check
			// for every other route.
			csrf: { trustedOrigins: ['*'] }
		})
	],
	build: {
		// Inline small assets as base64 to save HTTP requests on slow connections.
		assetsInlineLimit: 4096,
		// Report compressed sizes so regressions are visible in CI logs.
		reportCompressedSize: true
	},
	test: { include: ['tests/**/*.test.ts'], environment: 'node', isolate: false }
});
