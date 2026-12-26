/** Minimum time away before a return refreshes the screen. */
export const AWAY_MS = 60_000;

/**
 * Whether coming back to the app should refresh the screen shown.
 * A short absence on the same day does not reload: the data is still fresh.
 * An open dialog (the session celebration) keeps the screen as it is.
 */
export function shouldRefreshOnReturn(
	hiddenAt: number,
	hiddenDay: string,
	now: number,
	currentDay: string,
	dialogOpen: boolean
): boolean {
	if (dialogOpen) return false;
	if (hiddenDay !== currentDay) return true;
	return now - hiddenAt >= AWAY_MS;
}
