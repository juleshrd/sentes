/**
 * What the runner says again and again, tied to where it happens. A session without a word on
 * something says nothing about it, so these are counts among the sessions they told, never a cause.
 */
import { addDays, daysBetween } from '../dates.js';
import { TAG_TONES } from '../labels.js';
import type { Session, SessionTag, SessionType } from '../types.js';
import { isRated, sessionsBetween } from './sessions.js';

const WEEKS = 6;
/** Said less often than this, it is a day, not a habit. */
const RECURS = 3;
/** Sessions of the same kind to look back on, not further than this many days. */
const LAST_ONES = 5, LOOK_BACK = 120;

const isTold = (s: Session) => s.type !== 'Repos' && !!s.done && (isRated(s) || s.effort !== null || s.tags.length > 0);

export interface Feeling {
	tag: SessionTag;
	count: number;
	/** The kind of session most of them belong to, and how many of that kind were told. Null when it is spread out. */
	where: { type: SessionType; count: number; of: number } | null;
	/** Oldest first: whether it was said that week. */
	weeks: boolean[];
}

/** Over the last six weeks, what calls for care first. */
export function recurringFeelings(date: string): Feeling[] {
	const from = addDays(date, 1 - WEEKS * 7);
	const told = sessionsBetween(from, date).filter(isTold);
	return [...new Set(told.flatMap((s) => s.tags))]
		.map((tag): Feeling => {
			const said = told.filter((s) => s.tags.includes(tag));
			const [type, same] = [...Map.groupBy(said, (s) => s.type)].sort((a, b) => b[1].length - a[1].length)[0];
			const weeks = Array<boolean>(WEEKS).fill(false);
			for (const s of said) weeks[Math.floor(daysBetween(from, s.date) / 7)] = true;
			return {
				tag, count: said.length, weeks,
				where: same.length >= RECURS && same.length * 3 >= said.length * 2 ? { type, count: same.length, of: told.filter((s) => s.type === type).length } : null
			};
		})
		.filter(({ count }) => count >= RECURS)
		.sort((a, b) => Number(TAG_TONES[b.tag] === 'effort') - Number(TAG_TONES[a.tag] === 'effort') || b.count - a.count || a.tag.localeCompare(b.tag));
}

/** Before a session: the last one of its kind, and what went wrong in several of them. */
export function lastTime({ type, date }: Pick<Session, 'type' | 'date'>) {
	if (type === 'Repos' || type === 'Course') return null;
	const same = sessionsBetween(addDays(date, -LOOK_BACK), addDays(date, -1)).filter((s) => s.type === type && isTold(s)).slice(-LAST_ONES);
	const last = same.at(-1);
	if (!last) return null;
	const watch = [...new Set(same.flatMap((s) => s.tags))]
		.filter((tag) => TAG_TONES[tag] === 'effort')
		.map((tag) => ({ tag, count: same.filter((s) => s.tags.includes(tag)).length }))
		.filter(({ count }) => count >= 2)
		.sort((a, b) => b.count - a.count);
	return { last: { id: last.id, title: last.title, date: last.date, rating: last.rating, effort: last.effort }, watch: watch.slice(0, 2), of: same.length };
}
