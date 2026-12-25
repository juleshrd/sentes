import type { Climb, Track, TrackPoint } from '../types.js';
import type { Sample as Recorded } from './watch/fit.js';

type Sample = Recorded & { altitude: number };

const MIN_GAIN_M = 15;
/** How far the ground may drop before a climb counts as over. */
const TOLERANCE_M = 5;
const MAX_POINTS = 240;

/** Barometers jitter by a metre or so: average elevation over about 60 m of running. */
function smooth(samples: Sample[]): number[] {
	const out: number[] = [];
	let from = 0, to = 0, sum = 0;
	for (const { distance } of samples) {
		while (to < samples.length && samples[to].distance <= distance + 30) sum += samples[to++].altitude;
		while (samples[from].distance < distance - 30) sum -= samples[from++].altitude;
		out.push(sum / (to - from));
	}
	return out;
}

export function findClimbs(samples: Sample[], elevation = smooth(samples)): Climb[] {
	const climbs: Climb[] = [];
	let low = 0, high = 0;
	const close = () => {
		const gain = elevation[high] - elevation[low];
		const length = samples[high].distance - samples[low].distance;
		if (gain < MIN_GAIN_M || length <= 0) return;
		const rates = samples.slice(low, high + 1).flatMap((s) => s.hr ?? []);
		climbs.push({
			from_m: Math.round(samples[low].distance),
			to_m: Math.round(samples[high].distance),
			gain_m: Math.round(gain),
			grade: Math.round((gain / length) * 1000) / 10,
			hr: rates.length ? Math.round(rates.reduce((a, b) => a + b, 0) / rates.length) : null,
			duration_s: samples[high].time - samples[low].time
		});
	};
	for (let i = 1; i < samples.length; i++) {
		if (elevation[i] > elevation[high]) high = i;
		else if (elevation[high] - elevation[i] > TOLERANCE_M && high > low) {
			close();
			low = high = i;
		}
		// Not climbing yet: the foot of the next climb is the lowest, latest point.
		if (elevation[i] <= elevation[low]) low = high = i;
	}
	if (samples.length) close();
	return climbs;
}

export function buildTrack(recorded: Recorded[]): Track | null {
	const samples = recorded.filter((s): s is Sample => s.altitude !== null);
	if (samples.length < 20 || samples.at(-1)!.distance < 500) return null;
	const elevation = smooth(samples);
	const step = Math.max(1, (samples.length - 1) / (MAX_POINTS - 1));
	const points: TrackPoint[] = [];
	for (let i = 0; Math.round(i) < samples.length; i += step) {
		const s = samples[Math.round(i)];
		points.push([Math.round(s.distance), Math.round(elevation[Math.round(i)] * 10) / 10, s.hr, s.time - samples[0].time]);
	}
	return { points, climbs: findClimbs(samples, elevation) };
}
