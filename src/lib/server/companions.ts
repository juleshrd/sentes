/** Who the runner trained with, in their words: a first name, or "my sister". */
import { all } from './db.js';

/** "Lea", "léa" and "Léa" are one person. */
const fold = (name: string) => name.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
export const samePerson = (a: string, b: string) => fold(a) === fold(b);

export interface Companion {
	name: string;
	/** Sessions done together. */
	sessions: number;
	last: string;
}

/** Everyone seen so far, the most frequent first, each under the latest spelling. */
export function listCompanions(): Companion[] {
	const people = new Map<string, Companion>();
	for (const { date, companions } of all<{ date: string; companions: string }>(
		"select date, companions from session where done and companions <> '[]' order by date desc, id desc"
	)) {
		for (const name of JSON.parse(companions) as string[]) {
			const known = people.get(fold(name));
			if (known) known.sessions++;
			else people.set(fold(name), { name, sessions: 1, last: date });
		}
	}
	return [...people.values()].sort((a, b) => b.sessions - a.sessions);
}

/** Each person once. Someone already known keeps their spelling, unless the runner is correcting it. */
export function tidyCompanions(names: string[], correcting = false): string[] {
	const known = correcting ? [] : listCompanions();
	return [...new Map(names.map((name) => [fold(name), known.find((k) => samePerson(k.name, name))?.name ?? name])).values()];
}
