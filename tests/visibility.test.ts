import { describe, expect, it } from 'vitest';
import { AWAY_MS, shouldRefreshOnReturn } from '#lib/visibility.js';

describe('coming back to the app', () => {
	const NOON = new Date(2030, 0, 15, 12).getTime(), MIDNIGHT = new Date(2030, 0, 16).getTime();
	it('leaves a screen seen a moment ago', () => {
		expect(shouldRefreshOnReturn(NOON, NOON + 5000, false)).toBe(false);
		expect(shouldRefreshOnReturn(NOON, NOON + AWAY_MS - 1, false)).toBe(false);
	});
	it('refreshes it after a minute away', () => expect(shouldRefreshOnReturn(NOON, NOON + AWAY_MS, false)).toBe(true));
	it('refreshes it when the day has changed, even after a moment', () => expect(shouldRefreshOnReturn(MIDNIGHT - 1000, MIDNIGHT + 1000, false)).toBe(true));
	it('always refreshes Today', () => expect(shouldRefreshOnReturn(NOON, NOON + 5000, true)).toBe(true));
});
