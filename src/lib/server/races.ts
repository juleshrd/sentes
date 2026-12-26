import * as z from 'zod';
import type { Race } from '../types.js';
import { all, get, run, transaction } from './db.js';
import { dateSchema } from './plan.js';

const minutes = z.number().int().min(1).max(20_000).optional();
const time = z.number().min(1).max(20_000).optional();
export const raceSchema = z.object({
	name: z.string().trim().min(1).max(120),
	date: dateSchema,
	place: z.string().trim().max(200).optional(),
	distance_km: z.number().positive().max(1000).optional(),
	gain_m: z.number().int().min(0).max(100_000).optional(),
	time_limit_min: minutes.describe('Cut-off, in minutes'),
	target_min: time.describe('Target time, in minutes. Decimals hold the seconds: 42.5 is 42 min 30 s'),
	goal: z.string().trim().max(300).optional().describe('What the runner wants from this race'),
	main: z.boolean().optional().describe('True for the main goal of the season'),
	status: z.string().trim().max(60).optional().describe('E.g. entered, to be confirmed'),
	result: z.string().trim().max(120).optional().describe('Once run: time, place'),
	result_min: time.describe('Once run: official time in minutes, stops included. Decimals hold the seconds. Past races with a distance and this time feed the estimates of the next ones, even those the watch never saw: save them when the runner tells about them.'),
	note: z.string().trim().max(2000).optional(),
	url: z.url({ protocol: /^https?$/ }).max(500).optional()
});
export type RaceInput = z.infer<typeof raceSchema>;

export const listRaces = () => all<Race>('select * from race order by date');
export const getRace = (id: number) => get<Race>('select * from race where id = ?', id);
export const deleteRace = (id: number) => run('delete from race where id = ?', id);

/** Null takes the target away: the estimate then sets the passing times. */
export const setTarget = (id: number, target_min: number | null) => run('update race set target_min = ? where id = ?', target_min, id);

export function saveRace(input: Partial<RaceInput>, id?: number): Race {
	const { main, ...rest } = input;
	const row: Record<string, string | number> = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
	return transaction(() => {
		if (main !== undefined) row.main = main ? 1 : 0;
		if (main) run('update race set main = 0');
		const columns = Object.keys(row);
		const values = Object.values(row);
		if (id === undefined) {
			id = Number(run(`insert into race (${columns.join(', ')}) values (${columns.map(() => '?').join(', ')})`, ...values).lastInsertRowid);
		} else if (columns.length) {
			run(`update race set ${columns.map((c) => `${c} = ?`).join(', ')} where id = ?`, ...values, id);
		}
		return getRace(id)!;
	});
}
