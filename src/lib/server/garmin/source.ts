import { saveZones, readZones } from '../zones.js';
import { WatchError, type WatchSource } from '../watch/source.js';
import { readZip } from '../watch/fit.js';
import { checkOriginalFile, forgetKey, getJson, getOriginalFile, hasKey } from './client.js';
import * as map from './map.js';

const PAGE = 50;

export const garmin: WatchSource = {
	brand: 'garmin',
	isConnected: hasKey,
	forget: forgetKey,
	filesLeft: () => Infinity,

	async days(from, to) {
		const range = `startDate=${from}&endDate=${to}`;
		const [days, nights, hrv, vo2] = await Promise.all([
			getJson(`/usersummary-service/v2/dailysummaries?${range}`),
			getJson(`/sleep-service/sleep/dailySleepSummariesByDate?${range}`),
			getJson(`/hrv-service/hrv/daily/${from}/${to}`),
			getJson(`/metrics-service/metrics/maxmet/daily/${from}/${to}`)
		]);
		return [
			...map.list(days, 'data').map(map.daySummary),
			...map.list(nights, 'data').map(map.sleep),
			...map.list(hrv, 'hrvSummaries', 'data').map(map.hrv),
			...map.list(vo2, 'data').flatMap((v) => map.vo2max(v) ?? [])
		];
	},

	async *activities(from, to, size = PAGE) {
		for (let start = 0; ; start += size) {
			const query = new URLSearchParams({ start: String(start), limit: String(size), startDate: from, endDate: to });
			const page = map.list(await getJson(`/activitylist-service/activities/search/activities?${query}`), 'data', 'activities');
			yield page.flatMap((a) => map.activity(a) ?? []);
			if (page.length < size) return;
		}
	},

	/** Heart-rate zones. The rest of the sync goes on without them. */
	async extras() {
		try {
			const zones = readZones(map.list(await getJson('/biometric-service/heartRateZones/v2'), 'data', 'heartRateZones'));
			if (zones) saveZones(zones);
		} catch (error) {
			if (error instanceof WatchError && (error.isKeyRefused || error.status === 429)) throw error;
			console.warn('[sync] no heart-rate zones:', error instanceof Error ? error.message : error);
		}
		return [];
	},

	async isGone(id) {
		try {
			await checkOriginalFile(id);
			return false;
		} catch (error) {
			if (error instanceof WatchError && error.status === 404) return true;
			throw error;
		}
	},

	// The list already holds every total.
	file: async (id) => ({ ...readZip(await getOriginalFile(id)), totals: null })
};
