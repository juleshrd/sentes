/** The training plan: its shape, how it changes, and the proposals an assistant makes. */
import { t, tn } from '../i18n/index.js';
import * as z from 'zod';
import { addDays, isDate, isoWeekday, longDate, weekStart } from '../dates.js';
import { BLOCK_KINDS, SESSION_TYPES, type Block, type Session } from '../types.js';
import { all, get, run, transaction, upsert } from './db.js';
import { deleteFuel, dropFuelTarget, saveFuel } from './nutrition.js';
import { listFacts } from './profile.js';
import { fillFromActivities, getSession, sessionsBetween, sessionMoved } from './sessions.js';

export const dateSchema = z.string().refine(isDate, 'Expected YYYY-MM-DD').describe('YYYY-MM-DD');
const text = (max: number) => z.string().trim().min(1).max(max);

export const blockSchema = z.object({
	kind: z.enum(BLOCK_KINDS).describe('run_walk = running broken up by walking, for a beginner or a return: reps times minutes of running, rest_min of walking; climbs = stairs or hill repeats, strides = short accelerations, strength = a circuit'),
	label: text(200),
	circuit: text(80).optional().describe('For strength: name of a saved circuit. reps is then the number of rounds.'),
	reps: z.number().int().min(1).max(200).optional().describe('Repetitions, climbs, or rounds of a circuit'),
	minutes: z.number().min(0).max(1440).optional().describe('Length of the block, or of one repetition when reps is set'),
	metres: z.number().int().min(50).max(100_000).optional().describe('Distance of the block, or of one repetition when reps is set, when it is run by distance: 6 × 1000 m is reps 6, metres 1000. Leave minutes out then.'),
	pace: z.string().regex(/^([2-9]|1\d):[0-5]\d$/, 'Expected M:SS').optional().describe('Target pace per km, M:SS, e.g. "4:30". Only from a time the runner really ran, see get_race_times. On hills give an effort in intensity instead.'),
	rest_min: z.number().min(0).max(60).optional(),
	intensity: text(60).optional().describe('E.g. easy, threshold, VO2max, marathon effort, or a treadmill speed'),
	note: text(500).optional()
});

export const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Expected HH:MM').describe('HH:MM, local time');

export const sessionSchema = z.object({
	date: dateSchema,
	type: z.enum(SESSION_TYPES).describe('Fixed codes. Repos = rest, Récup = recovery run, Renfo = strength, EF = easy run, Qualité = quality (intervals, threshold), Escaliers = stairs or hill repeats, Sortie longue = long run, Course = race'),
	title: text(120).describe('Short, e.g. "Easy run 45 min"'),
	planned_min: z.number().int().min(0).max(2880).optional(),
	blocks: z.array(blockSchema).max(30).optional().describe('The structure, in order. Prefer blocks to text.'),
	detail: text(2000).optional().describe('Instructions that do not fit in the blocks'),
	planned_gh: z.number().min(0).max(150).optional().describe('Carbohydrate target in g/h, when the session is a nutrition test'),
	fuel_plan: text(500).optional().describe('Products planned for the nutrition test')
});
export type SessionInput = z.infer<typeof sessionSchema>;

export const weekSchema = z.object({
	start: dateSchema.describe('Any day of the week: it is stored under its Monday'),
	phase: text(80).optional(),
	goal: text(200).optional()
});

export const changeSchema = z.discriminatedUnion('op', [
	z.object({ op: z.literal('add'), session: sessionSchema }),
	z.object({
		op: z.literal('update'),
		session_id: z.number().int(),
		set: sessionSchema.partial().describe('Only what changes. Set date to move the session.')
	}),
	z.object({ op: z.literal('delete'), session_id: z.number().int() }),
	z.object({
		op: z.literal('shift'),
		from: dateSchema, to: dateSchema,
		days: z.number().int().min(-366).max(366)
	}).describe('Moves every session not yet done between two dates, e.g. when a race changes date'),
	z.object({ op: z.literal('week'), week: weekSchema })
]);
/** `already_done`: the session was done when the change was proposed, so it is a correction the runner has seen. */
export type Change = z.infer<typeof changeSchema> & { already_done?: true };

export function addSession({ planned_gh, fuel_plan, ...s }: SessionInput): number {
	const position = get<{ n: number }>('select coalesce(max(position) + 1, 0) n from session where date = ?', s.date)!.n;
	const id = Number(
		run(
			'insert into session (date, position, type, title, detail, blocks, planned_min) values (?, ?, ?, ?, ?, ?, ?)',
			s.date, position, s.type, s.title, s.detail ?? null, JSON.stringify(s.blocks ?? []), s.planned_min ?? null
		).lastInsertRowid
	);
	if (planned_gh !== undefined || fuel_plan) saveFuel(id, { planned_gh, plan: fuel_plan });
	return id;
}

export const saveWeek = (week: z.infer<typeof weekSchema>) =>
	upsert('week', 'start', { ...week, start: weekStart(week.start) } as Record<string, string>);

function updateSession(session: Session, { planned_gh, fuel_plan, blocks, ...set }: Partial<SessionInput>, reason: string) {
	const row: Record<string, string | number> = { ...set, reason };
	if (blocks) row.blocks = JSON.stringify(blocks satisfies Block[]);
	if (set.date !== undefined && set.date !== session.date) {
		row.position = get<{ n: number }>('select coalesce(max(position) + 1, 0) n from session where date = ?', set.date)!.n;
	}
	if (!session.original) {
		const { date, type, title, planned_min } = session;
		row.original = JSON.stringify({ date, type, title, planned_min });
	}
	const columns = Object.keys(row);
	run(`update session set ${columns.map((c) => `${c} = ?`).join(', ')} where id = ?`, ...Object.values(row), session.id);
	if (set.type === 'Repos') dropFuelTarget(session.id);
	else if (planned_gh !== undefined || fuel_plan) saveFuel(session.id, { planned_gh, plan: fuel_plan });
	if (set.date !== undefined && set.date !== session.date) sessionMoved(session.id, set.date);
}

export class PlanError extends Error {}
const find = (id: number) => {
	const session = getSession(id);
	if (!session) throw new PlanError(`Session ${id} no longer exists. Read the plan again.`);
	return session;
};

function applyChange(change: Change, reason: string) {
	switch (change.op) {
		case 'add':
			return void addSession(change.session);
		case 'update': {
			const session = find(change.session_id);
			if (session.done && !change.already_done) {
				throw new PlanError(`Session ${session.id} was done after this proposal was made, so nothing was applied. Refuse it, read the plan again and propose what still makes sense.`);
			}
			return updateSession(session, change.set, reason);
		}
		case 'delete': {
			const session = find(change.session_id);
			if (session.done) throw new PlanError(`Session ${session.id} is already done and cannot be deleted.`);
			deleteFuel(session.id);
			return void run('delete from session where id = ?', session.id);
		}
		case 'shift':
			for (const s of sessionsBetween(change.from, change.to)) {
				if (!s.done) updateSession(s, { date: addDays(s.date, change.days) }, reason);
			}
			return;
		case 'week':
			return void saveWeek(change.week);
	}
}

const MAX_CHANGES = 600;

export interface Proposal {
	id: number;
	created_at: number;
	summary: string;
	author: string | null;
	status: 'pending' | 'applied' | 'refused';
	changes: Change[];
	/** What about this runner was taken into account. */
	adapted_to: string | null;
}
type Row = Omit<Proposal, 'changes'> & { changes: string };
const parse = (row: Row): Proposal => ({ ...row, changes: JSON.parse(row.changes) });

export const pendingProposals = () =>
	all<Row>("select * from proposal where status = 'pending' order by id desc").map(parse);

export function getProposal(id: number): Proposal | undefined {
	const row = get<Row>('select * from proposal where id = ?', id);
	return row && parse(row);
}

/** Stores changes without touching the plan. Ids are checked now, so a mistake shows up at once. */
export function propose(summary: string, asked: Change[], author: string, { addTo, adaptedTo }: { addTo?: number; adaptedTo?: string } = {}): Proposal {
	const changes = asked.map((c): Change => {
		if (c.op !== 'update' && c.op !== 'delete') return c;
		return find(c.session_id).done && c.op === 'update' ? { ...c, already_done: true } : c;
	});
	if (addTo !== undefined) {
		const pending = pendingProposals().find((p) => p.id === addTo);
		if (!pending) throw new PlanError(`Proposal ${addTo} is no longer pending.`);
		const all = [...pending.changes, ...changes];
		if (all.length > MAX_CHANGES) throw new PlanError(`A proposal holds ${MAX_CHANGES} changes at most.`);
		run(
			'update proposal set summary = ?, changes = ?, adapted_to = coalesce(?, adapted_to) where id = ?',
			summary, JSON.stringify(all), adaptedTo ?? null, addTo
		);
		return { ...pending, summary, changes: all };
	}
	const { lastInsertRowid } = run(
		'insert into proposal (created_at, summary, changes, author, adapted_to) values (?, ?, ?, ?, ?)',
		Date.now(), summary, JSON.stringify(changes), author, adaptedTo ?? null
	);
	return getProposal(Number(lastInsertRowid))!;
}

export interface PlanWarning { date: string; title: string; fact_id: number; fact: string }

/**
 * Sessions that would land on an avoided weekday once every change is applied, in the order decide() applies them:
 * one added then shifted counts where it ends up. These warn, but never refuse the proposal.
 */
export function proposalWarnings(changes: Change[]): PlanWarning[] {
	const facts = listFacts().filter((fact) => fact.kind === 'availability' && fact.avoid_days.length);
	if (!facts.length) return [];
	type Planned = Pick<Session, 'date' | 'type' | 'title'> & { landed: boolean };
	const plan = new Map<number | string, Planned>();
	for (const { id, done, date, type, title } of sessionsBetween('0000-01-01', '9999-12-31')) {
		if (!done) plan.set(id, { date, type, title, landed: false });
	}
	changes.forEach((change, index) => {
		if (change.op === 'add') {
			const { date, type, title } = change.session;
			plan.set(`added ${index}`, { date, type, title, landed: true });
		} else if (change.op === 'update') {
			const session = plan.get(change.session_id);
			if (!session) return;
			const { date = session.date, type = session.type, title = session.title } = change.set;
			// A rest day that becomes a run asks for that day as much as a run moved to it.
			const landed = session.landed || date !== session.date || (session.type === 'Repos' && type !== 'Repos');
			plan.set(change.session_id, { date, type, title, landed });
		} else if (change.op === 'delete') plan.delete(change.session_id);
		else if (change.op === 'shift') {
			for (const session of plan.values()) {
				if (session.date < change.from || session.date > change.to) continue;
				session.date = addDays(session.date, change.days);
				session.landed = true;
			}
		}
	});
	return [...plan.values()]
		.filter((session) => session.landed && session.type !== 'Repos')
		.flatMap(({ date, title }) =>
			facts.filter((fact) => fact.avoid_days.includes(isoWeekday(date))).map((fact) => ({ date, title, fact_id: fact.id, fact: fact.text }))
		)
		.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title) || a.fact_id - b.fact_id);
}

export function decide(id: number, accept: boolean): Proposal {
	const proposal = getProposal(id);
	if (!proposal) throw new PlanError(`Proposal ${id} does not exist.`);
	if (proposal.status !== 'pending') throw new PlanError(`Proposal ${id} was already ${proposal.status}.`);
	transaction(() => {
		if (accept) proposal.changes.forEach((c) => applyChange(c, proposal.summary));
		run('update proposal set status = ?, decided_at = ? where id = ?', accept ? 'applied' : 'refused', Date.now(), id);
	});
	if (accept) refill();
	return { ...proposal, status: accept ? 'applied' : 'refused' };
}

/** Matches recorded activities again after sessions were added or moved. */
export function refill() {
	const dates = all<{ date: string }>(
		'select distinct s.date from session s join activity a on a.date = s.date where s.auto = 1'
	);
	transaction(() => dates.forEach(({ date }) => fillFromActivities(date)));
}

/** One readable line per change, for the approval card. */
export function describeChange(change: Change): { op: Change['op']; date: string; from?: string; to: string }[] {
	switch (change.op) {
		case 'add':
			return [{ op: 'add', date: change.session.date, to: change.session.title }];
		case 'update': {
			const s = getSession(change.session_id);
			if (!s) return [];
			const minutes = change.set.planned_min;
			const to = change.set.title ?? (minutes !== undefined && minutes !== s.planned_min ? `${s.title} (${minutes} min)` : s.title);
			return [{ op: 'update', date: change.set.date ?? s.date, from: s.title, to }];
		}
		case 'delete': {
			const s = getSession(change.session_id);
			return s ? [{ op: 'delete', date: s.date, from: s.title, to: '' }] : [];
		}
		case 'shift': {
			const moved = sessionsBetween(change.from, change.to).filter((s) => !s.done);
			if (moved.length <= 3) return moved.map((s) => ({ op: 'shift', date: s.date, to: t('{title}, déplacée au {date}', { title: s.title, date: longDate(addDays(s.date, change.days)) }) }));
			const days = Math.abs(change.days);
			const sessions = tn(moved.length, '{n} séance', '{n} séances');
			const to = change.days > 0
				? tn(days, '{sessions} repoussées de {n} jour', '{sessions} repoussées de {n} jours', { sessions })
				: tn(days, '{sessions} avancées de {n} jour', '{sessions} avancées de {n} jours', { sessions });
			return [{ op: 'shift', date: change.from, to }];
		}
		case 'week':
			return [{ op: 'week', date: weekStart(change.week.start), to: change.week.goal ?? change.week.phase ?? '' }];
	}
}
