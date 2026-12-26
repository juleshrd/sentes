import type { Message } from '../i18n/index.js';
import type { Habits, Trodden } from '../types.js';

/** A path grows as it is walked. */
export const GRADES: Message[] = ['Trace', 'Sente', 'Chemin', 'Boulevard'];
/** From how many outings a path takes each name. */
export type Steps = Habits['steps'];
export const gradeOf = (passes: number, steps: Steps) => steps.findLastIndex((from) => passes >= from);

/** Round enough to read at a glance. */
const round = (n: number) => { const unit = n < 10 ? 1 : n < 50 ? 5 : 10; return Math.floor(n / unit) * unit; };

/**
 * Names that fit the runner: twenty times on one path is a lot after a month, little after ten years.
 * Of all the ground they came back to, the busiest eighth is a boulevard, and about the busiest two fifths a trail.
 */
export function stepsFor(passes: number[]): Steps {
	const back = passes.filter((n) => n > 1).sort((a, b) => a - b);
	const above = (share: number) => round(back[Math.floor(back.length * share)] ?? 0);
	const boulevard = Math.max(5, above(0.88));
	const trail = Math.max(3, Math.min(above(0.6), round(boulevard / 2)));
	return [1, Math.max(2, round(trail / 4)), trail, boulevard];
}

/** From cold to hot, and wider at each step so that colour is not the only sign. */
export const TREAD = {
	light: ['#7d8896', '#e39a6c', '#ed682f', '#a8290c'],
	dark: ['#8b939e', '#a65a35', '#ff8a55', '#ffd3a6'],
	width: [1.6, 3, 5, 8]
};

/** Metres in a pixel up to which paths keep their full width. */
const FULL_M = 5;
/** Thinner from afar, or the streets of a town would melt into one stain. */
export const treadWidth = (grade: number, metres: number) => Math.max(1.3, TREAD.width[grade] * Math.min(1, Math.max(0.35, (FULL_M / metres) ** 0.6)));

/** What was trodden after a share of all outings: the paths grow under the runner's eyes. */
export const grown = ({ paths, steps }: Pick<Habits, 'paths' | 'steps'>, progress: number) => GRADES.map((_, grade) =>
	paths.filter((p) => { const passes = p.passes * progress; return passes > 0 && gradeOf(Math.max(1, Math.round(passes)), steps) === grade; }).map((p) => p.line));

/** Degrees around the favourite path: about 10 km. */
const NEARBY = 0.09;
/** The runner's usual ground, to show first: paths they came back to, near the one they take most. */
export function usual({ paths, favourites, steps }: Habits): Trodden['line'][] {
	const centre = favourites[0]?.lines[0]?.[0];
	if (!centre) return [];
	const across = Math.cos((centre[1] * Math.PI) / 180);
	return paths.filter(({ passes, line: [[lon, lat]] }) => passes >= steps[1] && Math.hypot((lon - centre[0]) * across, lat - centre[1]) < NEARBY).map((p) => p.line);
}
