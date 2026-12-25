import type { Message } from './i18n/index.js';

/** The measures with a screen of their own under /forme. The keys are the words of the address. */
export const MEASURES = {
	recuperation: { name: 'Score de récupération', tone: 'rec' },
	vfc: { name: 'VFC nocturne', tone: 'sleep' },
	'fc-repos': { name: 'FC au repos', tone: 'rec' },
	vo2max: { name: 'VO2max', tone: 'effort' },
	kilometres: { name: 'Kilomètres par semaine', tone: 'effort' },
	'endurance-facile': { name: 'Endurance facile', tone: 'rec' },
	renfo: { name: 'Renfo par semaine', tone: 'effort' }
} as const satisfies Record<string, { name: Message; tone: 'rec' | 'sleep' | 'effort' }>;
export type Measure = keyof typeof MEASURES;
export const isMeasure = (value: unknown): value is Measure => typeof value === 'string' && Object.hasOwn(MEASURES, value);
