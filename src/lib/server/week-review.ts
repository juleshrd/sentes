/** The week in review: what was planned, done, felt and slept, next to the runner's usual, and what their assistant makes of it. */
import { addDays, today, weekStart } from '../dates.js';
import type { WeekReview } from '../types.js';
import { all, get, upsert } from './db.js';
import { weekSummary } from './overview.js';
import { daysBetweenDates } from './recovery.js';

const USUAL_WEEKS = 4;
/** Under these, "usual" would be one good night or one good run. */
const MIN_WEEKS = 2, MIN_NIGHTS = 7, MIN_RATINGS = 3;

/** Rounded mean of at least `min` values, else null. */
function mean(values: (number | null)[], min = 1, digits = 0): number | null {
	const known = values.filter((v) => v !== null);
	if (known.length < min) return null;
	return Number((known.reduce((a, b) => a + b, 0) / known.length).toFixed(digits));
}

type Summary = ReturnType<typeof weekSummary>;
const ratings = (week: Summary) => week.sessions.map((s) => (s.done ? s.rating : null));
const nights = (days: { sleep_s: number | null }[]) => days.map((d) => d.sleep_s || null);

/** How a week felt and was slept. Its training totals are in `weekSummary`. */
export function weekFeel(week: Summary) {
	const days = daysBetweenDates(week.start, addDays(week.start, 6));
	return {
		rating: mean(ratings(week), 1, 1),
		rated: ratings(week).filter((r) => r !== null).length,
		sleep_s: mean(nights(days)),
		nights: nights(days).filter((s) => s !== null).length,
		hrv: mean(days.map((d) => d.hrv)),
		rhr: mean(days.map((d) => d.rhr))
	};
}

/** The same figures over the four weeks before, each left out until there is enough to call it usual. */
function usualBefore(start: string) {
	const weeks = Array.from({ length: USUAL_WEEKS }, (_, i) => weekSummary(addDays(start, -7 * (i + 1))));
	const days = daysBetweenDates(addDays(start, -7 * USUAL_WEEKS), addDays(start, -1));
	return {
		// A week off says nothing of what a normal one holds.
		done_min: mean(weeks.map((w) => w.done_min || null), MIN_WEEKS),
		rating: mean(weeks.flatMap(ratings), MIN_RATINGS, 1),
		sleep_s: mean(nights(days), MIN_NIGHTS),
		hrv: mean(days.map((d) => d.hrv), MIN_NIGHTS),
		rhr: mean(days.map((d) => d.rhr), MIN_NIGHTS)
	};
}

export const getWeekReview = (date: string) => get<WeekReview>('select * from week_review where start = ?', weekStart(date));
export const listWeekReviews = () => all<WeekReview>('select * from week_review order by start');

/** Replaces the review of the week that holds `week`. */
export function saveWeekReview({ week, text, adjust }: { week: string; text: string; adjust?: string }, author: string) {
	const start = weekStart(week);
	upsert('week_review', 'start', { start, text, adjust: adjust ?? null, author, written_at: Date.now() });
}

/** Everything about the week that holds `date`, for the screen and for assistants. */
export function weekReport(date: string, now = today()) {
	const week = weekSummary(date);
	const { sessions, extra: _, ...totals } = week;
	return {
		...totals,
		...weekFeel(week),
		missed: sessions.filter((s) => s.type !== 'Repos' && !s.done && s.date < now).map(({ date, type, title }) => ({ date, type, title })),
		usual: usualBefore(week.start),
		review: getWeekReview(week.start) ?? null
	};
}

/** The review to point at on `date`: written that day or the day before. */
export function freshReview(date: string) {
	const last = get<WeekReview>('select * from week_review order by start desc limit 1');
	return last && today(new Date(last.written_at)) >= addDays(date, -1) ? { start: last.start, text: last.text } : null;
}

/** A suggestion still to be turned into a proposal: once one was made, or the week has passed, there is nothing left to ask. */
export const awaitsProposal = ({ start, adjust, written_at }: WeekReview, now = today()) =>
	!!adjust && start >= addDays(weekStart(now), -7) && !get('select 1 from proposal where created_at >= ?', written_at);
