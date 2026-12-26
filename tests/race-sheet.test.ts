import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetForTests } from '#lib/server/db.js';
import { checkAddress, isPublic } from '#lib/server/download.js';
import { readGpx, readShort } from '#lib/server/gpx.js';
import { mcp } from '#lib/server/mcp.js';
import { saveFuel, saveProduct } from '#lib/server/nutrition.js';
import { addSession } from '#lib/server/plan.js';
import { buildRoute, climbed, getRoute, importGpx } from '#lib/server/race-route.js';
import { effort, pacer, saveSheet as save, sheetSchema, sheetWarnings, viewSheet } from '#lib/server/race-sheet.js';
import { deleteRace, saveRace } from '#lib/server/races.js';
import { exportAll, exportSchema, importAll } from '#lib/server/transfer.js';
import { run } from '#lib/server/db.js';

beforeEach(resetForTests);

const saveSheet = (id: number, input: object, author: string | null) => save(id, sheetSchema.parse(input), author);

/** Due north, a point every 20 m, with two hills of 100 m. */
const KM = 1 / 111.195;
function gpx(km: number, { ele = true, places = '', name = 'Les Deux Bosses', from = 45 } = {}) {
	const points = Array.from({ length: km * 50 + 1 }, (_, i) => {
		const at = i / 50;
		return `<trkpt lat="${(from + at * KM).toFixed(7)}" lon="6.5">${ele ? `<ele>${(500 + 100 * Math.sin((at / km) * 2 * Math.PI) ** 2).toFixed(1)}</ele>` : ''}</trkpt>`;
	});
	return `<?xml version="1.0"?>\n<gpx version="1.1">${places}<trk><name><![CDATA[${name}]]></name><trkseg>${points.join('\n')}</trkseg></trk></gpx>`;
}
const bytes = (text: string) => new TextEncoder().encode(text);
const race = (over = {}) => saveRace({ name: 'Essai', date: '2030-06-01', distance_km: 20, ...over });

describe('reading a GPX file', () => {
	it('gives length, climb, climbs and the places on the way', () => {
		const places = `<wpt lat="${45 + 5 * KM}" lon="6.5005"><name>Ravito &amp; eau</name></wpt><wpt lat="46" lon="7"><name>Parking</name></wpt>`;
		const route = buildRoute(readGpx(gpx(20, { places })));
		expect(route.name).toBe('Les Deux Bosses');
		expect(Math.abs(route.distance_m - 20_000)).toBeLessThan(20);
		expect(Math.abs(route.gain_m! - 200)).toBeLessThan(5);
		expect(Math.abs(route.loss_m! - 200)).toBeLessThan(5);
		expect(route.climbs).toHaveLength(2);
		expect(route.places).toHaveLength(1);
		expect(route.places[0].name).toBe('Ravito & eau');
		expect(Math.abs(route.places[0].at_m[0] - 5000)).toBeLessThan(30);
		expect(route.line.length).toBeLessThan(20);
	});
	it('finds a place twice when the course comes back', () => {
		const there = Array.from({ length: 101 }, (_, i) => 45 + (i / 20) * KM);
		const xml = `<gpx><wpt lat="${45 + 2 * KM}" lon="6"><name>Refuge</name></wpt><rte>${[...there, ...there.reverse()].map((lat) => `<rtept lon='6' lat='${lat}'/>`).join('')}</rte></gpx>`;
		const route = buildRoute(readGpx(xml));
		expect(route.places[0].at_m).toHaveLength(2);
		expect(route.profile).toEqual([]);
		expect(route.gain_m).toBeNull();
	});
	it('takes the course of this race when the file holds several', () => {
		const two = gpx(10, { name: 'Le 10' }).replace('</gpx>', '') + gpx(20, { name: 'Le 20', from: 47 }).replace(/^[\s\S]*?<trk>/, '<trk>');
		expect(readGpx(two).name).toBe('Le 20');
		expect(readGpx(two, 10_000)).toMatchObject({ name: 'Le 10', others: [{ name: 'Le 20' }] });
	});
	it('refuses what is not a whole GPX track', () => {
		expect(() => readGpx('<!doctype html><html></html>')).toThrow(/web page/);
		expect(() => readGpx('{}')).toThrow(/not a GPX/);
		expect(() => readGpx('<gpx><wpt lat="1" lon="2"><name>A</name></wpt></gpx>')).toThrow(/no track/);
		expect(() => readGpx(gpx(5).slice(0, 5000))).toThrow(/cut short/);
	});
	it('counts climbs, not the noise of the file', () => {
		expect(climbed([[0, 100], [1, 101], [2, 100], [3, 102], [4, 100]])).toEqual({ gain: 0, loss: 0 });
		expect(climbed([[0, 100], [1, 150], [2, 149], [3, 160], [4, 120], [5, 130]])).toEqual({ gain: 70, loss: 40 });
	});
});

describe.each(['fr', 'en'])('the script of the skill (%s)', (language) => {
	const script = /```python\n([\s\S]+?)```/.exec(readFileSync(`skills/${language}/sentes-course/SKILL.md`, 'utf8'))![1];
	const print = (xml: string) => {
		const folder = mkdtempSync(join(tmpdir(), 'sentes-'));
		writeFileSync(join(folder, 'script.py'), script);
		writeFileSync(join(folder, 'race.gpx'), xml);
		return execFileSync('python3', [join(folder, 'script.py'), join(folder, 'race.gpx')], { encoding: 'utf8', stdio: 'pipe' }).trim();
	};
	it('gives a text short enough to copy, that says the same as the file', () => {
		const xml = gpx(60);
		const text = print(xml);
		expect(text.length).toBeLessThan(8000);
		const [short, whole] = [buildRoute(readShort(text)), buildRoute(readGpx(xml))];
		expect(Math.abs(short.distance_m - whole.distance_m)).toBeLessThan(10);
		expect(Math.abs(short.gain_m! - whole.gain_m!)).toBeLessThan(10);
	});
	it('works without elevation', () => expect(buildRoute(readShort(print(gpx(10, { ele: false })))).profile).toEqual([]));
	it('catches a number copied wrong', () => {
		const text = print(gpx(20));
		const [body, check] = text.split('#');
		const numbers = body.split(/(?<=[ ;])/);
		numbers[5] = numbers[5].replace(/\d+/, (n) => String(Number(n) + 1));
		expect(() => readShort(`${numbers.join('')}#${check}`)).toThrow(/copying/);
		expect(() => readShort(body)).toThrow(/copying/);
		expect(() => readShort('hello')).toThrow(/script/);
	});
});

describe('passing times', () => {
	it('spend longer uphill, and add up to the target', () => {
		const route = buildRoute(readGpx(gpx(20)));
		const at = pacer(route.distance_m, route.profile, 120, 0);
		expect(at(0)).toBe(0);
		expect(at(route.distance_m)).toBe(120);
		// Up to km 5, down to km 10.
		expect(at(5000)).toBeGreaterThan(at(10_000) - at(5000));
		expect(at(10_000)).toBeCloseTo(60, 0);
		expect(effort(0)).toBe(1);
		expect(effort(0.1)).toBeGreaterThan(1.5);
		expect(effort(-0.1)).toBe(0.88);
	});
	it.each([true, false])('can plan a slower end (with a profile: %s)', (known) => {
		const profile = known ? buildRoute(readGpx(gpx(20))).profile : [];
		const at = pacer(20_000, profile, 120, 20);
		expect(at(10_000)).toBeGreaterThan(55);
		expect(at(10_000)).toBeLessThan(59);
		expect(at(20_000)).toBe(120);
	});
	it('go on the clock, past midnight, with stops and margins', () => {
		const { id } = race({ distance_km: 100, time_limit_min: 1500, target_min: 1230 });
		saveSheet(id, { start: '20:00', points: [
			{ name: 'Un', km: 25, cutoff: '02:30', stop_min: 10 }, { name: 'Deux', km: 50, cutoff: '06:00', stop_min: 20 }, { name: 'Trois', km: 75, cutoff: '23:00', stop_min: 0 }
		] }, 'Claude');
		const view = viewSheet(id)!;
		expect(view.points.map((p) => [p.name, p.arrive_min, p.arrive?.time, p.arrive?.day, p.margin_min])).toEqual([
			['Départ', 0, '20:00', 0, null], ['Un', 300, '01:00', 1, 90], ['Deux', 610, '06:10', 1, -10], ['Trois', 930, '11:30', 1, 690], ['Arrivée', 1230, '16:30', 1, 270]
		]);
		expect(sheetWarnings(view)).toContain('Deux: 10 min after the cut-off.');
	});
	it('are missing rather than made up without a target', () => {
		const { id } = race();
		saveSheet(id, { start: '09:00', points: [{ name: 'Un', km: 10 }] }, null);
		expect(viewSheet(id)!.points.every((p) => p.arrive === null && p.leg?.aim_g == null)).toBe(true);
	});
	it('refuse points out of order or past the finish', () => {
		const { id } = race();
		expect(() => saveSheet(id, { points: [{ name: 'B', km: 12 }, { name: 'A', km: 8 }] }, null)).toThrow(/from the start to the finish/);
		expect(() => saveSheet(id, { points: [{ name: 'Loin', km: 30 }] }, null)).toThrow(/20 km long/);
	});
});

describe('fuel for the race', () => {
	const test = (gh: number, gut: number, minutes = 90) => {
		const id = addSession({ date: '2030-01-05', type: 'Sortie longue', title: 'Longue', planned_min: minutes });
		run('update session set done = 1, actual_min = ? where id = ?', minutes, id);
		saveFuel(id, { items: [{ product: 'Gel', quantity: (gh * minutes) / 60 / 25 }], gut, symptoms: [] });
	};
	const prepare = (planned_gh?: number) => {
		const { id } = race({ target_min: 120 });
		saveSheet(id, { planned_gh, aid_stop_min: 0, points: [{ name: 'Départ', km: 0, take: [{ product: 'gel', quantity: 2 }] }, { name: 'Ravito', km: 10, take: [{ product: 'Gel', quantity: 1 }, { product: 'Soupe', quantity: 1 }] }] }, null);
		return viewSheet(id)!;
	};
	beforeEach(() => void saveProduct({ name: 'Gel', kind: 'gel', carbs_g: 25, stock: 100 }));

	it('says that nothing backs a rate when there is no good test', () => {
		test(40, 3);
		const view = prepare(60);
		expect(view.fuel).toMatchObject({ tested: null, verdict: 'none' });
		expect(sheetWarnings(view).join()).toMatch(/No nutrition test went well/);
		expect(prepare().fuel.verdict).toBeNull();
	});
	it('compares with the best rate that went down well, and how long it was held', () => {
		test(40, 8);
		test(70, 4);
		expect(prepare(40).fuel).toMatchObject({ verdict: 'tested', tested: { gh: 40, minutes: 90 } });
		expect(prepare(60).fuel.verdict).toBe('above');
	});
	it('stays at the tested rate when none is asked for', () => {
		test(40, 8);
		expect(prepare().fuel).toMatchObject({ planned_gh: 40, verdict: 'tested' });
	});
	it('counts carbs from saved products only, and leaves the rest unknown', () => {
		const view = prepare(50);
		expect(view.points[0].leg).toMatchObject({ aim_g: 50, carbs_g: 50, gh: 50 });
		expect(view.points[1].leg).toMatchObject({ aim_g: 50, carbs_g: null, gh: null });
		expect(view.fuel.total_g).toBeNull();
		expect(view.fuel.products).toMatchObject([{ product: 'Gel', quantity: 3, saved: true }, { product: 'Soupe', saved: false }]);
	});
});

it('only downloads from the public internet', () => {
	for (const address of ['127.0.0.1', '10.1.2.3', '172.20.0.5', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', '::', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1', '64:ff9b::7f00:1', '2002:7f00:1::']) expect(isPublic(address), address).toBe(false);
	for (const address of ['1.1.1.1', '46.62.249.164', '2606:4700::1111']) expect(isPublic(address), address).toBe(true);
	for (const url of ['http://example.com/a.gpx', 'https://127.0.0.1/a', 'https://2130706433/', 'https://[::1]/', 'https://example.com:8443/', 'https://u:p@example.com/', 'file:///etc/passwd', 'a.gpx']) expect(() => checkAddress(url), url).toThrow();
	expect(checkAddress('https://example.com/a.gpx').hostname).toBe('example.com');
});

describe('for the assistant', () => {
	async function rpc(method: string, params: object) {
		const response = await mcp.fetch(new Request('https://sentes.example/mcp', {
			method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
			body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
		}));
		const body = await response.text();
		return JSON.parse(/^data: (.+)$/m.exec(body)?.[1] ?? body).result;
	}
	const call = async (name: string, args: object) => {
		const { content, isError } = await rpc('tools/call', { name, arguments: args });
		return isError ? content[0].text as string : JSON.parse(content[0].text);
	};
	it('declares the file as ChatGPT expects it', async () => {
		const { tools } = await rpc('tools/list', {});
		const tool = tools.find((t: { name: string }) => t.name === 'save_race_route');
		expect(tool._meta).toMatchObject({ 'openai/fileParams': ['file'] });
		const { file } = tool.inputSchema.properties;
		expect(file.type).toBe('object');
		expect(Object.keys(file.properties).sort()).toEqual(['download_url', 'file_id', 'file_name', 'mime_type']);
		expect(file.required.sort()).toEqual(['download_url', 'file_id']);
	});
	it('goes from a race to its sheet', async () => {
		const { id: race_id } = race();
		importGpx(race(), bytes(gpx(20)));
		expect((await call('get_race_sheet', { race_id })).course).toMatch(/drop the GPX/);
		expect(await call('save_race_route', { race_id })).toMatch(/drop the GPX/);
		expect(await call('save_race_route', { race_id, url: 'https://192.168.1.1/a.gpx' })).toMatch(/public internet/);
		importGpx({ id: race_id, distance_km: 20 }, bytes(gpx(20)));
		const sheet = await call('save_race_sheet', { race_id, start: '09:10', aid_stop_min: 0, target_min: 150, points: [{ name: 'Ravito', km: 10 }] });
		expect(sheet).toMatchObject({ race: { target_min: 150 }, course: { km: 20 }, prepared: true });
		expect(sheet.points[1].arrive).toEqual({ time: '10:25', day: 0 });
		expect(sheet).not.toHaveProperty('route');
		expect((await call('save_race_sheet', { race_id, start: '10:00' })).points).toHaveLength(3);
		expect(await call('get_race_sheet', { race_id: 99 })).toBe('No race 99.');
	});
});

it('goes with the race: exported, imported, deleted', () => {
	const { id } = race({ target_min: 120 });
	importGpx({ id, distance_km: 20 }, bytes(gpx(20)));
	saveSheet(id, { start: '09:00', planned_gh: 40, points: [{ name: 'Ravito', km: 10, kind: 'aid', take: [{ product: 'Gel', quantity: 1 }] }], gear: ['Sifflet'] }, 'Claude');
	const file = JSON.parse(JSON.stringify(exportAll()));
	resetForTests();
	importAll(exportSchema.parse(file));
	expect(JSON.parse(JSON.stringify(exportAll()))).toEqual(file);
	expect(getRoute(1)!.climbs).toHaveLength(2);
	deleteRace(1);
	expect(getRoute(1)).toBeNull();
	expect(viewSheet(1)).toBeNull();
});
