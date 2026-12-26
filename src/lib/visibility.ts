import { today } from './dates.js';

/** Minimum time away before a return refreshes the screen. */
export const AWAY_MS = 60_000;

/**
 * Whether coming back to the app should refresh the screen shown.
 * A short absence on the same day does not reload: the data is still fresh.
 * Today does at every return: the runner has often just told the assistant about a session.
 */
export const shouldRefreshOnReturn = (hiddenAt: number, now: number, onToday: boolean) =>
	onToday || now - hiddenAt >= AWAY_MS || today(new Date(hiddenAt)) !== today(new Date(now));
