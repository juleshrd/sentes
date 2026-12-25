/** What makes this runner different: lasting facts, and what their recent sessions say. */
import { addDays, today } from '../dates.js';
import type { Fact } from '../types.js';
import { all, get, getSetting, run } from './db.js';
import { easyShare, isEasyType } from './effort.js';
import { listIssues } from './issues.js';
import { viewSessions } from './overview.js';
import { isRun } from './sessions.js';

export const listFacts = () => all<Fact>('select * from fact order by kind, id');
export const forget = (id: number) => run('delete from fact where id = ?', id).changes > 0;

export function remember(fact: { kind: Fact['kind']; text: string; since?: string | null }, id?: number): Fact | undefined {
	if (id === undefined) {
		id = Number(
			run('insert into fact (kind, text, since, created_at) values (?, ?, ?, ?)', fact.kind, fact.text, fact.since ?? null, today()).lastInsertRowid
		);
	} else run('update fact set kind = ?, text = ?, since = ? where id = ?', fact.kind, fact.text, fact.since ?? null, id);
	return get<Fact>('select * from fact where id = ?', id);
}

/** What any plan or circuit has to take into account. Sent back with every proposal, so it cannot be overlooked. */
export const constraints = () => ({
	facts: listFacts().map(({ id, kind, text, since }) => ({ id, kind, text, since })),
	open_issues: listIssues(true),
	profile: getSetting('profile') ?? null
});

const mean = (values: number[]) =>
	values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10 : null;

/** The last two weeks against the four before. Figures only: what they mean is for the coach and the runner to say. */
export function signals(date: string) {
	const recentFrom = addDays(date, -13);
	const { sessions } = viewSessions(addDays(date, -41), date);
	const training = sessions.filter((s) => s.type !== 'Repos');
	const recent = training.filter((s) => s.date >= recentFrom);
	const before = training.filter((s) => s.date < recentFrom);
	const rating = (list: typeof training) => mean(list.flatMap((s) => s.rating ?? []));
	const easy = (list: typeof training) =>
		easyShare(list.filter((s) => isEasyType(s.type)).flatMap((s) => s.activities).filter((a) => isRun(a.sport)));
	const rounds = recent.flatMap((s) => s.blocks).filter((b) => b.kind === 'strength' && b.reps && b.done_reps !== undefined);
	return {
		period: { recent: [recentFrom, date], before: [addDays(date, -41), addDays(recentFrom, -1)] },
		rating: { recent: rating(recent), before: rating(before) },
		rating_by_type: Object.fromEntries(
			[...new Set(recent.map((s) => s.type))].map((type) => [type, rating(recent.filter((s) => s.type === type))])
		),
		low_ratings: recent.filter((s) => s.rating !== null && s.rating <= 6).map(({ date, title, rating, feeling }) => ({ date, title, rating, feeling })),
		missed: recent.filter((s) => !s.done && s.date < date).map(({ date, title, type }) => ({ date, title, type })),
		easy_share: { recent: easy(recent), before: easy(before) },
		strength_rounds: rounds.length ? { planned: rounds.reduce((n, b) => n + b.reps!, 0), done: rounds.reduce((n, b) => n + b.done_reps!, 0) } : null
	};
}
