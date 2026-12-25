import type { SessionType } from './types.js';

interface Planned { date: string; type: SessionType; done: number | boolean }
interface Recorded { date: string; sport: string }

/** Days of planned rest when the runner trained after all. A walk leaves a rest day as it is. */
export function brokenRests(sessions: Planned[], extra: Recorded[]): Set<string> {
	const active = new Set([
		...sessions.filter((s) => s.done && s.type !== 'Repos').map((s) => s.date),
		...extra.filter((a) => !/walking/.test(a.sport)).map((a) => a.date)
	]);
	return new Set(sessions.filter((s) => s.type === 'Repos' && active.has(s.date)).map((s) => s.date));
}

/** Without the rests that did not happen: a day shows what was done, not both. */
export const withoutBrokenRests = <T extends Planned>(sessions: T[], extra: Recorded[]): T[] => {
	const broken = brokenRests(sessions, extra);
	return sessions.filter((s) => s.type !== 'Repos' || !broken.has(s.date));
};
