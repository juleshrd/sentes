/** A proposal read back before the runner decides: an outline for a long one, every detail for a short one or a period. */
import { addDays, weekStart } from '../dates.js';
import type { Change, Proposal } from './plan.js';
import { getSession } from './sessions.js';

/** Above this, the details come one period at a time. */
export const DETAIL_LIMIT = 60;

/** Dates a change touches, both ends included. A moved session counts where it was and where it goes. */
function datesOf(change: Change): string[] {
	switch (change.op) {
		case 'add': return [change.session.date];
		case 'update': return [getSession(change.session_id)?.date, change.set.date].filter((d) => d !== undefined);
		case 'delete': return [getSession(change.session_id)?.date].filter((d) => d !== undefined);
		case 'shift': return [change.from, change.to, addDays(change.from, change.days), addDays(change.to, change.days)];
		case 'week': return [weekStart(change.week.start), addDays(weekStart(change.week.start), 6)];
	}
}

const touches = (change: Change, from: string, to: string) => {
	const dates = datesOf(change).sort();
	// A change to a session that is gone has no date: show it rather than hide it.
	return !dates.length || (dates[0] <= to && dates.at(-1)! >= from);
};

function detail(change: Change) {
	if (change.op !== 'update' && change.op !== 'delete') return change;
	const s = getSession(change.session_id);
	const now = s ? { date: s.date, type: s.type, title: s.title, planned_min: s.planned_min, detail: s.detail, blocks: s.blocks } : 'This session no longer exists';
	return { ...change, now };
}

function outline(changes: Change[]) {
	const count = (keys: string[]) => keys.reduce<Record<string, number>>((n, k) => ({ ...n, [k]: (n[k] ?? 0) + 1 }), {});
	const added = changes.flatMap((c) => (c.op === 'add' ? [c.session] : []));
	const weeks = new Map<string, { start: string; phase?: string; goal?: string; sessions: number; planned_min: number }>();
	const week = (date: string) => {
		const start = weekStart(date);
		if (!weeks.has(start)) weeks.set(start, { start, sessions: 0, planned_min: 0 });
		return weeks.get(start)!;
	};
	for (const c of changes) if (c.op === 'week') Object.assign(week(c.week.start), { phase: c.week.phase, goal: c.week.goal });
	for (const s of added) {
		const w = week(s.date);
		if (s.type !== 'Repos') w.sessions++;
		w.planned_min += s.planned_min ?? 0;
	}
	return {
		operations: count(changes.map((c) => c.op)),
		added_by_type: count(added.map((s) => s.type)),
		weeks: [...weeks.values()].sort((a, b) => a.start.localeCompare(b.start))
	};
}

export function viewProposal({ changes, created_at, ...proposal }: Proposal, period?: { from: string; to: string }) {
	const shown = period ? changes.filter((c) => touches(c, period.from, period.to)) : changes;
	const dates = changes.flatMap(datesOf).sort();
	return {
		...proposal,
		created: new Date(created_at).toISOString(),
		total_changes: changes.length,
		dates: dates.length ? [dates[0], dates.at(-1)!] : null,
		...(period || changes.length <= DETAIL_LIMIT
			? { shown: shown.length, changes: shown.map(detail) }
			: { ...outline(changes), next: 'Too long to show at once: pass from and to, 70 days at most, to read the sessions themselves.' })
	};
}
