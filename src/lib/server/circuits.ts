/** Strength circuits: named lists of exercises that sessions point to. */
import * as z from 'zod';
import type { Block, Circuit } from '../types.js';
import { all, get, run, upsert } from './db.js';

export const circuitSchema = z.object({
	name: z.string().trim().min(1).max(80).describe('E.g. "Strength A". Reuse it exactly to update.'),
	rounds: z.number().int().min(1).max(10).describe('Usual number of rounds'),
	rest_s: z.number().int().min(0).max(300).describe('Rest between exercises, in seconds'),
	exercises: z.array(z.object({
		name: z.string().trim().min(1).max(80),
		reps: z.number().int().min(1).max(200).optional(),
		seconds: z.number().int().min(5).max(600).optional().describe('For a hold, instead of reps'),
		per_side: z.boolean().optional().describe('The count is for each side'),
		note: z.string().trim().max(200).optional()
	})).min(1).max(20),
	note: z.string().trim().max(500).optional()
});

type Row = Omit<Circuit, 'exercises'> & { exercises: string };
const parse = (row: Row): Circuit => ({ ...row, exercises: JSON.parse(row.exercises) });
export const listCircuits = () => all<Row>('select * from circuit order by name').map(parse);
export const deleteCircuit = (name: string) => run('delete from circuit where name = ? collate nocase', name).changes > 0;

export function getCircuit(name: string): Circuit | undefined {
	const row = get<Row>('select * from circuit where name = ? collate nocase', name);
	return row && parse(row);
}

export const saveCircuit = ({ exercises, note, ...c }: z.infer<typeof circuitSchema>) =>
	upsert('circuit', 'name', { ...c, note: note ?? null, exercises: JSON.stringify(exercises) });

/** The strength blocks of a session that point to a known circuit. `reps` is the number of rounds planned. */
export const circuitsOf = (blocks: Block[]) =>
	blocks.flatMap((block, index) => {
		const circuit = block.circuit && getCircuit(block.circuit);
		return circuit ? [{ index, rounds: block.reps ?? circuit.rounds, done: block.done_reps ?? null, circuit }] : [];
	});
