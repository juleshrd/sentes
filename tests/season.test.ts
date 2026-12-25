import { beforeEach, expect, it } from 'vitest';
import { addDays, today, weekStart } from '#lib/dates.js';
import { resetForTests, run } from '#lib/server/db.js';
import { fitness, openMeasure } from '#lib/server/fitness.js';
import { seasonPhases, seasonWeeks } from '#lib/server/season.js';

const monday = weekStart(today());
beforeEach(resetForTests);

it('adds up each week of the plan and groups its phases', () => {
	const session = (date: string, planned: number, done: number, actual: number | null) =>
		run('insert into session (date, type, title, planned_min, done, actual_min) values (?, ?, ?, ?, ?, ?)', date, 'EF', 'Footing', planned, done, actual);
	session(monday, 40, 1, 45);
	session(addDays(monday, 2), 60, 0, null);
	session(addDays(monday, 15), 90, 0, null);
	for (const [i, phase] of ['Base', 'Base', 'Spécifique'].entries()) run('insert into week (start, phase) values (?, ?)', addDays(monday, 7 * i), phase);
	const weeks = seasonWeeks();
	expect(weeks.map((w) => [w.start, w.planned, w.done])).toEqual([[monday, 100, 45], [addDays(monday, 7), 0, 0], [addDays(monday, 14), 90, 0]]);
	expect(seasonPhases(weeks)).toEqual([
		{ name: 'Base', from: monday, to: addDays(monday, 13), weeks: 2, peak: 100 },
		{ name: 'Spécifique', from: addDays(monday, 14), to: addDays(monday, 20), weeks: 1, peak: 90 }
	]);
});

it('opens a daily measure on the week and leaves days without the watch empty', () => {
	run('insert into day (date, hrv) values (?, ?)', monday, 50);
	const { history } = openMeasure('vfc', new URLSearchParams());
	expect(history!.mean).toBe(50);
	expect(history!.bars.map((b) => b.value)).toEqual([50, null, null, null, null, null, null]);
	expect(openMeasure('kilometres', new URLSearchParams()).history).toBeNull();
});

it('holds without any data', () => {
	expect(seasonWeeks()).toEqual([]);
	expect(fitness().recovery).toBeNull();
	expect(openMeasure('recuperation', new URLSearchParams()).history!.mean).toBeNull();
});
