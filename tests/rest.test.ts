import { expect, it } from 'vitest';
import { brokenRests, withoutBrokenRests } from '#lib/rest.js';

const rest = { date: '2026-12-25', type: 'Repos', done: 0 } as const;
const run = { date: '2026-12-25', type: 'EF', done: 1 } as const;

it('gives way to the session done on a rest day', () => {
	expect(withoutBrokenRests([rest, run], [])).toEqual([run]);
	expect([...brokenRests([rest], [{ date: rest.date, sport: 'running' }])]).toEqual([rest.date]);
});
it('keeps the rest while nothing is done, after a walk, or on another day', () => {
	expect(withoutBrokenRests([rest, { ...run, done: 0 }], [])).toHaveLength(2);
	expect(withoutBrokenRests([rest], [{ date: rest.date, sport: 'walking' }])).toEqual([rest]);
	expect(withoutBrokenRests([rest, { ...run, date: '2026-12-24' }], [])).toHaveLength(2);
});
