import { expect, it } from 'vitest';
import { tabState } from '#lib/nav.js';

const PLAN = /^\/(plan|seances|seance|activite)\b/;

it('lights the tapped tab at once, while aria-current stays on the shown page', () => {
	// On Today, the runner taps Calendar: the tab lights up before the server answers.
	const tapped = tabState('/', '/plan', '/plan', PLAN);
	expect(tapped.lit).toBe(true);
	expect(tapped.pending).toBe(true);
	expect(tapped.current).toBeUndefined();
	// The page still shown keeps aria-current, but does not look lit anymore.
	const shown = tabState('/', '/plan', '/', undefined);
	expect(shown.lit).toBe(false);
	expect(shown.pending).toBe(false);
	expect(shown.current).toBe('page');
});

it('lights the shown page again when the navigation goes away', () => {
	// The navigation failed or was cancelled: to is back to the shown path.
	const state = tabState('/', '/', '/', undefined);
	expect(state.lit).toBe(true);
	expect(state.pending).toBe(false);
	expect(state.current).toBe('page');
});

it('moves the light when another tab is tapped meanwhile', () => {
	// The runner tapped Calendar, then Race before the first page arrived.
	const abandoned = tabState('/', '/course', '/plan', PLAN);
	expect(abandoned.lit).toBe(false);
	expect(abandoned.pending).toBe(false);
	const chosen = tabState('/', '/course', '/course', /^\/(course|nutrition|paliers)\b/);
	expect(chosen.lit).toBe(true);
	expect(chosen.pending).toBe(true);
});

it('lights the tab that owns a sub-page, as before', () => {
	// A session page belongs to the Calendar tab, whether arriving or already shown.
	const arriving = tabState('/', '/seance/42', '/plan', PLAN);
	expect(arriving.lit).toBe(true);
	expect(arriving.pending).toBe(true);
	expect(arriving.current).toBeUndefined();
	const shown = tabState('/seance/42', '/seance/42', '/plan', PLAN);
	expect(shown.lit).toBe(true);
	expect(shown.pending).toBe(false);
	expect(shown.current).toBe('true');
});
