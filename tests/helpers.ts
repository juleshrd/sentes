import { saveActivity } from '#lib/server/watch/sync.js';
import type { Activity } from '#lib/types.js';

export function activity(over: Partial<Activity> & { id: string; date: string }): Activity {
	const a: Activity = {
		source: 'garmin', source_id: over.id, start: `${over.date} 08:00`, name: 'Course à pied', sport: 'running', place: null,
		distance_m: 8000, duration_s: 2700, moving_s: null, gain_m: 60, loss_m: null, hr: 138, hr_max: 150, speed: 2.9, gap_speed: null,
		cadence: null, power: null, kcal: null, te: null, te_anaerobic: null, z1: 0, z2: 0, z3: 0, z4: 0, z5: 0, ...over
	};
	saveActivity(a);
	return a;
}
