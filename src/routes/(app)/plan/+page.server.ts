import { t } from '#lib/i18n/index.js';
import { fail } from '@sveltejs/kit';
import { addDays, isDate, today, weekStart } from '#lib/dates.js';
import { weekSummary } from '#lib/server/overview.js';
import { decide, describeChange, pendingProposals, PlanError, proposalWarnings, type PlanWarning, type Proposal } from '#lib/server/plan.js';
import { DETAIL_LIMIT, viewProposal } from '#lib/server/proposal-view.js';
import { listRaces } from '#lib/server/races.js';
import { seasonWeeks } from '#lib/server/season.js';
import { awaitsProposal, weekReport } from '#lib/server/week-review.js';

/** By fact: a long plan can land on the same weekday every week. */
const avoided = (warnings: PlanWarning[]) =>
	[...Map.groupBy(warnings, (w) => w.fact_id).values()].map((list) => ({
		fact: list[0].fact, sessions: list.slice(0, 3).map(({ title, date }) => ({ title, date })), more: Math.max(0, list.length - 3)
	}));

export const load = ({ url }) => {
	const asked = url.searchParams.get('semaine');
	const start = weekStart(isDate(asked) ? asked : today());
	return {
		today: today(),
		week: weekSummary(start),
		report: lookBack(start),
		weeks: seasonWeeks(),
		races: listRaces().map(({ name, date, main }) => ({ name, date, main })),
		proposals: pendingProposals().map((proposal) => {
			const { id, summary, author, adapted_to, changes } = proposal;
			const outline = shape(proposal);
			return { id, summary, author, adapted_to, outline, total: changes.length, lines: outline ? [] : changes.slice(0, 12).flatMap(describeChange), avoided: avoided(proposalWarnings(changes)) };
		})
	};
};

/** Once the week is over, or as soon as its review is written. */
function lookBack(start: string) {
	const current = weekStart(today());
	if (start > current) return null;
	const { start: _, usual, done, total, done_min, rating, sleep_s, missed, review } = weekReport(start);
	if (!review && (start === current || !(total || done_min || sleep_s))) return null;
	return {
		start, usual, done, total, done_min, rating, sleep_s, missed, review,
		awaits: !!review && awaitsProposal(review), latest: start === addDays(current, -7)
	};
}

/** A whole plan is judged by its shape: its phases and the volume of each week. */
function shape(proposal: Proposal) {
	if (proposal.changes.length <= DETAIL_LIMIT) return null;
	const view = viewProposal(proposal);
	if (!('weeks' in view) || !view.weeks || !view.dates) return null;
	const weeks = view.weeks;
	const phases: { name: string; from: string; to: string; weeks: number; peak: number }[] = [];
	for (const w of weeks) {
		const name = w.phase ?? t('Sans phase');
		const last = phases.at(-1);
		if (last?.name === name) Object.assign(last, { to: addDays(w.start, 6), weeks: last.weeks + 1, peak: Math.max(last.peak, w.planned_min) });
		else phases.push({ name, from: w.start, to: addDays(w.start, 6), weeks: 1, peak: w.planned_min });
	}
	return {
		from: view.dates[0], to: view.dates[1], phases, weeks: weeks.map((w) => ({ start: w.start, minutes: w.planned_min })),
		sessions: weeks.reduce((sum, w) => sum + w.sessions, 0)
	};
}

const decision = (accept: boolean) => async ({ request }: { request: Request }) => {
	try {
		decide(Number((await request.formData()).get('id')), accept);
	} catch (error) {
		if (error instanceof PlanError) return fail(409, { error: t('Cette proposition ne peut plus être appliquée. Demande à ton assistant de relire le plan.') });
		throw error;
	}
};
export const actions = { accept: decision(true), refuse: decision(false) };
