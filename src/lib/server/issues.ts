/** Pain and illness, followed over several days rather than lost in a session's notes. */
import type { Issue } from '../types.js';
import { all, run } from './db.js';

export function listIssues(onlyOpen = false): Issue[] {
	const logs = Map.groupBy(all<{ issue_id: number } & Issue['log'][number]>('select * from issue_log order by date'), (l) => l.issue_id);
	return all<Omit<Issue, 'log'>>(`select * from issue ${onlyOpen ? 'where end is null' : ''} order by start desc`).map((issue) => ({
		...issue,
		log: (logs.get(issue.id) ?? []).map(({ date, severity, note }) => ({ date, severity, note }))
	}));
}

export const openIssue = (kind: Issue['kind'], label: string, start: string, end: string | null = null) =>
	Number(run('insert into issue (kind, label, start, end) values (?, ?, ?, ?)', kind, label, start, end).lastInsertRowid);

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
