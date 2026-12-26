/** How long the app took to open on this device, for the settings. Measured by the browser, sent nowhere. */
const KEY = 'launch';

/** In seconds, from the moment the browser starts on the page: something on screen, then today's figures. */
export interface Launch {
	shown: number;
	ready: number;
	/** How long the server's answer took to come, network included. */
	server?: number;
	/** Opened from the copy kept on the device. */
	saved?: boolean;
}

let done = false;
/** Call it when today's figures are on screen. */
export function saveLaunch(saved: boolean) {
	const ready = performance.now();
	const [navigation] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
	// Back on this screen from another one: nothing was launched.
	if (done || navigation?.type !== 'navigate' || new URL(navigation.name).pathname !== '/') return;
	done = true;
	const data = performance.getEntriesByType('resource').find((r) => r.name.includes('/__data.json')) as PerformanceResourceTiming | undefined;
	const server = saved ? data && data.responseEnd - data.startTime : navigation.responseStart;
	// The first paint may still be on its way.
	setTimeout(() => {
		const shown = performance.getEntriesByName('first-contentful-paint')[0]?.startTime;
		if (shown === undefined) return;
		const launch: Launch = { shown: shown / 1000, ready: Math.max(shown, ready) / 1000, server: server === undefined ? undefined : server / 1000, saved };
		try { localStorage.setItem(KEY, JSON.stringify(launch)); } catch {}
	}, 1000);
}

export function lastLaunch(): Launch | null {
	try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; }
}
