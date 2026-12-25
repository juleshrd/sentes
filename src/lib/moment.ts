/**
 * What Today puts first. The state of the day decides and the clock settles the rest: a run at
 * 6 a.m. brings the "done" view at 7, one at 7 p.m. at 8.
 */
import { morningMinutes, toMinutes } from './history.js';

export type Moment = 'morning' | 'day' | 'done' | 'evening';

/** The night we aim for before the target wake-up, in hours. */
export const NIGHT_HOURS = 8;
const NOON = 12 * 60;
/** The evening starts this long before bedtime, within these bounds. */
const WIND_DOWN = 120;
const EARLIEST_EVENING = 20 * 60, LATEST_EVENING = 22 * 60, USUAL_BEDTIME = 23 * 60;
/** A session that just ended keeps the screen this long, even late. */
const JUST_DONE = 120;

/** Without a sign of the night, the day before lasts until this hour, or ends this long before the wake-up target. */
const LATEST_NIGHT = 4 * 60, BEFORE_WAKING = 120;

/**
 * Past midnight, whether the runner is still in the day before: not asleep yet, as far as we know.
 * The limit is there for a watch that syncs late and for someone who does not wear one at night.
 */
export const stillUp = ({ now, done, slept, wake }: Pick<State, 'now' | 'done' | 'slept' | 'wake'>) =>
	!slept && !done && now < Math.min(LATEST_NIGHT, wake ? toMinutes(wake) - BEFORE_WAKING : LATEST_NIGHT);

/** When to sleep before getting up at `wake`, in minutes since the midnight before that evening. */
export const bedtime = (wake: string) => morningMinutes(wake) - NIGHT_HOURS * 60;

interface State {
	/** Minutes since the midnight that began the day, as is `ended`: past 1440 for someone still up. */
	now: number;
	/** Something was trained today. */
	done: boolean;
	/** When the last recording ended. Null when told without a watch. */
	ended: number | null;
	/** Last night is in. */
	slept: boolean;
	/** Tomorrow's wake-up target, `07:15`. */
	wake: string | null;
}

export function momentOf({ now, done, ended, slept, wake }: State): Moment {
	if (done && ended !== null && now - ended < JUST_DONE) return 'done';
	const evening = (wake ? bedtime(wake) : USUAL_BEDTIME) - WIND_DOWN;
	if (now >= Math.min(LATEST_EVENING, Math.max(EARLIEST_EVENING, evening))) return 'evening';
	if (done) return 'done';
	return slept && now < NOON ? 'morning' : 'day';
}
