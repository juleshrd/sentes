import { describe, expect, it } from 'vitest';
import { usesCache } from '../src/service-worker/policy.js';

const origin = 'https://sentes.example';
const known = new Set(['/_app/immutable/app.js', '/icon.svg']);

describe('offline cache policy', () => {
	it.each(['/', '/plan', '/forme', '/course', '/activite/garmin-1', '/activite/garmin-1/carte', '/reglages/export', '/seance/1'])(
		'keeps personal page %s out of the cache', (path) => {
			expect(usesCache(new Request(origin + path), origin, known)).toBe(false);
		}
	);

	it('caches only known static assets fetched from the same origin', () => {
		expect(usesCache(new Request(`${origin}/_app/immutable/app.js`), origin, known)).toBe(true);
		expect(usesCache(new Request(`${origin}/icon.svg`), origin, known)).toBe(true);
		expect(usesCache(new Request(`${origin}/missing.js`), origin, known)).toBe(false);
		expect(usesCache(new Request(`https://other.example/_app/immutable/app.js`), origin, known)).toBe(false);
		expect(usesCache(new Request(`${origin}/icon.svg`, { method: 'POST' }), origin, known)).toBe(false);
	});
});
