import type { Message } from './i18n/index.js';

/** The journal lists everything that was done. These are the ways to narrow it down. */
export const FILTERS = {
	'course-a-pied': 'Course à pied',
	renfo: 'Renfo',
	competitions: 'Compétitions',
	'sorties-longues': 'Sorties longues',
	qualite: 'Qualité',
	escaliers: 'Escaliers',
	tapis: 'Tapis',
	marche: 'Rando et marche',
	natation: 'Natation',
	velo: 'Vélo',
	autres: 'Autres sports'
} as const satisfies Record<string, Message>;
export type Filter = keyof typeof FILTERS;
/** Always offered. The others appear once there is something to show. */
export const MAIN_FILTERS: Filter[] = ['course-a-pied', 'renfo', 'competitions'];
export const isFilter = (value: unknown): value is Filter => typeof value === 'string' && Object.hasOwn(FILTERS, value);

export interface JournalEntry {
	key: string;
	href: string;
	date: string;
	title: string;
	place: string | null;
	seconds: number | null;
	distance_m: number | null;
	gain_m: number | null;
	rating: number | null;
	/** What was counted: `2 tours`, `7 montées`. */
	count: string | null;
	filters: Filter[];
	/** The route as an SVG path, in a `THUMBNAIL` box. */
	path: string | null;
	/** The route is still to be fetched from the watch. */
	waiting: boolean;
	/** An illustrated exercise of the strength circuit. */
	exercise: string | null;
}

export interface JournalMonth {
	/** `YYYY-MM` */
	month: string;
	/** Totals of the whole month for the chosen filter, even when some of it is on the next page. */
	total: { sessions: number; seconds: number; run_m: number; other_m: number };
	entries: JournalEntry[];
}
