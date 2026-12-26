/** Export and import of everything the runner or their assistant wrote. Watch data is synced again instead. */
import * as z from 'zod';
import { BODY_PARTS, EFFORT_LEVELS, FACT_KINDS, ISSUE_KINDS, ISSUE_SIDES, PRODUCT_KINDS, SESSION_TAGS } from '../types.js';
import { circuitSchema, listCircuits, saveCircuit } from './circuits.js';
import { all, get, getSetting, run, setSetting, transaction, upsert } from './db.js';
import { saveEasyCap } from './effort.js';
import { closeIssue, listIssues, logIssue, openIssue } from './issues.js';
import { fuelsBetween, listProducts, saveFuel, saveProduct, type ProductInput } from './nutrition.js';
import { addSession, blockSchema, dateSchema, refill, saveWeek, sessionSchema, timeSchema, weekSchema } from './plan.js';
import { listFacts, remember } from './profile.js';
import { getRoute, saveRoute } from './race-route.js';
import { getSheet, sheetSchema, writeSheet } from './race-sheet.js';
import { listRaces, raceSchema } from './races.js';
import { sessionsBetween } from './sessions.js';
import { listWakeSteps, saveWakeSteps } from './wake.js';
import { listWeekReviews } from './week-review.js';

const num = z.number().nullish();
const str = z.string().max(4000).nullish();
const without = <T extends object>(row: T) =>
	Object.fromEntries(Object.entries(row).filter(([, v]) => v !== null && v !== undefined));

export const fuelSchema = z.object({
	planned_gh: num, plan: str, carbs_g: num, minutes: num,
	items: z.array(z.object({ product: z.string().min(1).max(120), quantity: z.number().min(0).max(100), carbs_g: z.number().min(0).max(1000).optional() })).max(40).optional(),
	fluid_ml: num, electrolytes: str, every_min: num, meal_before: str,
	gut: z.number().min(0).max(10).nullish(),
	symptoms: z.array(z.string().min(1).max(80)).max(20).nullish(),
	note: str
});

const savedSession = sessionSchema.omit({ planned_gh: true, fuel_plan: true }).extend({
	blocks: z.array(blockSchema.extend({
		done_reps: z.number().optional(), done_minutes: z.number().optional(), done_note: z.string().optional()
	})).optional(),
	original: z.object({ date: dateSchema, type: z.string(), title: z.string(), planned_min: z.number().nullable() }).nullish(),
	reason: str,
	done: z.union([z.literal(0), z.literal(1)]).optional(),
	auto: z.union([z.literal(0), z.literal(1)]).optional(),
	actual_min: num, km: num, gain_m: num, rating: num,
	effort: z.enum(EFFORT_LEVELS).nullish(),
	feeling: str, context: str,
	tags: z.array(z.enum(SESSION_TAGS)).max(15).optional(),
	companions: z.array(z.string().min(1).max(60)).max(20).optional(), coach: str, logged_by: str,
	fuel: fuelSchema.nullish(),
	/** The end of this session was already shown. */
	seen: z.object({ kinds: z.array(z.string().max(40)).max(40), at: z.number().int() }).nullish()
});

const metres = z.number().min(0).max(2_000_000);
const height = z.number().min(-500).max(9000);
const routeSchema = z.object({
	name: z.string().max(120).nullable(),
	line: z.array(z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90), metres])).min(2).max(100_000),
	profile: z.array(z.tuple([metres, height])).max(2000),
	distance_m: metres.positive(), gain_m: metres.nullable(), loss_m: metres.nullable(),
	climbs: z.array(z.object({ from_m: metres, to_m: metres, gain_m: metres, grade: z.number() })).max(2000),
	places: z.array(z.object({ name: z.string().max(80), at_m: z.array(metres).max(20) })).max(60)
});

export const exportSchema = z.object({
	sentes: z.literal(1),
	profile: z.string().max(8000).nullish(),
	fuel_goal: z.number().nullish(),
	easy_hr: z.number().nullish(),
	wake_steps: z.array(z.object({ start: dateSchema, wake: timeSchema.nullish(), weekend: timeSchema.nullish() })).optional(),
	days: z.array(z.object({
		date: dateSchema, nap_min: z.number().int().nullish(), steps_manual: z.number().int().nullish(), worn_part: z.union([z.literal(0), z.literal(1)]).nullish()
	})).optional(),
	facts: z.array(z.object({
		kind: z.enum(FACT_KINDS), text: z.string().min(1).max(500), since: z.string().max(40).nullish(),
		avoid_days: z.array(z.number().int().min(1).max(7)).max(7).optional()
	})).default([]),
	weeks: z.array(weekSchema).default([]),
	week_reviews: z.array(z.object({
		start: dateSchema, text: z.string().min(1).max(4000), adjust: str, author: str, written_at: z.number().int()
	})).optional(),
	sessions: z.array(savedSession).default([]),
	races: z.array(raceSchema.extend({ route: routeSchema.nullish(), sheet: sheetSchema.extend({ author: str }).nullish() })).default([]),
	products: z.array(z.object({
		name: z.string().min(1).max(120), brand: str, kind: z.enum(PRODUCT_KINDS), serving: str,
		carbs_g: num, ratio: str, sodium_mg: num, caffeine_mg: num, stock: num, note: str
	})).default([]),
	circuits: z.array(circuitSchema.extend({ note: str })).default([]),
	issues: z.array(z.object({
		kind: z.enum(ISSUE_KINDS), label: z.string().min(1).max(200), start: dateSchema, end: dateSchema.nullish(),
		body_part: z.enum(BODY_PARTS).nullish(), side: z.enum(ISSUE_SIDES).nullish(),
		log: z.array(z.object({ date: dateSchema, severity: num, note: str })).default([])
	})).default([]),
	guides: z.array(z.object({ title: z.string().min(1).max(120), body: z.string().min(1).max(8000) })).default([])
});
export type Export = z.infer<typeof exportSchema>;

export const listGuides = () => all<{ title: string; body: string }>('select * from guide order by rowid');
export const saveGuide = (title: string, body: string) => upsert('guide', 'title', { title, body });

type Seen = { kinds: string[]; at: number };
/** Sessions whose end was shown. Their numbers change with an import, so this follows the session itself. */
const seenSessions = () => new Map(
	all<{ id: number; kinds: string; seen_at: number }>("select cast(substr(key, 2) as int) id, kinds, seen_at from reward where key glob 's[0-9]*'")
		.map(({ id, kinds, seen_at }) => [id, { kinds: JSON.parse(kinds), at: seen_at } as Seen])
);
const sameSession = (s: { date: string; type: string; title: string }) => JSON.stringify([s.date, s.type, s.title]);

export function exportAll() {
	const seen = seenSessions();
	const fuels = fuelsBetween('0000-01-01', '9999-12-31');
	return {
		sentes: 1 as const,
		profile: getSetting('profile'),
		fuel_goal: getSetting('fuel_goal') === undefined ? undefined : Number(getSetting('fuel_goal')),
		easy_hr: getSetting('easy_hr') ? Number(getSetting('easy_hr')) : undefined,
		wake_steps: listWakeSteps().map(without),
		days: all<object>(
			`select date, nap_min, steps_manual, worn_part from day
			 where nap_min is not null or steps_manual is not null or worn_part is not null order by date`
		).map(without),
		facts: listFacts().map(({ kind, text, since, avoid_days }) => without({ kind, text, since, avoid_days: avoid_days.length ? avoid_days : undefined })),
		weeks: all<object>('select * from week order by start').map(without),
		week_reviews: listWeekReviews().map(without),
		sessions: sessionsBetween('0000-01-01', '9999-12-31').map(({ id, position: _, ...s }) => {
			const { session_id: __, ...fuel } = fuels.get(id) ?? { session_id: 0 };
			return without({ ...s, fuel: Object.keys(fuel).length ? without(fuel) : null, seen: seen.get(id) });
		}),
		races: listRaces().map(({ id, main, ...r }) => {
			const { race_id: _, ...sheet } = getSheet(id) ?? { race_id: 0 };
			return without({ ...r, main: main === 1, route: getRoute(id), sheet: Object.keys(sheet).length ? without(sheet) : null });
		}),
		products: listProducts().map(({ id: _, ...p }) => without(p)),
		circuits: listCircuits().map(without),
		issues: listIssues().map(({ id: _, log, earlier: __, ...i }) => ({ ...without(i), log: log.map(without) })),
		guides: listGuides()
	};
}

export const isEmpty = () =>
	!get('select 1 from session union all select 1 from race union all select 1 from week limit 1');

/** Replaces the plan, races and nutrition with the file's. Watch data stays. */
export function importAll(data: Export) {
	transaction(() => {
		// A file from before `seen` existed says nothing of it: what this app remembers does.
		const seen = seenSessions();
		const remembered = new Map(sessionsBetween('0000-01-01', '9999-12-31').flatMap((s) => (seen.has(s.id) ? [[sameSession(s), seen.get(s.id)!]] : [])));
		run("delete from reward where key glob 's[0-9]*'");
		for (const table of ['fuel', 'session', 'week', 'race', 'product', 'circuit', 'issue', 'guide', 'fact', 'proposal']) run(`delete from ${table}`);
		if (data.profile) setSetting('profile', data.profile);
		if (data.fuel_goal) setSetting('fuel_goal', String(data.fuel_goal));
		if (data.easy_hr) saveEasyCap(data.easy_hr);
		if (data.wake_steps) {
			run('delete from wake_step');
			saveWakeSteps(data.wake_steps);
		}
		data.days?.forEach((d) => upsert('day', 'date', without(d) as Record<string, string | number>));
		data.weeks.forEach(saveWeek);
		if (data.week_reviews) {
			run('delete from week_review');
			data.week_reviews.forEach((r) => upsert('week_review', 'start', without(r) as Record<string, string | number>));
		}
		for (const { fuel, original, reason, done, auto, actual_min, km, gain_m, rating, effort, feeling, context, tags, companions, coach, logged_by, seen: told, ...planned } of data.sessions) {
			const id = addSession(planned);
			run(
				`update session set original = ?, reason = ?, done = ?, auto = ?, actual_min = ?, km = ?, gain_m = ?, rating = ?,
				 effort = ?, feeling = ?, context = ?, tags = ?, companions = ?, coach = ?, logged_by = ? where id = ?`,
				original ? JSON.stringify(original) : null, reason ?? null, done ?? 0, auto ?? 1, actual_min ?? null, km ?? null,
				gain_m ?? null, rating ?? null, effort ?? null, feeling ?? null, context ?? null, JSON.stringify([...new Set(tags)]),
				JSON.stringify(companions ?? []), coach ?? null, logged_by ?? null, id
			);
			if (fuel) saveFuel(id, without(fuel));
			const shown = told ?? remembered.get(sameSession(planned));
			if (shown) run('insert into reward (key, kinds, seen_at) values (?, ?, ?)', `s${id}`, JSON.stringify(shown.kinds), shown.at);
		}
		// After the tests, whose use of products is already counted in the exported stock.
		data.products.forEach((p) => saveProduct(p as ProductInput));
		for (const { main, route, sheet, ...race } of data.races) {
			const row = { ...without(race), main: main ? 1 : 0 } as Record<string, string | number>;
			const id = Number(run(`insert into race (${Object.keys(row).join(', ')}) values (${Object.keys(row).map(() => '?').join(', ')})`, ...Object.values(row)).lastInsertRowid);
			if (route) saveRoute(id, route);
			if (sheet) {
				const { author, ...rest } = sheet;
				writeSheet(id, rest, author ?? null);
			}
		}
		data.facts.forEach((f) => remember(f));
		data.circuits.forEach((c) => saveCircuit({ ...c, note: c.note ?? undefined }));
		for (const issue of data.issues) {
			const id = openIssue(issue.kind, issue.label, issue.start, null, issue.body_part ?? null, issue.side ?? null);
			issue.log.forEach((l) => logIssue(id, l.date, l.severity ?? null, l.note ?? null));
			if (issue.end) closeIssue(id, issue.end);
		}
		data.guides.forEach((g) => saveGuide(g.title, g.body));
	});
	refill();
}
