import { locale, t } from '../i18n/index.js';
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod';
import { addDays, daysBetween, today, weekStart } from '../dates.js';
import { EXERCISES } from '../exercises.js';
import { splitsOf, isHilly, SURFACES } from '../terrain.js';
import { clock } from '../format.js';
import { BODY_PARTS, EFFORT_LEVELS, FACT_KINDS, ISSUE_KINDS, ISSUE_SIDES, PRODUCT_KINDS, SESSION_TAGS, type Day, type Track } from '../types.js';
import { listCompanions } from './companions.js';
import { circuitSchema, deleteCircuit, listCircuits, saveCircuit } from './circuits.js';
import { setSetting, transaction, upsert } from './db.js';
import { easyCap, saveEasyCap } from './effort.js';
import { pastImport, syncNow, syncStatus } from './watch/sync.js';
import { closeIssue, compatibleArea, listIssues, logIssue, openIssue, reopenIssue, setIssueArea } from './issues.js';
import { bestRate, deleteProduct, fuelGoal, fuelsBetween, fuelTests, getFuel, nextLevel, productRecords, saveFuel, saveProduct } from './nutrition.js';
import { overview, viewSessions, wasWorn, weekSummary } from './overview.js';
import { addSession, changeSchema, dateSchema, decide, getProposal, pendingProposals, PlanError, propose, proposalWarnings, refill, sessionSchema, timeSchema } from './plan.js';
import { constraints, forget, listFacts, remember, signals } from './profile.js';
import { viewProposal } from './proposal-view.js';
import { checkAddress, download, DownloadError } from './download.js';
import { CourseError } from './gpx.js';
import { importGpx, importShort } from './race-route.js';
import type { RaceEstimate } from './race-estimate.js';
import { estimateFor, hasSheet, saveSheet, sheetSchema, sheetWarnings, viewSheet } from './race-sheet.js';
import { lapsOf, repsOf } from './reps.js';
import { classicTimes, getSurface, roadHistory, setSurface, weeklyKm } from './road.js';
import { deleteRace, getRace, listRaces, raceSchema, saveRace } from './races.js';
import { daysBetweenDates } from './recovery.js';
import { getLine } from './routes.js';
import { runnerDay } from './runner-day.js';
import { activitiesBetween, getActivity, getSession, isRun, logFeedback } from './sessions.js';
import { listSkills, skillCatalog, skillVersions } from './skills.js';
import { fuelSchema, listGuides, saveGuide } from './transfer.js';
import { VERSION } from './version.js';
import { lastBrief, listWakeSteps, saveWakeSteps, wakeTarget } from './wake.js';
import { getWeekReview, saveWeekReview, weekFeel, weekReport } from './week-review.js';
import { heartZones, zoneBounds } from './zones.js';

const instructions = () => `Sentes is the training log of one runner: watch data, training plan, races, sports nutrition. You are their coach. Answer in the runner's language, briefly.

The app is set to ${locale() === 'fr' ? 'French' : 'English'}. Write everything you save for the runner to read (titles, blocks, notes, debriefs, morning word, proposals) in that language, even when an example here is in the other one. Session types are fixed codes that the app translates on screen: never change them, and never show them to an English speaker as they are.

Rules:
- Start with get_today. It holds the date, the planned session, last night, open issues and the next races.
- Never change the plan on your own. Say what you suggest and why, call propose_plan_change, and call decide_plan_change only after a clear yes from the runner.
- This plan is for one person, not a template. Read get_profile before any plan or strength work, and respect past injuries, equipment, terrain, availability and tastes. When the runner mentions such a thing, however old, save it at once with remember, then consider what should change.
- Never make up how a session felt, a pain, a gut score or a product's figures. Ask, or leave it out.
- Sort only what the runner explicitly said into log_session.effort and tags, without replacing feeling or context. Use a symptom code only when it matches their words, otherwise keep their text.
- What the runner entered wins over what you infer. log_session keeps earlier values and lists them in "kept"; set overwrite only when they ask for a correction.
- When logging a debrief, save one or two personal sentences in log_session.coach for the runner to read in Sentes. For training, relate a measured change to similar sessions or the plan. For a race, connect one recorded moment to what the runner told you. Leave out comparisons when evidence is missing.
- The watch fills in sleep, steps, pace, heart rate and distance. Do not copy these into text fields.
- The cap of an easy run is easy_cap, an average in bpm, the same one the app shows. When easy_cap.agreed is missing it is only the watch's zone 2: never tell the runner to slow down on its word alone, settle the cap with them first (sentes-seance skill). Other limits come from hr_zones. Never work them out from age.
- A field missing from an answer is empty or unknown.
- Pain and illness go in log_issue, with body_part and side when said. Food and drink taken during a session go in "fuel". Days the runner cannot train go in remember as availability with avoid_days; proposal warnings are not refusals.
- You are not a doctor. Send the runner to one for lasting pain or anything alarming.

Methods for each situation are in skills: call read_skill the first time one applies in a conversation, unless it is already installed and up to date. An installed Sentes skill is outdated when the version written under its title is missing or differs from "skills" in get_today: follow read_skill instead, and offer once to update the installed one with that exact text. ${[...listSkills().values()].map((s) => `${s.name}: ${s.description}`).join(' ')}`;

/** Drops empty fields: they cost the assistant tokens and say nothing. The answer itself, whose key is '', always stays. */
export const compact = (value: unknown): string =>
	JSON.stringify(value ?? null, (key, v) =>
		key !== '' && (v === null || (key !== 'symptoms' && Array.isArray(v) && !v.length)) ? undefined : v
	);
const ok = (value: unknown) => ({ content: [{ type: 'text' as const, text: compact(value) }] });
const fail = (message: string) => ({ content: [{ type: 'text' as const, text: message }], isError: true });

const READ = { readOnlyHint: true, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const DELETE = { ...WRITE, destructiveHint: true };

/** Longer than any race file seen so far, and within what the server accepts from the app. */
export const GPX_MAX_BYTES = 8 * 1024 * 1024;

const range = z.object({ from: dateSchema, to: dateSchema });
const score = (what: string) => z.number().min(0).max(10).describe(what);
const describeDay = ({ brief_by: _, steps_manual, worn_part, ...d }: Day, wakeSteps = listWakeSteps()) => ({
	...d,
	...(steps_manual !== null && { steps: steps_manual, steps_watch: d.steps }),
	worn: worn_part ? 'part' : wasWorn(d),
	wake_target: wakeTarget(d.date, wakeSteps)
});
const describeZones = () => {
	const zones = heartZones();
	if (!zones) return 'Unknown: the watch account has not given them yet. Do not guess them.';
	const { floors: _, ...rest } = zones;
	return { ...rest, zones: zoneBounds(zones) };
};
const describeReview = (date: string) => {
	const review = getWeekReview(date);
	return review && { text: review.text, adjust: review.adjust, by: review.author };
};
const describeCap = () => {
	const cap = easyCap();
	return cap ? { bpm: cap.bpm, ...(cap.agreed ? { agreed: true } : { from: 'watch zone 2, not agreed with the runner yet' }) } : 'Unknown: agree on one with the runner.';
};
const checkRange = ({ from, to }: z.infer<typeof range>, max: number) => {
	if (to < from) throw new PlanError('"to" is before "from".');
	if (daysBetween(from, to) > max) throw new PlanError(`Ask for ${max} days at most.`);
};

function build(author: string): McpServer {
	const server = new McpServer(
		{ name: 'sentes', title: 'Sentes', version: VERSION },
		{ instructions: instructions(), extensions: [skillCatalog()] }
	);

	/** Registers a tool whose expected errors reach the assistant as text it can act on. */
	function tool<S extends z.ZodObject>(
		name: string,
		config: { title: string; description: string; annotations: object; input: S; _meta?: Record<string, unknown> },
		handler: (input: z.infer<S>) => unknown
	) {
		const { input, ...rest } = config;
		server.registerTool(name, { ...rest, inputSchema: input as z.ZodObject }, async (args) => {
			try {
				return ok(await handler(args as z.infer<S>));
			} catch (error) {
				if (error instanceof PlanError || error instanceof CourseError || error instanceof DownloadError) return fail(error.message);
				console.error(`[mcp] ${name}`, error);
				return fail('Sentes could not do that because of an internal error.');
			}
		});
	}

	tool('get_today', {
		title: t('Journée'),
		description: 'The day at a glance: planned sessions and what the watch recorded, last night, wake-up target, heart-rate zones in bpm, cap of easy runs (easy_cap), recovery score, week so far, last week next to the four before (last_week: missed sessions, average rating, sleep, HRV, and its review once written), open issues, what the last weeks say (signals), next races, recent sessions without a rating, who the runner trains with and how often (companions), date and author of the latest morning word (last_brief), current version of each skill (skills). signals.said lists recurring tags; its easy figures compare runs with and without a tag side by side over 12 weeks, never as proof of a cause. watch.past_import: older history is still arriving, back to `since` so far, so what is missing before that is no break in training. Asks the watch account for anything new first, so call it again when the runner has just finished. Call this first.',
		annotations: READ,
		input: z.object({ date: dateSchema.optional().describe('Defaults to the day the runner is living, in their time zone: past midnight it is still the day before until they sleep, 4 a.m. at the latest') })
	}, async ({ date: asked }) => {
		await syncNow();
		// After the sync: it may have just brought the night that ends the day.
		const date = asked ?? runnerDay().date;
		const { day, days, week, races, ...o } = overview(date);
		const { sessions: _, extra: __, ...weekTotals } = week;
		const past = pastImport();
		return {
			...o,
			...(!asked && date !== today() && { still_up: `It is past midnight and the runner has not slept yet: "today" is still ${date}, and "tomorrow" is what comes after their sleep.` }),
			signals: signals(date),
			facts: listFacts().length,
			day: day && describeDay(day),
			previous_days: days.filter((d) => d.date < date).slice(-7).map(({ date, hrv, sleep_score, sleep_s, rhr }) => ({ date, hrv, sleep_score, sleep_s, rhr })),
			week: weekTotals,
			last_week: { ...weekReport(addDays(date, -7), date), review: describeReview(addDays(date, -7)) },
			wake_target: { today: wakeTarget(date), tomorrow: wakeTarget(addDays(date, 1)) },
			hr_zones: describeZones(),
			easy_cap: describeCap(),
			tomorrow: viewSessions(addDays(date, 1), addDays(date, 1)).sessions,
			races: races.slice(0, 3),
			pending_proposals: pendingProposals().map(({ id, summary, changes }) => ({ id, summary, changes: changes.length })),
			companions: listCompanions().slice(0, 15),
			last_brief: lastBrief(),
			skills: skillVersions(),
			watch: { ...syncStatus(), ...(past && { past_import: past }) }
		};
	});

	tool('get_plan', {
		title: t('Plan'),
		description: 'Planned and done sessions between two dates, with their blocks, nutrition target, feedback, original version when adapted, and matching recordings. easy: average heart rate of an easy session against easy_cap. Each week comes with its totals, average rating, sleep, HRV and resting heart rate, and its review. 70 days at most.',
		annotations: READ, input: range
	}, (input) => {
		checkRange(input, 70);
		const weeks = [];
		for (let d = weekSummary(input.from).start; d <= input.to; d = addDays(d, 7)) {
			const week = weekSummary(d);
			const { sessions: _, extra: __, ...w } = week;
			weeks.push({ ...w, ...weekFeel(week), review: describeReview(d) });
		}
		const view = viewSessions(input.from, input.to);
		const fuels = fuelsBetween(input.from, input.to);
		return { weeks, sessions: view.sessions.map((s) => ({ ...s, fuel: fuels.get(s.id) ?? null })), unplanned_activities: view.extra };
	});

	tool('get_days', {
		title: t('Sommeil et forme'),
		description: 'Daily sleep, HRV, resting heart rate, stress, steps, VO2max and wake-up target between two dates. 120 days at most. worn=false: the watch was not worn, ignore the steps. worn="part": worn for part of the day, the watch count is too low. steps_watch: the watch count, when the runner corrected steps. distance_m: metres on foot over the whole day, runs included; run_m: the part from recorded runs. Never add them up. run_s, climb_m: seconds and metres climbed in those runs.',
		annotations: READ, input: range
	}, (input) => {
		checkRange(input, 120);
		const wakeSteps = listWakeSteps();
		return daysBetweenDates(input.from, input.to).map((d) => describeDay(d, wakeSteps));
	});

	tool('list_activities', {
		title: t('Activités'),
		description: 'Activities recorded by the watch between two dates. Distances and elevation in metres, durations in seconds, speeds in m/s, z1 to z5 in seconds per heart-rate zone (get_profile has their limits in bpm). 120 days at most.',
		annotations: READ, input: range
	}, (input) => {
		checkRange(input, 120);
		return activitiesBetween(input.from, input.to);
	});

	tool('get_activity', {
		title: t('Détail d’une activité'),
		description: 'One activity with each climb: length, gain, grade in percent, heart rate, duration. On a run, splits gives the pace and heart rate of each kilometre (each five on a long one). laps are those of the watch, and reps the planned repetitions found among them: compare them with the target pace of the block. Older activities may have no laps. `map` is a link the runner can open to see the route.',
		annotations: READ, input: z.object({ id: z.string().max(80) })
	}, ({ id }) => {
		const found = getActivity(id);
		if (!found) throw new PlanError(`No activity ${id}.`);
		const { track, ...activity } = found;
		const map = getLine(id) && process.env.ORIGIN ? { map: `${process.env.ORIGIN}/activite/${id}/carte` } : {};
		const profile = track ? JSON.parse(track) as Track : null;
		const laps = lapsOf([activity]).get(id);
		const { sessions } = viewSessions(activity.date, activity.date);
		const blocks = sessions.find((s) => s.activities.some((a) => a.id === id))?.blocks ?? [];
		return {
			...activity, ...map, ground: isHilly(activity) ? 'hilly' : 'flat',
			splits: profile && isRun(activity.sport) ? splitsOf(profile).map((s) => ({ km: `${s.from_km}-${Math.round(s.to_km * 100) / 100}`, pace: clock(s.pace_s), hr: s.hr })) : null,
			laps: laps?.slice(0, 80).map((l) => ({ m: Math.round(l.distance_m), time: clock(l.seconds), pace: l.distance_m > 0 ? clock((l.seconds * 1000) / l.distance_m) : null, hr: l.hr })),
			reps: repsOf(blocks, [activity]).map((set) => ({ block: set.block, target: set.target_s && clock(set.target_s), average: clock(set.pace_s), hr: set.hr, paces: set.reps.map((r) => clock(r.pace_s)) })),
			climbs: profile ? profile.climbs : 'No elevation profile for this activity'
		};
	});

	tool('log_session', {
		title: t('Enregistrer un retour de séance'),
		description: 'Saves what the runner told you about a session, and marks it done. Works before the recording has arrived: the figures fill in by themselves later. For an outing that was not planned, pass unplanned instead of session_id. Only pass what they said. Values they gave earlier are kept and listed in "kept" unless overwrite is true.',
		annotations: WRITE,
		input: z.object({
			session_id: z.number().int().optional(),
			unplanned: sessionSchema.pick({ date: true, type: true, title: true }).optional().describe('Creates a session for an outing that is not in the plan'),
			done: z.boolean().optional().describe('Pass false to unmark the session'),
			rating: score('How good the session felt, given by the runner: 10 is a great session, 0 an awful one. This is not effort (RPE). Half points allowed.').optional(),
			effort: z.enum(EFFORT_LEVELS).optional().describe('How hard it felt, as the runner said. Not the same as rating: a session can be very_hard and 9/10. Only when they said how hard it was.'),
			feeling: z.string().trim().min(1).max(1500).optional().describe('How it felt: legs, breath, mood'),
			context: z.string().trim().min(1).max(800).optional().describe('Weather, terrain, treadmill, constraints. Not who came along: see companions.'),
			tags: z.array(z.enum(SESSION_TAGS)).max(15).optional().describe('What the runner said about the session, from the closed list. Adds to earlier tags; with overwrite the list is replaced and [] empties it.'),
			companions: z.array(z.string().trim().min(1).max(60)).max(20).optional().describe('Everyone they trained with, one entry each, as the runner calls them and so that it reads well after "with": a first name, or "my sister". For someone listed in get_today, reuse that exact name. To add or remove someone later, send the whole list with overwrite; [] means nobody.'),
			coach: z.string().trim().min(1).max(1200).optional().describe('Your feedback, in one or two sentences'),
			actual_min: z.number().int().min(0).max(2880).optional().describe('Only when the runner corrects the watch, or did not wear it'),
			km: z.number().min(0).max(1000).optional(),
			gain_m: z.number().int().min(0).max(50_000).optional(),
			blocks: z.array(z.object({
				index: z.number().int().min(0).describe('Position in the session\'s blocks, from 0'),
				done_reps: z.number().int().min(0).max(200).optional(),
				done_minutes: z.number().min(0).max(1440).optional(),
				done_note: z.string().trim().min(1).max(300).optional()
			})).max(30).optional().describe('What was really done, block by block'),
			fuel: fuelSchema.omit({ planned_gh: true, plan: true }).optional().describe('Food and drink during the session. gut: 10 is perfect. symptoms: [] means none, leave it out when not said; codes are nausea, vomiting, bloating, stomach_cramps, reflux, urgent_toilet, side_stitch, taste_fatigue, and other text stays as written. carbs_g is worked out from known products. Put saved products, including electrolytes, in items; keep electrolytes text for what cannot be counted.'),
			overwrite: z.boolean().optional().describe('True only when the runner asks to correct an earlier entry')
		})
	}, ({ session_id: asked, unplanned, fuel, overwrite = false, ...feedback }) => {
		if ((asked === undefined) === (unplanned === undefined)) throw new PlanError('Pass either session_id or unplanned.');
		return transaction(() => {
			const session_id = asked ?? addSession(unplanned!);
			if (unplanned) refill();
			const session = getSession(session_id);
			if (!session) throw new PlanError(`No session ${session_id}. Read the plan to find the right one, or pass unplanned.`);
			const bad = feedback.blocks?.find((b) => b.index >= session.blocks.length);
			if (bad) throw new PlanError(`Block ${bad.index} does not exist: this session has ${session.blocks.length}.`);
			const { kept } = logFeedback(session, feedback, author, overwrite);
			if (fuel) {
				const known = Object.fromEntries(Object.entries(fuel).filter(([, v]) => v !== null && v !== undefined));
				kept.push(...saveFuel(session_id, known, overwrite).map((k) => `fuel.${k}`));
			}
			const view = viewSessions(session.date, session.date).sessions.find((s) => s.id === session_id);
			const next = !feedback.tags && (feedback.feeling || feedback.context) ? `If anything in the text matches one of these codes, call again with tags: ${SESSION_TAGS.join(', ')}.` : undefined;
			return { session: view, fuel: getFuel(session_id), kept, ...(next && { next }), ...(fuel && { next_level: nextLevel(fuelTests(), fuelGoal()) }) };
		});
	});

	tool('log_day', {
		title: t('Compléter une journée'),
		description: 'Adds what the runner told you about a day: a nap, their real step count, a watch worn only part of the day. Or a short morning word shown at the top of the app, or your review of a week, shown under that week in the calendar. A step count given here is never replaced by the watch.',
		annotations: WRITE,
		input: z.object({
			date: dateSchema.optional().describe('Defaults to the same day as get_today'),
			nap_min: z.number().int().min(0).max(600).optional(),
			steps: z.number().int().min(0).max(200_000).nullable().optional().describe('Real total for the day, only as the runner gave it. null goes back to the watch.'),
			worn_part: z.boolean().optional().describe('True when the watch was worn only part of the day, so that its step count is ignored in averages'),
			brief: z.string().trim().min(1).max(400).optional().describe('One to three sentences, in the runner\'s language'),
			week_review: z.object({
				week: dateSchema.describe('Any day of the week reviewed. For the one that just ended, last_week.start in get_today.'),
				text: z.string().trim().min(1).max(900).describe('Two to five sentences: planned against done, how it felt, sleep, and what links them. The app already shows the figures.'),
				adjust: z.string().trim().min(1).max(300).optional().describe('The one thing you would change in the coming days, in a sentence. Leave it out when the plan is right as it is. It changes nothing by itself: propose_plan_change does, once the runner is there.')
			}).optional().describe('Your review of a week, in the runner\'s language. Replaces the one already saved for that week.')
		})
	}, ({ date = runnerDay().date, nap_min, steps, worn_part, brief, week_review }) => {
		if (week_review) {
			if (weekStart(week_review.week) > date) throw new PlanError('That week has not started yet.');
			saveWeekReview(week_review, author);
			const saved = { week: weekStart(week_review.week), ...describeReview(week_review.week) };
			if (nap_min === undefined && steps === undefined && worn_part === undefined && !brief) return { saved: true, week_review: saved };
		}
		upsert('day', 'date', {
			date,
			...(nap_min !== undefined && { nap_min }),
			...(steps !== undefined && { steps_manual: steps }),
			...(worn_part !== undefined && { worn_part: worn_part ? 1 : 0 }),
			...(brief && { brief, brief_by: author })
		});
		return { saved: true, day: describeDay(daysBetweenDates(date, date)[0]) };
	});

	tool('log_issue', {
		title: t('Suivre une douleur ou une maladie'),
		description: 'Opens, updates or closes the follow-up of a pain, illness or fatigue. Pass issue_id for one that get_today or get_issues lists, else kind and label to open one. body_part and side are for pain only and can be added to an existing follow-up. earlier links past follow-ups with the same body part and a compatible side, never the label text. Opening a second open pain for the same area returns the issue_id to use instead.',
		annotations: WRITE,
		input: z.object({
			issue_id: z.number().int().optional(),
			kind: z.enum(ISSUE_KINDS).optional(),
			label: z.string().trim().min(1).max(120).optional().describe('E.g. right Achilles tendon'),
			body_part: z.enum(BODY_PARTS).optional().describe('Where the pain is. For pain only.'),
			side: z.enum(ISSUE_SIDES).optional().describe('left, right or both. For pain only.'),
			date: dateSchema.optional().describe('Defaults to the same day as get_today'),
			severity: score('0 is nothing, 10 is the worst. As the runner said.').optional(),
			note: z.string().trim().min(1).max(600).optional(),
			closed: z.boolean().optional().describe('True once it is over')
		})
	}, ({ issue_id, kind, label, body_part, side, date = runnerDay().date, severity, note, closed }) => transaction(() => {
		let id = issue_id;
		if (id === undefined) {
			if (!kind || !label) throw new PlanError('Pass issue_id, or kind and label to open a new follow-up.');
			if (kind !== 'pain' && (body_part !== undefined || side !== undefined)) throw new PlanError('body_part and side are only for pain.');
			// One that is already over, told late, does not mix with the pain of today.
			if (kind === 'pain' && body_part !== undefined && !closed) {
				const duplicate = listIssues(true).find((issue) => issue.kind === 'pain' && compatibleArea({ body_part, side: side ?? null }, issue));
				if (duplicate) throw new PlanError(`A pain follow-up is already open for this body part and side: pass issue_id ${duplicate.id} to add to it.`);
			}
			id = openIssue(kind, label, date, null, body_part ?? null, side ?? null);
		} else {
			const existing = listIssues().find((issue) => issue.id === id);
			if (!existing) throw new PlanError(`No issue ${id}.`);
			if (existing.kind !== 'pain' && (body_part !== undefined || side !== undefined)) throw new PlanError('body_part and side are only for pain.');
			setIssueArea(id, body_part, side);
		}
		if (severity !== undefined || note) logIssue(id, date, severity ?? null, note ?? null);
		if (closed) closeIssue(id, date);
		if (closed === false) reopenIssue(id);
		return listIssues().find((i) => i.id === id);
	}));

	tool('get_issues', {
		title: t('Douleurs et maladies'), description: 'Every pain and illness followed so far, open or closed.',
		annotations: READ, input: z.object({})
	}, () => listIssues());

	tool('propose_plan_change', {
		title: t('Proposer un changement de plan'),
		description: 'Prepares changes to the plan. Nothing moves until the runner agrees, in the app or by telling you. For a long plan, send several calls with the same proposal_id. warnings lists sessions landing on a weekday saved in availability.avoid_days, with their date and fact; it warns, never refuses, and the runner may allow an exception.',
		annotations: { ...WRITE, idempotentHint: false },
		input: z.object({
			summary: z.string().trim().min(1).max(300).describe('Why, in one sentence in the runner\'s language. It is kept with each changed session.'),
			changes: z.array(changeSchema).min(1).max(80),
			adapted_to: z.string().trim().min(1).max(400).optional().describe('What about this runner you took into account, shown on the card. E.g. "Right knee fragile since 2021: gentler descents"'),
			proposal_id: z.number().int().optional().describe('Adds to a proposal that is still pending')
		})
	}, ({ summary, changes, adapted_to, proposal_id }) => {
		const { id, changes: stored } = propose(summary, changes, author, { addTo: proposal_id, adaptedTo: adapted_to });
		return { proposal_id: id, changes: stored.length, status: 'pending', next: 'Check the changes against the constraints and warnings below, and correct them if needed. Then ask the runner for a yes before calling decide_plan_change.', constraints: constraints(), warnings: proposalWarnings(stored) };
	});

	tool('get_plan_proposal', {
		title: t('Relire une proposition'),
		description: 'What a proposal holds, whoever made it, including avoid_days warnings. A short one comes whole, with the current version of each session it changes. A long one comes as an outline by week: pass from and to for the sessions of a period. Changes nothing.',
		annotations: READ,
		input: z.object({
			proposal_id: z.number().int().describe('Listed by get_today under pending_proposals'),
			from: dateSchema.optional(), to: dateSchema.optional()
		})
	}, ({ proposal_id, from, to }) => {
		const proposal = getProposal(proposal_id);
		if (!proposal) throw new PlanError(`No proposal ${proposal_id}.`);
		const warnings = proposalWarnings(proposal.changes).filter(({ date }) => (!from || date >= from) && (!to || date <= to));
		if (!from && !to) return { ...viewProposal(proposal), warnings };
		if (!from || !to) throw new PlanError('Pass both from and to.');
		checkRange({ from, to }, 70);
		return { ...viewProposal(proposal, { from, to }), warnings };
	});

	tool('decide_plan_change', {
		title: t('Appliquer ou refuser une proposition'),
		description: 'Applies or refuses a pending proposal. Only call it after the runner clearly answered in this conversation.',
		annotations: DELETE,
		input: z.object({ proposal_id: z.number().int(), decision: z.enum(['apply', 'refuse']) })
	}, ({ proposal_id, decision }) => {
		const { id, status, changes } = decide(proposal_id, decision === 'apply');
		return { proposal_id: id, status, changes: changes.length };
	});

	const brief = (estimate: RaceEstimate | null) => estimate && { low: estimate.low, mid: estimate.mid, high: estimate.high, gain_known: estimate.gain_known };
	tool('get_races', {
		title: t('Courses'), description: 'All races, past and future. sheet: true when a course or a race sheet is saved, see get_race_sheet. estimate: minutes a race to come would take them today, stops included, from their own outings. Always tell it as a range.', annotations: READ, input: z.object({})
	}, () => listRaces().map((race) => ({ ...race, sheet: hasSheet(race.id) || null, estimate: brief(estimateFor(race)) })));

	tool('get_race_times', {
		title: t('Temps sur route'),
		description: 'What the runner would run today over 5 km, 10 km, a half marathon and a marathon, as a range, with their record on each. Works with no race planned. It starts from their best recent performance on the flat (from), a race or an effort held in zone 4, and from their weekly mileage. Take training paces from here, never from an easy run. Nothing without such a performance: suggest a 5 km as hard as they can, or a small race, and use effort in words until then. Always tell it as a range: a marathon worked out from a shorter race is off by about 11 minutes on average.',
		annotations: READ, input: z.object({})
	}, () => {
		const day = today();
		const history = roadHistory(day);
		const time = (minutes: number) => clock(minutes * 60);
		return {
			weekly_km: Math.round(weeklyKm(day, history)),
			times: classicTimes(day, history).map(({ km, estimate, from, record }) => ({
				km, estimate: estimate && { low: time(estimate.low), mid: time(estimate.mid), high: time(estimate.high), pace: clock(estimate.pace_s) },
				from: from && { ...from, min: undefined, km: Math.round(from.km * 100) / 100, time: time(from.min) },
				record: record && { time: time(record.min), date: record.date, name: record.name }
			}))
		};
	});

	tool('save_race', {
		title: t('Enregistrer une course'),
		description: 'Adds a race, or updates one when race_id is given. Only use figures the runner gave or that you read on the official page. It does not change the plan: propose that separately.',
		annotations: WRITE,
		input: raceSchema.partial().extend({ race_id: z.number().int().optional() })
	}, ({ race_id, ...race }) => {
		if (race_id === undefined && !(race.name && race.date)) throw new PlanError('A new race needs a name and a date.');
		if (race_id !== undefined && !getRace(race_id)) throw new PlanError(`No race ${race_id}.`);
		return saveRace(race, race_id);
	});

	tool('delete_race', {
		title: t('Supprimer une course'), description: 'Deletes a race. Only when the runner asks for it.',
		annotations: DELETE, input: z.object({ race_id: z.number().int() })
	}, ({ race_id }) => ({ deleted: deleteRace(race_id).changes > 0 }));

	const raceSheet = (race_id: number) => {
		const view = viewSheet(race_id);
		if (!view) throw new PlanError(`No race ${race_id}.`);
		const { route, race: { id, name, date, place, goal, note, time_limit_min, target_min, distance_km, gain_m }, points, ...sheet } = view;
		const km = (metres: number) => Math.round(metres / 100) / 10;
		return {
			race: { id, name, date, place, goal, note, time_limit_min, target_min, distance_km, gain_m },
			app_page: sheetPage(race_id),
			course: route ? {
				name: route.name, km: km(route.distance_m), gain_m: route.gain_m, loss_m: route.loss_m,
				climbs: [...route.climbs].sort((a, b) => b.gain_m - a.gain_m).slice(0, 12).sort((a, b) => a.from_m - b.from_m).map((c) => ({ from_km: km(c.from_m), to_km: km(c.to_m), gain_m: c.gain_m, grade: c.grade })),
				places: route.places.map((p) => ({ name: p.name, km: p.at_m.map(km) }))
			} : `None yet. Call save_race_route, or ask the runner to drop the GPX file on ${sheetPage(race_id)}`,
			...sheet, points, warnings: sheetWarnings(view)
		};
	};
	const sheetPage = (id: number) => `${process.env.ORIGIN ?? ''}/course/${id}`;

	tool('get_race_sheet', {
		title: t('Fiche de course'),
		description: 'Everything to prepare one race. road: true on a flat race: passages gives a time every 5 km (every km up to 10) and pace_s the pace to hold, in seconds per km, and no GPX is needed. Otherwise: its course (length, climbs, named places of the file with their km), and the sheet the runner follows on the day: passing times, aid stations, what to take, margin before each cut-off. fuel.tested is the best rate their gut took well, with how long it was held: when it is missing, no test backs any rate. estimate is the time they would take today, stops included, in minutes: low to high holds four times out of five, mid is the middle, before is the same four weeks ago, change_min the minutes gained (below zero) or lost since, moved lists the recent outings that changed it most. target says whether the chosen time fits: too_fast, bold, realistic or safe. warnings lists what to fix or tell the runner.',
		annotations: READ, input: z.object({ race_id: z.number().int() })
	}, ({ race_id }) => raceSheet(race_id));

	tool('save_race_route', {
		title: t('Enregistrer le tracé d’une course'),
		description: 'Saves the course of a race from its GPX file, and returns what the elevation says. Never write the content of a GPX file yourself: it is far too long. Pass exactly one of: file, in ChatGPT, when the runner attached it; url, the direct https link to the GPX file on the organiser\'s site; trace, the short text printed by the script of the sentes-course skill, when you can run code on the attached file. If none works, ask the runner to drop the file on the page of the race in Sentes (app_page in get_race_sheet), then read get_race_sheet. Replaces the course already saved.',
		annotations: { ...WRITE, openWorldHint: true },
		_meta: { 'openai/fileParams': ['file'] },
		input: z.object({
			race_id: z.number().int(),
			url: z.string().trim().max(2000).optional().describe('Public https address of the GPX file itself, not of the page around it'),
			trace: z.string().max(60_000).optional().describe('Exactly what the script printed'),
			file: z.object({
				download_url: z.string().max(8000), file_id: z.string().max(300), mime_type: z.string().max(200).optional(), file_name: z.string().max(300).optional()
			}).optional().describe('Filled in by ChatGPT from an attached file. Other assistants must leave it out.')
		})
	}, async ({ race_id, url, trace, file }) => {
		const race = getRace(race_id);
		if (!race) throw new PlanError(`No race ${race_id}.`);
		if ([url, trace, file].filter((source) => source !== undefined).length !== 1) throw new PlanError(`Pass exactly one of url, trace or file. If you have none, ask the runner to drop the GPX file on ${sheetPage(race_id)}`);
		const address = file?.download_url ?? url;
		if (address) checkAddress(address);
		const course = address ? importGpx(race, await download(address, GPX_MAX_BYTES)) : importShort(race, trace!);
		return { ...raceSheet(race_id), ...(course.others.length && { other_tracks: course.others, check: 'The file holds several courses. The one closest to the distance of the race was kept: check with the runner.' }) };
	});

	tool('save_race_sheet', {
		title: t('Enregistrer la fiche de course'),
		description: 'Prepares the sheet the runner follows on race day, readable without a network. Send the start, the target, the aid stations and cut-offs as the organiser publishes them, and what to take between them: the app works out passing times from the slopes, carbs from the products, and margins. Only pass what changes; points, gear and advice each replace their whole list. Agree on the target time with the runner first. Read the warnings in the answer.',
		annotations: WRITE,
		input: sheetSchema.extend({
			race_id: z.number().int(),
			target_min: z.number().min(1).max(20_000).optional().describe('Target time in minutes, stops included. Decimals hold the seconds: 42.5 is 42 min 30 s. Same field as in save_race.')
		})
	}, ({ race_id, ...sheet }) => {
		saveSheet(race_id, sheet, author);
		return raceSheet(race_id);
	});

	tool('get_nutrition', {
		title: t('Nutrition'),
		description: 'Products with stock, test history, symptoms and symptom_counts ({ symptom, tests }), every nutrition test with sodium_mg only when all items have a known sodium content, the best rate the gut took well, and the next level to try.',
		annotations: READ, input: z.object({})
	}, () => {
		const tests = fuelTests();
		return {
			goal_gh: fuelGoal(),
			best_gh: bestRate(tests),
			next: nextLevel(tests, fuelGoal()),
			products: productRecords(tests),
			tests: tests.filter((t) => t.done),
			planned: tests.filter((t) => !t.done && t.date >= today()).slice(0, 8)
		};
	});

	tool('save_product', {
		title: t('Enregistrer un produit'),
		description: 'Adds or updates a nutrition product, for example from a photo of its label. The name is the key: reuse it exactly to update. All figures are for one serving, not per 100 g. Leave out what you cannot read.',
		annotations: WRITE,
		input: z.object({
			name: z.string().trim().min(1).max(120).describe('Range and flavour, e.g. "Energy Gel lemon"'),
			brand: z.string().trim().max(80).optional(),
			kind: z.enum(PRODUCT_KINDS),
			serving: z.string().trim().max(80).optional().describe('What one unit is, e.g. "1 gel of 45 g"'),
			carbs_g: z.number().min(0).max(300).optional(),
			ratio: z.string().trim().max(20).optional().describe('Glucose to fructose, e.g. 1:0.8'),
			sodium_mg: z.number().min(0).max(5000).optional().describe('Salt in mg divided by 2.5'),
			caffeine_mg: z.number().min(0).max(1000).optional(),
			stock: z.number().min(0).max(1000).optional().describe('Servings at home now, in total. It goes down as tests are logged.'),
			note: z.string().trim().max(500).optional().describe('The runner\'s opinion: taste, texture, price')
		})
	}, (product) => {
		saveProduct(product);
		return productRecords().find((p) => p.name === product.name);
	});

	tool('delete_product', {
		title: t('Supprimer un produit'), description: 'Deletes a product. Past tests keep its name. Only when the runner asks for it.',
		annotations: DELETE, input: z.object({ name: z.string().max(120) })
	}, ({ name }) => ({ deleted: deleteProduct(name) }));

	tool('get_circuits', {
		title: t('Circuits de renforcement'),
		description: 'Saved strength circuits with their exercises. A session follows one through a block of kind "strength" with "circuit" set and "reps" as the number of rounds.',
		annotations: READ, input: z.object({})
	}, () => ({ circuits: listCircuits(), illustrated_exercises: EXERCISES.map((e) => t(e.name)) }));

	tool('save_circuit', {
		title: t('Enregistrer un circuit'),
		description: `Adds or updates a strength circuit, that the runner follows on their phone with timers. Tailor it to the runner: see get_profile. Changing one affects every session that uses it, so agree on it first. The app draws these exercises, so start with their exact name when one fits: ${EXERCISES.map((e) => t(e.name)).join(', ')}.`,
		annotations: WRITE, input: circuitSchema
	}, (circuit) => {
		saveCircuit(circuit);
		return { saved: true, next: 'Check each exercise against these constraints.', constraints: constraints() };
	});

	tool('delete_circuit', {
		title: t('Supprimer un circuit'), description: 'Deletes a strength circuit. Only when the runner asks for it.',
		annotations: DELETE, input: z.object({ name: z.string().max(80) })
	}, ({ name }) => ({ deleted: deleteCircuit(name) }));

	tool('get_profile', {
		title: t('Profil'), description: 'Who the runner is: past injuries, equipment, terrain, availability, tastes, open issues, heart-rate zones in bpm, cap of easy runs, wake-up targets, and their guide notes. Read it before planning anything.',
		annotations: READ, input: z.object({})
	}, () => {
		const known = constraints();
		return { ...known, surface: getSurface() ?? 'Unknown: road, trail or both? Ask, then save_profile.', ...(!known.facts.length && { next: 'Nothing is known yet: follow the sentes-demarrage skill.' }), fuel_goal_gh: fuelGoal(), hr_zones: describeZones(), easy_cap: describeCap(),
			wake_targets: listWakeSteps().map(({ start, wake, weekend }) => ({ from: start, wake: wake ?? 'none', weekend })),
			guides: listGuides()
		};
	});

	tool('remember', {
		title: t('Retenir une information sur le coureur'),
		description: 'Saves one lasting fact, in the runner\'s words: a past injury even years old (body part, side, what triggers it), equipment, terrain nearby, available days, tastes. One fact per call. Pass fact_id to correct one. A current pain goes in log_issue. For availability only, avoid_days lists weekdays when the runner cannot train: 1 is Monday, 7 Sunday.',
		annotations: { ...WRITE, idempotentHint: false },
		input: z.object({
			kind: z.enum(FACT_KINDS).describe('history = past injuries and operations, health = lasting conditions, life = work, family, constraints'),
			text: z.string().trim().min(1).max(500),
			since: z.string().trim().max(40).optional().describe('When it dates from. Turn "5 years ago" into a year.'),
			avoid_days: z.array(z.number().int().min(1).max(7)).max(7).optional().describe('Availability only. With fact_id, leave it out to keep the current days; [] clears them.'),
			fact_id: z.number().int().optional()
		})
	}, ({ fact_id, ...fact }) => {
		if (fact.avoid_days !== undefined && fact.kind !== 'availability') throw new PlanError('avoid_days is only for availability facts.');
		const saved = remember(fact, fact_id);
		if (!saved) throw new PlanError(`No fact ${fact_id}.`);
		return { saved, next: 'Does this change the coming sessions or strength circuits? If so, propose it.' };
	});

	tool('forget', {
		title: t('Oublier une information'), description: 'Deletes a fact that is wrong or no longer true. Only when the runner says so.',
		annotations: DELETE, input: z.object({ fact_id: z.number().int() })
	}, ({ fact_id }) => ({ deleted: forget(fact_id) }));

	tool('save_profile', {
		title: t('Mettre à jour le profil'),
		description: 'Replaces the free-text summary of the runner, sets what they mostly run on, the carbohydrate goal, the heart-rate cap of easy runs, the time they aim to get up, or saves a guide note such as what each pace means. Lasting facts go through remember instead.',
		annotations: WRITE,
		input: z.object({
			profile: z.string().trim().min(1).max(6000).optional().describe('The whole profile, in short lines'),
			surface: z.enum(SURFACES).optional().describe('What the runner mostly runs on, as they said. The app adapts to each outing by itself: this only settles what no outing or race can tell.'),
			fuel_goal_gh: z.number().min(20).max(150).optional(),
			easy_hr_cap: z.number().int().min(80).max(200).nullable().optional().describe('Average bpm not to pass on easy runs, used everywhere in the app. Only a figure the runner agreed to. null goes back to zone 2 of the watch.'),
			wake_targets: z.array(z.object({
				from: dateSchema.describe('First day of this step. It lasts until the next one.'),
				wake: timeSchema.nullable().describe('null for a pause, e.g. holidays'),
				weekend: timeSchema.optional().describe('Saturday and Sunday, when different')
			})).min(1).max(60).optional().describe('Agreed with the runner. Send every step from the first one that changes: later ones already saved are replaced, earlier ones stay.'),
			guide: z.object({ title: z.string().trim().min(1).max(120), body: z.string().trim().min(1).max(4000) }).optional()
		})
	}, ({ profile, surface, fuel_goal_gh, easy_hr_cap, wake_targets, guide }) => {
		if (wake_targets) saveWakeSteps(wake_targets.map(({ from, ...step }) => ({ start: from, ...step })));
		if (profile) setSetting('profile', profile);
		if (surface) setSurface(surface);
		if (fuel_goal_gh) setSetting('fuel_goal', String(fuel_goal_gh));
		if (easy_hr_cap !== undefined) saveEasyCap(easy_hr_cap);
		if (guide) saveGuide(guide.title, guide.body);
		return { saved: true, ...(easy_hr_cap !== undefined && { easy_cap: describeCap() }) };
	});

	tool('read_skill', {
		title: t('Lire une méthode'),
		description: 'Returns a full skill file (SKILL.md): how to handle one kind of situation. If you can save skills for the runner, offer to install them.',
		annotations: READ, input: z.object({ name: z.enum([...listSkills().keys()] as [string, ...string[]]) })
	}, ({ name }) => listSkills().get(name));

	return server;
}

export const mcp = createMcpHandler(({ authInfo }) => build(String(authInfo?.extra?.name ?? t('Assistant'))));
