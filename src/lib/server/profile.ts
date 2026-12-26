/** What makes this runner different: lasting facts, and what their recent sessions say. */
import { addDays, today } from '../dates.js';
import type { Fact, SessionTag } from '../types.js';
import { all, get, getSetting, run } from './db.js';
import { averageHr, isEasyType } from './effort.js';
import { listIssues } from './issues.js';
import { viewSessions } from './overview.js';
import { isRun } from './sessions.js';

type FactRow = Omit<Fact, 'avoid_days'> & { avoid_days: string };
const parseFact = (row: FactRow): Fact => ({ ...row, avoid_days: JSON.parse(row.avoid_days) });
export const listFacts = () => all<FactRow>('select * from fact order by kind, id').map(parseFact);
export const forget = (id: number) => run('delete from fact where id = ?', id).changes > 0;

export function remember(fact: { kind: Fact['kind']; text: string; since?: string | null; avoid_days?: number[] }, id?: number): Fact | undefined {
	if (fact.avoid_days !== undefined && fact.kind !== 'availability') throw new Error('avoid_days is only for availability facts.');
	// Left out, the days stay as they are, unless the fact is no longer about availability.
	const days = fact.avoid_days === undefined ? (fact.kind === 'availability' ? null : '[]') : JSON.stringify([...new Set(fact.avoid_days)].sort((a, b) => a - b));
	if (id === undefined) {
		id = Number(
			run('insert into fact (kind, text, since, avoid_days, created_at) values (?, ?, ?, ?, ?)', fact.kind, fact.text, fact.since ?? null, days ?? '[]', today()).lastInsertRowid
		);
	} else run('update fact set kind = ?, text = ?, since = ?, avoid_days = coalesce(?, avoid_days) where id = ?', fact.kind, fact.text, fact.since ?? null, days, id);
	const row = get<FactRow>('select * from fact where id = ?', id);
	return row && parseFact(row);
}

/** What any plan or circuit has to take into account. Sent back with every proposal, so it cannot be overlooked. */
export const constraints = () => ({
	facts: listFacts().map(({ id, kind, text, since, avoid_days }) => ({ id, kind, text, since, avoid_days })),
	open_issues: listIssues(true),
	profile: getSetting('profile') ?? null
});

const mean = (values: number[]) =>
	values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10 : null;

/** The last two weeks against the four before. Figures only: what they mean is for the coach and the runner to say. */
export function signals(date: string) {
	const recentFrom = addDays(date, -13);
	const beforeFrom = addDays(date, -41);
	const { sessions } = viewSessions(addDays(date, -83), date);
	const training = sessions.filter((s) => s.type !== 'Repos');
	const recent = training.filter((s) => s.date >= recentFrom);
	const before = training.filter((s) => s.date >= beforeFrom && s.date < recentFrom);
	const rating = (list: typeof training) => mean(list.flatMap((s) => s.rating ?? []));
	const easy = (list: typeof training) => {
		const runs = list.flatMap((s) => s.easy ?? []);
		return runs.length ? { runs: runs.length, over_cap: runs.filter((r) => r.over).length, hr: mean(runs.map((r) => r.hr)) } : null;
	};
	const rounds = recent.flatMap((s) => s.blocks).filter((b) => b.kind === 'strength' && b.reps && b.done_reps !== undefined);
	const withTag = (list: typeof training, tag: SessionTag) => list.filter((s) => s.tags.includes(tag));
	const said = [...new Set(recent.flatMap((s) => s.tags))]
		.map((tag) => ({
			tag,
			count: withTag(recent, tag).length,
			dates: withTag(recent, tag).map((s) => s.date),
			before: withTag(before, tag).length
		}))
		.filter((s) => s.count >= 2);
	const easy12 = training.filter((s) => s.done && isEasyType(s.type));
	const side = (list: typeof training) => ({
		runs: list.length,
		rating: rating(list),
		hr: mean(list.flatMap((s) => {
			const hr = averageHr(s.activities.filter((a) => isRun(a.sport)));
			return hr === null ? [] : [hr];
		}))
	});
	const comparisons = new Map<SessionTag, { with: ReturnType<typeof side>; without: ReturnType<typeof side> }>();
	for (const { tag } of said) {
		const withTagRuns = easy12.filter((s) => s.tags.includes(tag));
		const withoutTagRuns = easy12.filter((s) => !s.tags.includes(tag));
		if (withTagRuns.length >= 3 && withoutTagRuns.length >= 3) {
			comparisons.set(tag, { with: side(withTagRuns), without: side(withoutTagRuns) });
		}
	}
	return {
		period: { recent: [recentFrom, date], before: [beforeFrom, addDays(recentFrom, -1)] },
		rating: { recent: rating(recent), before: rating(before) },
		rating_by_type: Object.fromEntries(
			[...new Set(recent.map((s) => s.type))].map((type) => [type, rating(recent.filter((s) => s.type === type))])
		),
		low_ratings: recent.filter((s) => s.rating !== null && s.rating <= 6).map(({ date, title, rating, feeling }) => ({ date, title, rating, feeling })),
		missed: recent.filter((s) => !s.done && s.date < date).map(({ date, title, type }) => ({ date, title, type })),
		easy_runs: { recent: easy(recent), before: easy(before) },
		easy_felt_hard: recent
			.filter((s) => isEasyType(s.type) && (s.effort === 'hard' || s.effort === 'very_hard'))
			.map(({ date, title }) => ({ date, title })),
		said: said.map((s) => ({ ...s, ...(comparisons.has(s.tag) && { easy: comparisons.get(s.tag) }) })),
		strength_rounds: rounds.length ? { planned: rounds.reduce((n, b) => n + b.reps!, 0), done: rounds.reduce((n, b) => n + b.done_reps!, 0) } : null
	};
}
