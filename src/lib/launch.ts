/** How long the app took to open on this device, for the settings. Measured by the browser, sent nowhere. */
const KEY = 'launch';

/** In seconds, from the moment the browser starts on the page: something on screen, then today's figures. */
export interface Launch { shown: number; ready: number }

let done = false;
/** Call it when today's figures are on screen. */
export function saveLaunch() {
	const ready = performance.now();
	const [navigation] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
	// Back on this screen from another one: nothing was launched.
	if (done || navigation?.type !== 'navigate' || new URL(navigation.name).pathname !== '/') return;
	done = true;
	// The first paint may still be on its way.
	setTimeout(() => {
		const shown = performance.getEntriesByName('first-contentful-paint')[0]?.startTime;
		if (shown === undefined) return;
		const launch: Launch = { shown: shown / 1000, ready: Math.max(shown, ready) / 1000 };
		try { localStorage.setItem(KEY, JSON.stringify(launch)); } catch {}
	}, 1000);
}

export function lastLaunch(): Launch | null {
	try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; }
}
