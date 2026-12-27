import { region } from './i18n/index.js';

/** Calendar dates are plain `YYYY-MM-DD` strings in the runner's own time zone (the TZ variable). */
const DAY_MS = 86_400_000;
const utc = (date: string) => Date.parse(`${date}T00:00:00Z`);

export function today(now = new Date()): string {
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function isDate(value: unknown): value is string {
	return (
		typeof value === 'string' &&
		/^\d{4}-\d{2}-\d{2}$/.test(value) &&
		!Number.isNaN(utc(value)) &&
		new Date(utc(value)).toISOString().startsWith(value)
	);
}

export const addDays = (date: string, days: number) =>
	new Date(utc(date) + days * DAY_MS).toISOString().slice(0, 10);

/** The same day another year. 29 February becomes 1 March. */
export const shiftYear = (date: string, years: number) => addDays(`${Number(date.slice(0, 4)) + years}${date.slice(4, 8)}01`, Number(date.slice(8)) - 1);

export const daysBetween = (from: string, to: string) => Math.round((utc(to) - utc(from)) / DAY_MS);

/** The Monday of the week that holds `date`. */
export const weekStart = (date: string) => addDays(date, -((new Date(utc(date)).getUTCDay() + 6) % 7));

export const isWeekend = (date: string) => new Date(utc(date)).getUTCDay() % 6 === 0;
/** ISO weekday: 1 is Monday, 7 Sunday. */
export const isoWeekday = (date: string) => new Date(utc(date)).getUTCDay() || 7;

const format = (options: Intl.DateTimeFormatOptions) => {
	const formatters = new Map<string, Intl.DateTimeFormat>();
	return (date: string) => {
		const key = region();
		if (!formatters.has(key)) formatters.set(key, new Intl.DateTimeFormat(key, { timeZone: 'UTC', ...options }));
		return formatters.get(key)!.format(utc(date));
	};
};
export const longDate = format({ weekday: 'long', day: 'numeric', month: 'long' });
export const fullDate = format({ day: 'numeric', month: 'long', year: 'numeric' });
/** Of any day of the month. */
export const monthYear = format({ month: 'long', year: 'numeric' });
export const dayMonth = format({ day: 'numeric', month: 'long' });
export const shortDate = format({ day: 'numeric', month: 'short' });
export const shortDateYear = format({ day: 'numeric', month: 'short', year: 'numeric' });
export const shortMonth = format({ month: 'short' });
export const shortMonthYear = format({ month: 'short', year: 'numeric' });
export const monthLetter = format({ month: 'narrow' });
export const weekdayLong = format({ weekday: 'long' });
export const weekdayName = format({ weekday: 'short' });
export const weekdayDay = format({ weekday: 'short', day: 'numeric' });
export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
