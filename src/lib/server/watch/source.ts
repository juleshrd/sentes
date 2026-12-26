/** What a brand of watch has to provide. Scheduling, saving and retrying are the same for all: see `sync.ts`. */
import type { Activity, Day } from '../../types.js';
import type { Recording } from './fit.js';

export const BRANDS = { garmin: 'Garmin', coros: 'COROS' } as const;
export type Brand = keyof typeof BRANDS;

/** A field left out is one the brand did not give this time: it never erases a value. */
export type DayRow = Partial<Day> & { date: string };
type Named = 'id' | 'source' | 'source_id' | 'date' | 'start' | 'name' | 'sport' | 'duration_s';
export type ActivityRow = Pick<Activity, Named> & Partial<Activity>;

export interface WatchSource {
	brand: Brand;
	isConnected(): boolean;
	forget(): void;
	days(from: string, to: string): Promise<DayRow[]>;
	/** By pages, latest first. `size` is how many are wanted in the first one. */
	activities(from: string, to: string, size?: number): AsyncGenerator<ActivityRow[]>;
	/** Once per sync, what does not depend on a period. */
	extras(): Promise<DayRow[]>;
	/** Whether an activity left the account. Without it, nothing is ever removed for this brand. */
	isGone?(sourceId: string): Promise<boolean>;
	/** How many original files may be asked for now. */
	filesLeft(): number;
	file(sourceId: string): Promise<Recording>;
}

export class WatchError extends Error {
	constructor(readonly status: number, message: string) {
		super(message);
	}
	/** The access was refused: only the owner can fix that, by connecting again. */
	get isKeyRefused() {
		return this.status === 401 || this.status === 403;
	}
}
