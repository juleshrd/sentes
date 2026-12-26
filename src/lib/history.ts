/** The periods of the history screens. The keys are the words of the address. */
import { addDays, capitalize, daysBetween, monthLetter, monthYear, shortDate, shortDateYear, shortMonth, shortMonthYear, weekStart, weekdayName } from './dates.js';
import { t, type Message } from './i18n/index.js';

export const VIEWS = {
	semaine: { label: 'Semaine', bucket: 'day' },
	mois: { label: 'Mois', bucket: 'day' },
	trimestre: { label: '3 mois', bucket: 'week' },
	semestre: { label: '6 mois', bucket: 'week' },
	annee: { label: 'Année', bucket: 'month' },
	tout: { label: 'Tout', bucket: 'year' }
} as const satisfies Record<string, { label: Message; bucket: 'day' | 'week' | 'month' | 'year' }>;
export type View = keyof typeof VIEWS;
export const isView = (value: unknown): value is View => typeof value === 'string' && Object.hasOwn(VIEWS, value);

/** What each kind of screen lets one choose. Training needs weeks to say anything. */
export const DAILY_VIEWS: readonly View[] = ['semaine', 'mois', 'semestre', 'annee', 'tout'];
export const TRAINING_VIEWS: readonly View[] = ['mois', 'trimestre', 'semestre', 'annee', 'tout'];
const WEEKS: Partial<Record<View, number>> = { trimestre: 13, semestre: 26 };

export interface Span { from: string; to: string }

const monthStart = (date: string) => `${date.slice(0, 7)}-01`;
/** The first of the month, `months` away from the month of `date`. */
function shiftMonth(date: string, months: number): string {
	const index = Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1 + months;
	return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}-01`;
}

/** The period of a view that ends with the week, month or year of `date`. `first` is where everything starts. */
export function spanOf(view: View, date: string, first: string | null = null): Span {
	if (view === 'tout') return { from: `${(first ?? date).slice(0, 4)}-01-01`, to: `${date.slice(0, 4)}-12-31` };
	if (view === 'semaine') return { from: weekStart(date), to: addDays(weekStart(date), 6) };
	const weeks = WEEKS[view];
	if (weeks) return { from: addDays(weekStart(date), (1 - weeks) * 7), to: addDays(weekStart(date), 6) };
	return { from: shiftMonth(date, view === 'mois' ? 0 : -11), to: addDays(shiftMonth(date, 1), -1) };
}

/** A date in the period before, or after, for `spanOf`. */
export const stepDate = (span: Span, view: View, direction: -1 | 1) =>
	direction < 0 ? addDays(span.from, -1) : view === 'annee' ? shiftMonth(span.to, 12) : WEEKS[view] ? addDays(span.to, WEEKS[view] * 7) : addDays(span.to, 1);

/** What each bar of the chart covers. */
export function bucketsOf(view: View, { from, to }: Span): Span[] {
	const { bucket } = VIEWS[view];
	if (bucket === 'month') return Array.from({ length: 12 }, (_, i) => ({ from: shiftMonth(from, i), to: addDays(shiftMonth(from, i + 1), -1) }));
	if (bucket === 'year') return Array.from({ length: Number(to.slice(0, 4)) - Number(from.slice(0, 4)) + 1 }, (_, i) => Number(from.slice(0, 4)) + i).map((year) => ({ from: `${year}-01-01`, to: `${year}-12-31` }));
	const size = bucket === 'week' ? 7 : 1;
	return Array.from({ length: (daysBetween(from, to) + 1) / size }, (_, i) => ({ from: addDays(from, i * size), to: addDays(from, (i + 1) * size - 1) }));
}

/** Minutes since midnight of the evening before the night, so that 23:30 comes before 00:30. */
export const eveningMinutes = (time: string) => {
	const minutes = toMinutes(time);
	return minutes < 12 * 60 ? minutes + 24 * 60 : minutes;
};
/** The same clock for getting up, always on the day after. */
export const morningMinutes = (time: string) => toMinutes(time) + 24 * 60;
export const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export function clockTime(minutes: number): string {
	const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
	return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** The name of a whole period, e.g. "21 déc. – 27 déc. 2026". */
export function spanLabel(view: View, { from, to }: Span): string {
	if (view === 'mois') return capitalize(monthYear(from));
	if (view === 'tout') return from.slice(0, 4) === to.slice(0, 4) ? from.slice(0, 4) : `${from.slice(0, 4)} – ${to.slice(0, 4)}`;
	return view === 'annee' ? `${shortMonthYear(from)} – ${shortMonthYear(to)}` : `${from.slice(0, 4) === to.slice(0, 4) ? shortDate(from) : shortDateYear(from)} – ${shortDateYear(to)}`;
}

/** The name of one bar. */
export const bucketLabel = (view: View, { from, to }: Span): string =>
	view === 'tout' ? from.slice(0, 4) : view === 'annee' ? capitalize(monthYear(from)) : VIEWS[view].bucket === 'week' ? t('Semaine du {date}', { date: shortDate(from) }) : `${capitalize(weekdayName(from))} ${shortDate(to)}`;

/** The same in a table, where a heading already says that these are weeks. */
export const rowLabel = (view: View, span: Span): string => (VIEWS[view].bucket === 'week' ? shortDate(span.from) : bucketLabel(view, span));

/** Under the bars: every weekday, one day in seven, each new month. More than `narrow` years are shortened. */
export function ticksOf(view: View, buckets: Span[], narrow = 8): string[] {
	return buckets.map(({ from }, i) => {
		if (view === 'semaine') return weekdayName(from);
		if (view === 'mois') return i % 7 === 0 ? String(i + 1) : '';
		if (view === 'annee') return monthLetter(from);
		if (view === 'tout') return buckets.length > narrow ? `’${from.slice(2, 4)}` : from.slice(0, 4);
		return i > 0 && from.slice(0, 7) !== buckets[i - 1].from.slice(0, 7) ? shortMonth(from) : '';
	});
}

export interface Grid { max: number; lines: number[] }
/** Two to four round lines that hold the highest value. */
export function gridFor(highest: number, floor: number): Grid {
	const top = Math.max(highest, floor);
	const power = 10 ** Math.floor(Math.log10(top / 3));
	const step = [1, 2, 2.5, 5, 10].map((n) => n * power).find((n) => n * 3 >= top)!;
	const count = Math.ceil(top / step);
	return { max: count * step, lines: Array.from({ length: count }, (_, i) => (i + 1) * step) };
}

/** Kilometres of a bar: the runs at the bottom, everyday life on top. */
export function movementParts({ distance, run }: { distance: number | null; run: number | null }) {
	const ran = (run ?? 0) / 1000;
	const total = Math.max(ran, (distance ?? 0) / 1000);
	return [...(ran ? [{ from: 0, to: ran }] : []), ...(total > ran ? [{ from: ran, to: total, shade: 2 as const }] : [])];
}
