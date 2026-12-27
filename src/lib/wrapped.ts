/** What the story and its pictures both show: a year as calendars. */
import { addDays, isoWeekday } from './dates.js';

export interface MonthGrid {
	month: number;
	/** Empty cells before the first. */
	lead: number;
	/** 0 for a day off, up to 3 for a long one. */
	days: number[];
}

export function calendarOf(year: number, days: { date: string; seconds: number }[]): MonthGrid[] {
	const done = new Map(days.map((d) => [d.date, d.seconds]));
	// Shades that fit the runner: a third of their active days in each.
	const sorted = days.map((d) => d.seconds).sort((a, b) => a - b);
	const [short, long] = [1 / 3, 2 / 3].map((share) => sorted[Math.floor(sorted.length * share)] ?? 0);
	const level = (s: number | undefined) => (s === undefined ? 0 : s < short ? 1 : s < long ? 2 : 3);
	return Array.from({ length: 12 }, (_, month) => {
		const first = `${year}-${String(month + 1).padStart(2, '0')}-01`;
		const list: number[] = [];
		for (let date = first; date.slice(0, 7) === first.slice(0, 7); date = addDays(date, 1)) list.push(level(done.get(date)));
		return { month, lead: isoWeekday(first) - 1, days: list };
	});
}
