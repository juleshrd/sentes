/**
 * Gut training. Each test has a target in grams of carbohydrate per hour, what was
 * really taken, and how the gut took it. The rules: climb by about 10 g/h at a time up
 * to the goal, and hold while the gut scores under 6 out of 10.
 */
import { addDays } from '../dates.js';
import { t } from '../i18n/index.js';
import { exact } from '../format.js';
import type { Fuel, Product } from '../types.js';
import { all, get, getSetting, run, upsert } from './db.js';

const STEP = 10;
const FIRST_LEVEL = 30;
const DEFAULT_GOAL = 80;
export const GUT_OK = 6;

type Row = Omit<Fuel, 'items' | 'symptoms'> & { items: string; symptoms: string | null };
const parse = <T extends Row>(row: T) => ({
	...row,
	items: JSON.parse(row.items) as Fuel['items'],
	symptoms: row.symptoms === null ? null : (JSON.parse(row.symptoms) as string[])
});

export function getFuel(sessionId: number): Fuel | null {
	const row = get<Row>('select * from fuel where session_id = ?', sessionId);
	return row ? parse(row) : null;
}

export function fuelsBetween(from: string, to: string): Map<number, Fuel> {
	const rows = all<Row>(
		'select f.* from fuel f join session s on s.id = f.session_id where s.date between ? and ?', from, to
	);
	return new Map(rows.map((row) => [row.session_id, parse(row)] as const));
}

export type FuelInput = Partial<Omit<Fuel, 'session_id'>>;

/** Carbohydrates from the items, when each one's content is known. */
export function carbsOf(items: Fuel['items'], products: Product[]): number | null {
	let total = 0;
	for (const item of items) {
		const product = products.find((p) => same(p.name, item.product));
		const each = product?.carbs_g;
		const carbs = item.carbs_g ?? (each == null ? (product?.kind === 'electrolytes' ? 0 : null) : each * item.quantity);
		if (carbs === null) return null;
		total += carbs;
	}
	return items.length ? Math.round(total) : null;
}

/** Sodium from the items, only when every one of them has a known content. */
export function sodiumOf(items: Fuel['items'], products: Product[]): number | null {
	if (!items.length) return null;
	let total = 0;
	for (const item of items) {
		const sodium = products.find((p) => same(p.name, item.product))?.sodium_mg;
		if (sodium === null || sodium === undefined) return null;
		total += sodium * item.quantity;
	}
	return Math.round(total);
}

/** Returns the fields that already held something else, which are kept unless `overwrite`. */
export function saveFuel(sessionId: number, input: FuelInput, overwrite = true): string[] {
	const before = getFuel(sessionId);
	const kept: string[] = [];
	const row: Record<string, string | number | null> = { session_id: sessionId };
	const values = { ...input };
	// Carbohydrates worked out from items that will not be saved would describe neither list.
	const keepsItems = !overwrite && before?.items.length && JSON.stringify(before.items) !== JSON.stringify(values.items);
	if (values.items && values.carbs_g === undefined && !keepsItems) {
		const products = listProducts();
		// Unknown now: a total worked out from the earlier items goes with them, one the runner gave stays.
		const outdated = before?.items.length && before.carbs_g !== null && before.carbs_g === carbsOf(before.items, products);
		values.carbs_g = carbsOf(values.items, products) ?? (outdated ? null : undefined);
	}
	for (const [key, value] of Object.entries(values)) {
		if (value === undefined) continue;
		const next = Array.isArray(value) ? JSON.stringify(value) : (value as string | number | null);
		const old = before?.[key as keyof Fuel] ?? null;
		const oldText = Array.isArray(old) ? (old.length || key === 'symptoms' ? JSON.stringify(old) : null) : old;
		if (!overwrite && oldText !== null && oldText !== next) kept.push(key);
		else row[key] = next;
	}
	if (typeof row.items === 'string') useStock(before?.items ?? [], values.items!);
	upsert('fuel', 'session_id', row);
	return kept;
}
export const deleteFuel = (sessionId: number) => run('delete from fuel where session_id = ?', sessionId);

/** Nothing is tested on a rest day. What was really taken stays. */
const WAS_TAKEN = "(carbs_g is not null or gut is not null or items != '[]')";
export function dropFuelTarget(sessionId: number) {
	run(`delete from fuel where session_id = ? and not ${WAS_TAKEN}`, sessionId);
	run('update fuel set planned_gh = null, plan = null where session_id = ?', sessionId);
}

export type FuelTest = Fuel & { date: string; title: string; done: 0 | 1; planned_min: number | null; actual_min: number | null; gh: number | null; sodium_mg: number | null };

export const actualRate = (fuel: Pick<Fuel, 'carbs_g' | 'minutes'>, sessionMinutes: number | null): number | null => {
	const minutes = fuel.minutes ?? sessionMinutes;
	return fuel.carbs_g !== null && minutes ? Math.round((fuel.carbs_g / minutes) * 60) : null;
};

export function fuelTests(): FuelTest[] {
	const products = listProducts();
	return all<Row & Omit<FuelTest, keyof Fuel | 'gh' | 'sodium_mg'>>(
		`select f.*, s.date, s.title, s.done, s.planned_min, s.actual_min
		 from fuel f join session s on s.id = f.session_id where s.type != 'Repos' or ${WAS_TAKEN} order by s.date, s.position`
	).map((row) => {
		const fuel = parse(row);
		return { ...fuel, gh: actualRate(fuel, row.actual_min), sodium_mg: sodiumOf(fuel.items, products) };
	});
}

export const fuelGoal = () => Number(getSetting('fuel_goal') ?? DEFAULT_GOAL);

/** Below this, eating on the way brings little: no level to suggest. */
const FUEL_FROM_MIN = 75;
/** Whether an effort long enough to eat during was done lately, or is coming in the plan. */
export const needsFuel = (day: string) =>
	get(`select 1 from session where date >= ? and type not in ('Renfo', 'Repos') and max(coalesce(planned_min, 0), coalesce(actual_min, 0)) >= ?
		union all select 1 from activity where date >= ? and is_run(sport) and duration_s >= ? limit 1`,
	addDays(day, -60), FUEL_FROM_MIN, addDays(day, -60), FUEL_FROM_MIN * 60) !== undefined;

export interface NextLevel { gh: number; verdict: 'start' | 'up' | 'hold' | 'goal'; why: string }

/** The level the next test should aim for. `tests` are in date order; those without a gut score, or with tablets alone, are ignored. */
export function nextLevel(tests: Pick<FuelTest, 'planned_gh' | 'gh' | 'gut' | 'symptoms'>[], goal: number): NextLevel {
	const rated = tests.filter((t) => t.gut !== null && t.gh !== 0 && (t.gh ?? t.planned_gh) !== null);
	const last = rated.at(-1);
	if (!last) return { gh: Math.min(FIRST_LEVEL, goal), verdict: 'start', why: t('Premier test : on commence bas.') };
	// Going past the target once does not skip a level.
	const reached = Math.min(last.gh ?? Infinity, last.planned_gh ?? Infinity);
	const level = Math.max(STEP, Math.round(reached / STEP) * STEP);
	if (last.gut! < GUT_OK) {
		const twice = (rated.at(-2)?.gut ?? 10) < GUT_OK;
		return {
			gh: Math.min(level, goal),
			verdict: 'hold',
			why: twice
				? t('Ventre sous 6 deux fois de suite : reste à ce palier.')
				: t('Ventre sous 6 au dernier test : refais ce palier avant de monter.')
		};
	}
	if (level >= goal) return { gh: goal, verdict: 'goal', why: t('Objectif atteint : répète avec les produits de ta course.') };
	return {
		gh: Math.min(level + STEP, goal),
		verdict: 'up',
		why: t('{n} g/h passés avec un ventre à {gut}/10 : tu peux monter.', { n: level, gut: exact(last.gut!) })
	};
}

/** The highest rate the gut has taken well. */
export const bestRate = (tests: Pick<FuelTest, 'gh' | 'gut' | 'symptoms'>[]) =>
	tests.reduce<number | null>(
		(best, t) => (t.gh && t.gut !== null && t.gut >= GUT_OK && !t.symptoms?.length ? Math.max(best ?? 0, t.gh) : best),
		null
	);

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const quantity = (items: Fuel['items'], name: string) =>
	items.reduce((total, i) => (same(i.product, name) ? total + i.quantity : total), 0);

/** Takes what was used out of the stock, counting only what changed when a test is corrected. */
function useStock(before: Fuel['items'], after: Fuel['items']) {
	for (const product of listProducts()) {
		const used = quantity(after, product.name) - quantity(before, product.name);
		if (product.stock !== null && used) run('update product set stock = max(0, stock - ?) where id = ?', used, product.id);
	}
}

export const listProducts = () => all<Product>('select * from product order by kind, name');
export type ProductInput = Partial<Omit<Product, 'id'>> & { name: string; kind: string };
export const saveProduct = (p: ProductInput) => {
	// The exact name first: an older database can hold both spellings. SQLite's nocase stops at accents, same() does not.
	const names = listProducts().map(({ name }) => name);
	const name = names.find((n) => n === p.name) ?? names.find((n) => same(n, p.name)) ?? p.name;
	const row = Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)) as Record<string, string | number | null>;
	upsert('product', 'name', { ...row, name });
};
export const deleteProduct = (name: string) => run('delete from product where name = ? collate nocase', name).changes > 0;

export interface ProductRecord extends Product {
	tests: number;
	last: string | null;
	gut: number | null;
	symptoms: string[];
	symptom_counts: { symptom: string; tests: number }[];
}
/** Each product with what the tests said about it. */
export function productRecords(tests = fuelTests()): ProductRecord[] {
	return listProducts().map((product) => {
		const used = tests.filter((t) => quantity(t.items, product.name) > 0);
		const guts = used.flatMap((t) => t.gut ?? []);
		const counts = new Map<string, number>();
		for (const test of used) {
			for (const symptom of new Set(test.symptoms ?? [])) counts.set(symptom, (counts.get(symptom) ?? 0) + 1);
		}
		return {
			...product,
			tests: used.length,
			last: used.at(-1)?.date ?? null,
			gut: guts.length ? Math.round((guts.reduce((a, b) => a + b, 0) / guts.length) * 10) / 10 : null,
			symptoms: [...new Set(used.flatMap((t) => t.symptoms ?? []))],
			symptom_counts: [...counts]
				.map(([symptom, tests]) => ({ symptom, tests }))
				.sort((a, b) => b.tests - a.tests || a.symptom.localeCompare(b.symptom))
		};
	});
}
