import { beforeEach, expect, it } from 'vitest';
import { resetForTests } from '#lib/server/db.js';
import { closeIssue, compatibleArea, listIssues, logIssue, openIssue } from '#lib/server/issues.js';

beforeEach(resetForTests);

it('matches body parts and compatible sides, never labels', () => {
	expect(compatibleArea({ body_part: 'knee', side: null }, { body_part: 'knee', side: 'left' })).toBe(true);
	expect(compatibleArea({ body_part: 'knee', side: 'both' }, { body_part: 'knee', side: 'right' })).toBe(true);
	expect(compatibleArea({ body_part: 'knee', side: 'left' }, { body_part: 'knee', side: 'right' })).toBe(false);
	expect(compatibleArea({ body_part: null, side: null }, { body_part: null, side: null })).toBe(false);
	const left = openIssue('pain', 'Same label', '2030-01-01', '2030-01-05', 'knee', 'left');
	const right = openIssue('pain', 'Same label', '2030-01-10', null, 'knee', 'right');
	const unlocated = openIssue('pain', 'Same label', '2030-02-01', null);
	expect(listIssues().find((issue) => issue.id === right)!.earlier).toEqual([]);
	expect(listIssues().find((issue) => issue.id === unlocated)!.earlier).toEqual([]);
	const both = openIssue('pain', 'Different label', '2030-03-01', null, 'knee', 'both');
	expect(listIssues().find((issue) => issue.id === both)!.earlier.map((issue) => issue.id)).toEqual([left, right]);
});

it('links an open follow-up to a closed earlier one, with its dates', () => {
	const earlier = openIssue('pain', 'Achilles', '2030-01-01', '2030-01-05', 'achilles', 'right');
	logIssue(earlier, '2030-01-02', 3, 'Stiff');
	const current = openIssue('pain', 'Achilles again', '2030-02-01', null, 'achilles', 'right');
	expect(listIssues(true)).toMatchObject([{
		id: current,
		earlier: [{ id: earlier, start: '2030-01-01', end: '2030-01-05' }]
	}]);
	closeIssue(current, '2030-02-03');
	expect(listIssues(true)).toEqual([]);
});
