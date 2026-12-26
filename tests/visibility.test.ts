import { describe, expect, it } from 'vitest';
import { AWAY_MS, shouldRefreshOnReturn } from '#lib/visibility.js';

describe('shouldRefreshOnReturn', () => {
	it('does not refresh after a few seconds away on the same day', () => {
		expect(shouldRefreshOnReturn(1_000, '2025-01-15', 5_000, '2025-01-15', false)).toBe(false);
		expect(shouldRefreshOnReturn(1_000, '2025-01-15', AWAY_MS - 1, '2025-01-15', false)).toBe(false);
	});

	it('refreshes after a minute away on the same day', () => {
		expect(shouldRefreshOnReturn(1_000, '2025-01-15', 1_000 + AWAY_MS, '2025-01-15', false)).toBe(true);
		expect(shouldRefreshOnReturn(1_000, '2025-01-15', 1_000 + AWAY_MS + 30_000, '2025-01-15', false)).toBe(true);
	});

	it('refreshes when the day has changed, even after a short absence', () => {
		expect(shouldRefreshOnReturn(1_000, '2025-01-15', 5_000, '2025-01-16', false)).toBe(true);
	});

	it('does not refresh when a dialog is open, whatever the delay or day', () => {
		expect(shouldRefreshOnReturn(1_000, '2025-01-15', 1_000 + AWAY_MS + 30_000, '2025-01-15', true)).toBe(false);
		expect(shouldRefreshOnReturn(1_000, '2025-01-15', 5_000, '2025-01-16', true)).toBe(false);
	});
});
