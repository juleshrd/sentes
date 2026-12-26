/**
 * The race sheet: when the runner should reach each point, what to take from one to the next, and
 * how far ahead of the cut-offs that is. Everything is worked out again from the course, the target
 * time and the nutrition tests each time, so that a test logged later shows at once.
 */
import * as z from 'zod';
import { t } from '../i18n/index.js';
import type { FuelItem, Product, Race, RacePoint, RaceRoute, RaceSheet } from '../types.js';
import { get, transaction, upsert } from './db.js';
import { fuelTests, GUT_OK, productRecords, type FuelTest, type ProductRecord } from './nutrition.js';
import { PlanError, timeSchema } from './plan.js';
import { climbed, getRoute } from './race-route.js';
import { getRace, saveRace } from './races.js';

const text = (max: number) => z.string().trim().min(1).max(max);
export const POINT_KINDS = ['aid', 'water', 'crew', 'check'] as const;

export const pointSchema = z.object({
	name: text(80),
	km: z.number().min(0).max(1000).describe('From the start, along the course. 0 is the start itself, only useful to say what to leave with.'),
	kind: z.enum(POINT_KINDS).default('aid').describe('aid = food and drink, water = drink only, crew = only their own people, check = a time check or landmark with nothing to take'),
	cutoff: timeSchema.optional().describe('Official cut-off there, HH:MM on the clock. Past midnight, the app works out the day.'),
	stop_min: z.number().min(0).max(240).optional().describe('Minutes planned standing there'),
	offers: text(200).optional().describe('What the organiser serves there, only as published'),
	take: z.array(z.object({
		product: text(120).describe('Exact name of a saved product when there is one'),
		quantity: z.number().positive().max(100).describe('In servings of that product'),
		carbs_g: z.number().min(0).max(1000).optional().describe('Total for this line, only for something that is not a saved product and whose label gives it')
	})).max(12).optional().describe('What to eat and drink from here to the next point'),
	fluid_ml: z.number().int().min(0).max(10_000).optional().describe('To drink from here to the next point'),
	note: text(300).optional()
});

export const sheetSchema = z.object({
	start: timeSchema.nullish().describe('Start time of the race, HH:MM'),
	fade_pct: z.number().min(0).max(40).nullish().describe('How much slower the runner expects to be at the finish than at the start, for the same slope, in percent. 0 or left out: even effort.'),
	planned_gh: z.number().min(0).max(150).nullish().describe('Carbs per hour to aim for. Take it from their tests (fuel.tested in get_race_sheet). With no test, leave it out and say so.'),
	points: z.array(pointSchema).max(60).optional().describe('Every aid station and cut-off, in order. The finish is added by itself. Replaces the whole list.'),
	gear: z.array(text(120)).max(40).optional().describe('What to carry: mandatory kit first, as the rules list it'),
	advice: z.array(text(300)).max(8).optional().describe('Pacing and mental cues for this course and this runner, one idea each, short enough to read while running')
});
export type SheetInput = z.infer<typeof sheetSchema>;

type Row = { race_id: number; start: string | null; fade_pct: number | null; planned_gh: number | null; points: string; gear: string; advice: string; author: string | null };

export function getSheet(raceId: number): RaceSheet | null {
	const row = get<Row>('select * from race_sheet where race_id = ?', raceId);
	return row ? { ...row, points: JSON.parse(row.points), gear: JSON.parse(row.gear), advice: JSON.parse(row.advice) } : null;
}
export const hasSheet = (raceId: number) => get('select 1 from race_sheet where race_id = ? union all select 1 from race_route where race_id = ?', raceId, raceId) !== undefined;

/** The organiser's kilometres and the file's rarely agree to the metre. */
const OVER = 1.03;

export function saveSheet(raceId: number, input: SheetInput & { target_min?: number }, author: string | null) {
	transaction(() => {
		const race = getRace(raceId);
		if (!race) throw new PlanError(`No race ${raceId}.`);
		const { target_min, ...sheet } = input;
		const { points } = sheet;
		if (points) {
			const back = points.findIndex((p, i) => i > 0 && p.km <= points[i - 1].km);
			if (back > 0) throw new PlanError(`Points must go from the start to the finish: "${points[back].name}" (km ${points[back].km}) comes after "${points[back - 1].name}" (km ${points[back - 1].km}).`);
			const length = lengthOf(race, getRoute(raceId));
			const beyond = length && points.find((p) => p.km > length * OVER);
			if (beyond) throw new PlanError(`"${beyond.name}" is at km ${beyond.km}, but the course is ${Math.round(length * 10) / 10} km long. Check the point, or the course.`);
		}
		if (target_min !== undefined) saveRace({ target_min }, raceId);
		writeSheet(raceId, sheet, author);
	});
}
/** As it is: for a file exported from here. */
export function writeSheet(raceId: number, sheet: SheetInput, author: string | null) {
	const row: Record<string, string | number | null> = { race_id: raceId, author };
	for (const [key, value] of Object.entries(sheet)) if (value !== undefined) row[key] = Array.isArray(value) ? JSON.stringify(value) : value;
	upsert('race_sheet', 'race_id', row);
}

const lengthOf = (race: Race, route: RaceRoute | null) => (route ? route.distance_m / 1000 : race.distance_km);

/**
 * How hard a metre is on a slope, against a flat one. Up: the cost measured by Minetti (2002).
 * Down: runners get back much less than the laboratory says, so the help stops at 12 %.
 */
export function effort(slope: number): number {
	const i = Math.max(-0.4, Math.min(0.4, slope));
	const cost = (155.4 * i ** 5 - 30.4 * i ** 4 - 43.3 * i ** 3 + 46.3 * i ** 2 + 19.5 * i + 3.6) / 3.6;
	return Math.max(0.88, cost);
}

/** Minutes of running to reach a distance, for a given total. */
export function pacer(length_m: number, profile: RaceRoute['profile'], moving_min: number, fade_pct: number): (at_m: number) => number {
	const points = profile.length > 1 ? profile : [[0, 0], [length_m, 0]] as [number, number][];
	const reached = [0];
	for (let i = 1; i < points.length; i++) {
		const run = points[i][0] - points[i - 1][0];
		const middle = (points[i][0] + points[i - 1][0]) / 2 / length_m;
		reached.push(reached[i - 1] + (run ? run * effort((points[i][1] - points[i - 1][1]) / run) * (1 + (fade_pct / 100) * middle) : 0));
	}
	return (at) => {
		if (at <= 0) return 0;
		if (at >= length_m) return moving_min;
		const next = Math.max(1, points.findIndex((p) => p[0] >= at));
		const [a, b] = [points[next - 1][0], points[next][0]];
		const value = reached[next - 1] + ((reached[next] - reached[next - 1]) * (at - a)) / (b - a || 1);
		// Without a profile, the slowing down happens inside one long stretch.
		const share = profile.length > 1 ? value / reached.at(-1)! : (at / length_m) * (1 + (fade_pct / 200) * (at / length_m)) / (1 + fade_pct / 200);
		return moving_min * share;
	};
}

const DAY = 1440;
const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
export const clockAt = (start: string, after_min: number) => {
	const minutes = minutesOf(start) + Math.round(after_min);
	const pad = (n: number) => String(n).padStart(2, '0');
	return { time: `${pad(Math.floor(minutes / 60) % 24)}:${pad(minutes % 60)}`, day: Math.floor(minutes / DAY) };
};

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const okTests = (tests: FuelTest[]) => tests.filter((test) => test.done && test.gh !== null && test.gut !== null && test.gut >= GUT_OK && !test.symptoms?.length);

/** What the tests really showed: the best rate that went down well, and for how long it was held. */
export function testedRate(tests = fuelTests()) {
	const good = okTests(tests);
	const best = good.reduce<FuelTest | null>((a, b) => (!a || b.gh! > a.gh! ? b : a), null);
	return best && {
		gh: best.gh!, date: best.date, minutes: best.minutes ?? best.actual_min!, tests: good.length,
		longest_min: Math.max(...good.map((test) => test.minutes ?? test.actual_min ?? 0))
	};
}

export type SheetView = NonNullable<ReturnType<typeof viewSheet>>;

export function viewSheet(raceId: number) {
	const race = getRace(raceId);
	if (!race) return null;
	const route = getRoute(raceId);
	const sheet = getSheet(raceId);
	const length = lengthOf(race, route);
	const start = sheet?.start ?? null;
	const tests = fuelTests();
	const products = productRecords(tests);
	const planned_gh = sheet?.planned_gh ?? null;

	const given: RacePoint[] = (sheet?.points ?? []).filter((p) => !length || p.km < length - 0.05);
	const finish = (sheet?.points ?? []).find((p) => length && p.km >= length - 0.05);
	const all: (RacePoint & { role: 'start' | 'point' | 'finish' })[] = [
		{ ...(given[0]?.km === 0 ? given[0] : { name: t('Départ'), km: 0, kind: 'check' as const }), role: 'start' },
		...given.filter((p) => p.km > 0).map((p) => ({ ...p, role: 'point' as const })),
		...(length ? [{ ...(finish ?? { name: t('Arrivée'), kind: 'check' as const }), km: length, role: 'finish' as const }] : [])
	];
	const stops = all.reduce((sum, p) => sum + (p.role === 'point' ? p.stop_min ?? 0 : 0), 0);
	const moving = race.target_min === null ? null : race.target_min - stops;
	const time = length && moving !== null && moving > 0 ? pacer(length * 1000, route?.profile ?? [], moving, sheet?.fade_pct ?? 0) : null;

	let stopped = 0, limitBefore = 0;
	const points = all.map((p, i) => {
		const arrive_min = time ? time(p.km * 1000) + stopped : null;
		if (p.role === 'point') stopped += p.stop_min ?? 0;
		let limit_min: number | null = null;
		if (p.cutoff && start && p.role !== 'start') {
			// The first time the clock shows it after the previous cut-off.
			limit_min = minutesOf(p.cutoff) - minutesOf(start);
			while (limit_min <= limitBefore) limit_min += DAY;
			limitBefore = limit_min;
		} else if (p.role === 'finish') limit_min = race.time_limit_min;
		const next = all[i + 1];
		const between = next && route?.profile.length ? climbed(route.profile.filter(([at]) => at >= p.km * 1000 - 1 && at <= next.km * 1000 + 1)) : null;
		const leg_min = next && time ? time(next.km * 1000) - time(p.km * 1000) : null;
		const take = (p.take ?? []).map((item) => describeItem(item, products));
		const carbs = take.length && take.every((item) => item.carbs_g !== null) ? Math.round(take.reduce((sum, item) => sum + item.carbs_g!, 0)) : null;
		return {
			role: p.role, name: p.name, km: Math.round(p.km * 10) / 10, kind: p.kind, offers: p.offers ?? null, note: p.note ?? null, stop_min: p.stop_min ?? null,
			arrive_min: arrive_min === null ? null : Math.round(arrive_min),
			arrive: arrive_min !== null && start ? clockAt(start, arrive_min) : null,
			cutoff: limit_min !== null && start ? clockAt(start, limit_min) : p.cutoff ? { time: p.cutoff, day: 0 } : null,
			cutoff_min: limit_min,
			margin_min: limit_min !== null && arrive_min !== null ? Math.floor(limit_min - arrive_min) : null,
			leg: next ? {
				km: Math.round((next.km - p.km) * 10) / 10,
				gain_m: between && Math.round(between.gain), loss_m: between && Math.round(between.loss),
				min: leg_min === null ? null : Math.round(leg_min),
				/** What the planned rate asks for until the next point. */
				aim_g: planned_gh !== null && leg_min !== null ? Math.round((planned_gh * leg_min) / 60) : null,
				take, carbs_g: carbs, gh: carbs !== null && leg_min ? Math.round((carbs / leg_min) * 60) : null,
				fluid_ml: p.fluid_ml ?? null
			} : null
		};
	});

	const needs = new Map<string, { product: string; quantity: number; known: ProductRecord | null }>();
	for (const item of points.flatMap((p) => p.leg?.take ?? [])) {
		const key = item.product.toLowerCase();
		const known = products.find((p) => same(p.name, item.product)) ?? null;
		needs.set(key, { product: known?.name ?? item.product, quantity: (needs.get(key)?.quantity ?? 0) + item.quantity, known });
	}
	const legs = points.flatMap((p) => p.leg ?? []);
	const carbs = legs.some((l) => l.take.length) && legs.every((l) => !l.take.length || l.carbs_g !== null) ? legs.reduce((sum, l) => sum + (l.carbs_g ?? 0), 0) : null;
	const tested = testedRate(tests);
	return {
		race, route, start, author: sheet?.author ?? null, fade_pct: sheet?.fade_pct ?? null, gear: sheet?.gear ?? [], advice: sheet?.advice ?? [],
		prepared: sheet !== null, length_km: length, stops_min: stops, moving_min: moving, points,
		fuel: {
			planned_gh, tested,
			/** The planned rate, against the tests: `none` when no test went well, so nothing backs it. */
			verdict: planned_gh === null ? null : !tested ? 'none' as const : planned_gh > tested.gh * 1.05 ? 'above' as const : 'tested' as const,
			total_g: carbs,
			real_gh: carbs !== null && moving ? Math.round((carbs / moving) * 60) : null,
			products: [...needs.values()].map(({ product, quantity, known }) => ({
				product, quantity: Math.round(quantity * 100) / 100, serving: known?.serving ?? null, saved: known !== null,
				tests: known?.tests ?? 0, gut: known?.gut ?? null, stock: known?.stock ?? null
			}))
		}
	};
}

function describeItem(item: FuelItem, products: Product[]) {
	const known = products.find((p) => same(p.name, item.product));
	const each = known?.carbs_g ?? null;
	return { product: known?.name ?? item.product, quantity: item.quantity, carbs_g: item.carbs_g ?? (each === null ? null : Math.round(each * item.quantity * 10) / 10) };
}

/** What the assistant should fix or tell the runner. In English, like every message of the tools. */
export function sheetWarnings(view: SheetView): string[] {
	const { race, route, points, fuel, length_km, moving_min } = view;
	const out: string[] = [];
	if (!route) out.push('No course saved: times assume flat ground. Use save_race_route.');
	else if (!route.profile.length) out.push('The course file has no elevation: times assume flat ground. Tell the runner.');
	if (!length_km) out.push('No distance and no course: nothing can be worked out.');
	if (route && race.distance_km && Math.abs(route.distance_m / 1000 / race.distance_km - 1) > 0.07) out.push(`The file measures ${Math.round(route.distance_m / 100) / 10} km, the race is listed at ${race.distance_km} km. Check that it is the right course and the right year.`);
	if (race.target_min === null) out.push('No target time: no passing times. Agree on one with the runner, then pass target_min.');
	else if (moving_min !== null && moving_min <= 0) out.push('The stops last longer than the target time.');
	if (!view.start) out.push('No start time: passing times count from the start, not on the clock.');
	for (const p of points) {
		if (p.margin_min !== null && p.margin_min < 0) out.push(`${p.name}: ${-p.margin_min} min after the cut-off.`);
		else if (p.margin_min !== null && p.margin_min < 20) out.push(`${p.name}: only ${p.margin_min} min before the cut-off.`);
		if (p.leg?.aim_g && p.leg.carbs_g !== null && Math.abs(p.leg.carbs_g / p.leg.aim_g - 1) > 0.25) out.push(`From ${p.name}: ${p.leg.carbs_g} g of carbs to take, for ${p.leg.aim_g} g at the planned rate.`);
	}
	if (!fuel.tested) out.push(`No nutrition test went well yet, so nothing backs a rate for this runner. ${fuel.planned_gh === null ? 'Do not invent one' : 'The sheet says that the planned rate is untested'}: tell them, and offer to plan tests on their long runs.`);
	else {
		if (fuel.verdict === 'above') out.push(`${fuel.planned_gh} g/h is above the ${fuel.tested.gh} g/h that went down well. The sheet says so: tell the runner, and which long runs could test it.`);
		if (race.target_min && race.target_min > fuel.tested.longest_min * 3) out.push(`Their longest good test lasted ${fuel.tested.longest_min} min, for a race of ${race.target_min} min: what happens later is unknown. Say it.`);
	}
	for (const p of fuel.products) {
		if (!p.saved) out.push(`"${p.product}" is not a saved product: reuse an exact name, or add it with save_product.`);
		else if (!p.tests) out.push(`"${p.product}" was never tested on a run.`);
		if (p.stock !== null && p.stock < p.quantity) out.push(`"${p.product}": ${p.quantity} needed, ${p.stock} at home.`);
	}
	return out;
}
