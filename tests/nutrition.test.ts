import { beforeEach, describe, expect, it } from 'vitest';
import { resetForTests, run as sql } from '#lib/server/db.js';
import { bestRate, fuelsBetween, fuelTests, listProducts, needsFuel, nextLevel, productRecords, saveFuel, saveProduct } from '#lib/server/nutrition.js';
import { addSession } from '#lib/server/plan.js';
import { getSession, logFeedback } from '#lib/server/sessions.js';

beforeEach(resetForTests);
const test = (planned_gh: number | null, gh: number | null, gut: number | null, symptoms: string[] | null = null) => ({ planned_gh, gh, gut, symptoms });

describe('next level', () => {
	it('starts low', () => expect(nextLevel([], 80)).toMatchObject({ gh: 30, verdict: 'start' }));
	it('climbs by ten from the target, not from an overshoot', () => expect(nextLevel([test(30, 41, 8.5)], 80).gh).toBe(40));
	it('uses what was taken when it fell short', () => expect(nextLevel([test(60, 40, 8)], 80).gh).toBe(50));
	it('holds after a bad gut', () => expect(nextLevel([test(50, 50, 5)], 80)).toMatchObject({ gh: 50, verdict: 'hold' }));
	it('names the second bad test in a row', () => expect(nextLevel([test(50, 50, 5), test(50, 50, 4)], 80).why).toContain('deux fois'));
	it('ignores tests without a gut score', () => expect(nextLevel([test(50, 50, null)], 80).verdict).toBe('start'));
	it('stops at the goal', () => expect(nextLevel([test(80, 82, 9)], 80)).toMatchObject({ gh: 80, verdict: 'goal' }));
});

it('only matters once an effort is long enough to eat during', () => {
	addSession({ date: '2030-01-07', type: 'EF', title: 'Footing', planned_min: 34 });
	addSession({ date: '2030-01-08', type: 'Renfo', title: 'Gainage', planned_min: 90 });
	expect(needsFuel('2030-01-07')).toBe(false);
	addSession({ date: '2030-03-07', type: 'Sortie longue', title: 'Longue', planned_min: 75 });
	expect(needsFuel('2030-01-07')).toBe(true);
	expect(needsFuel('2030-06-07')).toBe(false);
});

it('counts only well-tolerated tests in the best rate', () => {
	expect(bestRate([test(40, 40, 8), test(60, 60, 4), test(50, 50, 7, ['nausée'])])).toBe(40);
});

it('reads nutrition in one map for only the requested period', () => {
	const inside = addSession({ date: '2030-01-12', type: 'EF', title: 'Inside', planned_gh: 40 });
	const outside = addSession({ date: '2030-02-12', type: 'EF', title: 'Outside', planned_gh: 60 });
	const fuels = fuelsBetween('2030-01-01', '2030-01-31');
	expect([...fuels.keys()]).toEqual([inside]);
	expect(fuels.get(inside)).toMatchObject({ planned_gh: 40 });
	expect(fuels.has(outside)).toBe(false);
});

describe('products', () => {
	const session = () => {
		const id = addSession({ date: '2030-01-12', type: 'Sortie longue', title: 'SL', planned_min: 90, planned_gh: 40 });
		logFeedback(getSession(id)!, { actual_min: 90 }, 'Claude');
		return id;
	};

	it('works out g/h and takes what was used from the stock once', () => {
		saveProduct({ name: 'Gel', kind: 'gel', carbs_g: 30, stock: 5 });
		const id = session();
		saveFuel(id, { items: [{ product: 'gel', quantity: 2 }], gut: 8, symptoms: [] });
		expect(fuelTests()[0]).toMatchObject({ carbs_g: 60, gh: 40 });
		saveFuel(id, { items: [{ product: 'gel', quantity: 3 }] });
		expect(listProducts()[0].stock).toBe(2);
		expect(productRecords()[0]).toMatchObject({ tests: 1, gut: 8, last: '2030-01-12', symptoms: [] });
	});

	it('saving a name that differs only by case updates the existing product', () => {
		saveProduct({ name: 'Gel', kind: 'gel', carbs_g: 30, stock: 10 });
		saveProduct({ name: 'gel', kind: 'gel', stock: 20 });
		expect(listProducts()).toHaveLength(1);
		expect(listProducts()[0]).toMatchObject({ name: 'Gel', stock: 20 });
		const id = session();
		saveFuel(id, { items: [{ product: 'Gel', quantity: 2 }], gut: 8, symptoms: [] });
		expect(listProducts()[0].stock).toBe(18);
	});

	it('ignores the case of accented letters too', () => {
		saveProduct({ name: 'Électrolytes', kind: 'drink', stock: 10 });
		saveProduct({ name: 'électrolytes', kind: 'drink', stock: 4 });
		expect(listProducts()).toMatchObject([{ name: 'Électrolytes', stock: 4 }]);
	});

	it('updates the right product when an older database holds both spellings', () => {
		for (const name of ['Gel', 'gel']) sql("insert into product (name, kind, stock) values (?, 'gel', 10)", name);
		saveProduct({ name: 'gel', kind: 'gel', stock: 3 });
		expect(Object.fromEntries(listProducts().map((p) => [p.name, p.stock]))).toEqual({ Gel: 10, gel: 3 });
	});

	it('leaves carbohydrates empty when a product is unknown', () => {
		saveFuel(session(), { items: [{ product: 'Mystère', quantity: 1 }] });
		expect(fuelTests()[0]).toMatchObject({ carbs_g: null, gh: null });
	});

	it('counts electrolytes without carbs as zero, but not another unknown product', () => {
		saveProduct({ name: 'Tablets', kind: 'electrolytes', sodium_mg: 400, stock: 10 });
		const id = session();
		saveFuel(id, { items: [{ product: 'Tablets', quantity: 2 }] });
		expect(fuelTests()[0]).toMatchObject({ carbs_g: 0, gh: 0, sodium_mg: 800 });
		expect(listProducts()[0].stock).toBe(8);
		saveFuel(id, { items: [{ product: 'Tablets', quantity: 1 }, { product: 'Mystère', quantity: 1 }] });
		expect(fuelTests()[0]).toMatchObject({ carbs_g: null, sodium_mg: null });
	});

	it('does not take a run with tablets alone for a carb test', () => {
		saveProduct({ name: 'Drink', kind: 'drink', carbs_g: 60 });
		saveProduct({ name: 'Tablets', kind: 'electrolytes' });
		saveFuel(session(), { items: [{ product: 'Drink', quantity: 1 }], gut: 9, symptoms: [], minutes: 60 });
		const before = nextLevel(fuelTests(), 90);
		saveFuel(session(), { items: [{ product: 'Tablets', quantity: 2 }], gut: 9, symptoms: [], minutes: 60 });
		expect(fuelTests().map((t) => t.gh)).toEqual([60, 0]);
		expect(nextLevel(fuelTests(), 90)).toEqual(before);
		expect(bestRate(fuelTests())).toBe(60);
		expect(bestRate(fuelTests().slice(1))).toBeNull();
	});

	it('keeps the total the runner gave when an item is unknown', () => {
		const id = session();
		saveFuel(id, { carbs_g: 60 });
		saveFuel(id, { items: [{ product: 'Mystère', quantity: 1 }] });
		expect(fuelTests()[0].carbs_g).toBe(60);
	});

	it('gives sodium only when every item has a known content', () => {
		saveProduct({ name: 'Tablets', kind: 'electrolytes', sodium_mg: 400 });
		saveProduct({ name: 'Gel', kind: 'gel', carbs_g: 25 });
		const id = session();
		saveFuel(id, { items: [{ product: 'Tablets', quantity: 1 }, { product: 'Gel', quantity: 1 }] });
		expect(fuelTests()[0].sodium_mg).toBeNull();
		saveFuel(id, { items: [{ product: 'Tablets', quantity: 2 }] });
		expect(fuelTests()[0].sodium_mg).toBe(800);
	});

	it('counts each symptom per product and keeps free text distinct', () => {
		saveProduct({ name: 'Gel', kind: 'gel', carbs_g: 25 });
		for (const symptoms of [['bloating', 'nausea'], ['bloating'], ['Bloating']]) {
			const id = session();
			saveFuel(id, { items: [{ product: 'Gel', quantity: 1 }], symptoms });
		}
		const record = productRecords()[0];
		expect(record.symptoms).toEqual(['bloating', 'nausea', 'Bloating']);
		expect(record.symptom_counts).toEqual(expect.arrayContaining([
			{ symptom: 'bloating', tests: 2 }, { symptom: 'nausea', tests: 1 }, { symptom: 'Bloating', tests: 1 }
		]));
	});

	it('does not count the carbs of items it did not keep', () => {
		saveProduct({ name: 'Gel', kind: 'gel', carbs_g: 25 });
		saveProduct({ name: 'Mystère', kind: 'bar' });
		const id = session();
		saveFuel(id, { items: [{ product: 'Mystère', quantity: 1 }] });
		expect(saveFuel(id, { items: [{ product: 'Gel', quantity: 3 }] }, false)).toEqual(['items']);
		expect(fuelTests()[0]).toMatchObject({ items: [{ product: 'Mystère' }], carbs_g: null });
	});
	it('keeps an earlier entry unless told to overwrite', () => {
		const id = session();
		saveFuel(id, { gut: 8 }, false);
		expect(saveFuel(id, { gut: 3, symptoms: ['nausée'] }, false)).toEqual(['gut']);
		expect(fuelTests()[0]).toMatchObject({ gut: 8, symptoms: ['nausée'] });
	});
});
