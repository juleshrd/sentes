import { capitalize } from '../dates.js';
import { t, tn } from '../i18n/index.js';
import { clock, duration, num, pace } from '../format.js';
import type { Activity } from '../types.js';

export interface Figure { key: 'sessions' | 'distance' | 'duration' | 'gain' | 'pace' | 'hr'; value: string; unit: string; label: string }
/** More would crowd a story. */
export const MOST_FIGURES = 3;
/** Metres climbed per kilometre from which the climbing says more than the pace. */
const HILLY = 8;

type Recorded = Pick<Activity, 'sport' | 'distance_m' | 'duration_s' | 'gain_m' | 'speed' | 'hr'>;
export const isHilly = (a: Recorded) => Boolean(a.gain_m && a.distance_m && a.gain_m / (a.distance_m / 1000) >= HILLY);

export function figuresOf(a: Recorded): Figure[] {
	return [
		...(a.distance_m ? [{ key: 'distance', value: num(a.distance_m / 1000, 2), unit: 'km', label: t('Distance') } as const] : []),
		{ key: 'duration', value: a.distance_m ? clock(a.duration_s) : duration(a.duration_s), unit: '', label: t('Durée') },
		...(a.gain_m ? [{ key: 'gain', value: num(a.gain_m), unit: 'm', label: t('Dénivelé +') } as const] : []),
		...(/run/.test(a.sport) && a.speed ? [{ key: 'pace', value: pace(a.speed), unit: '/km', label: t('Allure') } as const] : []),
		...(a.hr ? [{ key: 'hr', value: num(a.hr), unit: 'bpm', label: capitalize(t('FC moyenne')) } as const] : [])
	];
}

/** Heart rate is health data: only shown when the runner asks for it. */
export const defaultFigures = (a: Recorded): Figure['key'][] => ['distance', 'duration', isHilly(a) ? 'gain' : 'pace'];

/** What a week adds up to. */
export interface Total { sessions: number; seconds: number; distance_m: number; gain_m: number }
export const figuresOfWeek = (week: Total): Figure[] => [
	{ key: 'sessions', value: num(week.sessions), unit: '', label: tn(week.sessions, 'Séance', 'Séances') },
	...(week.distance_m ? [{ key: 'distance', value: num(week.distance_m / 1000, 1), unit: 'km', label: t('Distance') } as const] : []),
	{ key: 'duration', value: duration(week.seconds), unit: '', label: t('Durée') },
	...(week.gain_m ? [{ key: 'gain', value: num(week.gain_m), unit: 'm', label: t('Dénivelé +') } as const] : [])
];
