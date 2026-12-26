import type { Message } from '../i18n/index.js';
import type { Trodden } from '../types.js';

/** A path grows as it is walked: from how many outings it takes each name. */
export const GRADES: { from: number; label: Message; range: Message }[] = [
	{ from: 1, label: 'Trace', range: '1 fois' },
	{ from: 2, label: 'Sente', range: '2 à 4 fois' },
	{ from: 5, label: 'Chemin', range: '5 à 9 fois' },
	{ from: 10, label: 'Boulevard', range: '10 fois et +' }
];
export const gradeOf = (passes: number) => GRADES.findLastIndex((g) => passes >= g.from);

/** From cold to hot, and wider at each step so that colour is not the only sign. */
export const TREAD = {
	light: ['#7d8896', '#e39a6c', '#ed682f', '#a8290c'],
	dark: ['#8b939e', '#a65a35', '#ff8a55', '#ffd3a6'],
	width: [1.6, 3, 5, 8]
};

/** What was trodden after a share of all outings: the paths grow under the runner's eyes. */
export const grown = (paths: Trodden[], progress: number) => GRADES.map((_, grade) =>
	paths.filter((p) => { const passes = p.passes * progress; return passes > 0 && gradeOf(Math.max(1, Math.round(passes))) === grade; }).map((p) => p.line));
