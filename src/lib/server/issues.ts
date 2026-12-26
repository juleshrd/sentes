/** Pain and illness, followed over several days rather than lost in a session's notes. */
import type { Issue } from '../types.js';
import { all, run } from './db.js';

type Area = Pick<Issue, 'body_part' | 'side'>;
/** Empty and `both` sides match either side; the label never takes part. */
export const compatibleArea = (a: Area, b: Area) =>
	a.body_part !== null && a.body_part === b.body_part &&
	(a.side === b.side || a.side === null || b.side === null || a.side === 'both' || b.side === 'both');

const precedes = (a: Pick<Issue, 'id' | 'start'>, b: Pick<Issue, 'id' | 'start'>) =>
	a.start < b.start || (a.start === b.start && a.id < b.id);

export function listIssues(onlyOpen = false): Issue[] {
	const logs = all<{ issue_id: number } & Issue['log'][number]>('select * from issue_log order by date');
	const issues = all<Omit<Issue, 'log' | 'earlier'>>('select * from issue order by start desc').map((issue) => ({
		...issue,
		log: logs.filter((l) => l.issue_id === issue.id).map(({ date, severity, note }) => ({ date, severity, note })),
		earlier: []
	}));
	return issues
		.filter((issue) => !onlyOpen || issue.end === null)
		.map((issue) => ({
			...issue,
			earlier: issues
				.filter((other) => other.kind === 'pain' && issue.kind === 'pain' && precedes(other, issue) && compatibleArea(issue, other))
				.map(({ id, start, end }) => ({ id, start, end }))
				.sort((a, b) => a.start.localeCompare(b.start) || a.id - b.id)
		}));
}

export const openIssue = (
	kind: Issue['kind'], label: string, start: string, end: string | null = null,
	body_part: Issue['body_part'] = null, side: Issue['side'] = null
) => Number(
	run('insert into issue (kind, label, start, end, body_part, side) values (?, ?, ?, ?, ?, ?)', kind, label, start, end, body_part, side).lastInsertRowid
);

export function setIssueArea(id: number, body_part?: Issue['body_part'], side?: Issue['side']) {
	if (body_part !== undefined) run('update issue set body_part = ? where id = ?', body_part, id);
	if (side !== undefined) run('update issue set side = ? where id = ?', side, id);
}

export function logIssue(id: number, date: string, severity: number | null, note: string | null) {
	// Two updates on one day: the second completes the first.
	run(
		`insert into issue_log (issue_id, date, severity, note) values (?, ?, ?, ?)
		 on conflict (issue_id, date) do update set severity = coalesce(excluded.severity, severity), note = coalesce(excluded.note, note)`,
		id, date, severity, note
	);
}
export const closeIssue = (id: number, end: string) => run('update issue set end = ? where id = ?', end, id);
export const reopenIssue = (id: number) => run('update issue set end = null where id = ?', id);
