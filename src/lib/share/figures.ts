import { capitalize } from '../dates.js';
import { t, tn } from '../i18n/index.js';
import { clock, duration, num, pace } from '../format.js';
import { GRADES } from '../map/habits.js';
import type { Activity, ExploredMap } from '../types.js';

export interface Figure { key: 'sessions' | 'distance' | 'duration' | 'gain' | 'pace' | 'hr' | 'fresh' | 'found' | 'total' | 'passes' | 'boulevards'; value: string; unit: string; label: string }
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

/** What the map says: an outing's share of it, or all of it. */
export const figuresOfMap = ({ outing, total_m, places, habits }: ExploredMap): Figure[] => {
	const total = { key: 'total', value: num(total_m / 1000, total_m < 100_000 ? 1 : 0), unit: 'km', label: outing ? t('Sur ma carte') : t('Chemins découverts') } as const;
	if (habits) {
		const wide = habits.paths.filter((p) => p.passes >= GRADES[3].from).reduce((sum, p) => sum + p.length_m, 0), best = habits.favourites[0];
		return [
			...(best ? [{ key: 'passes', value: num(best.passes), unit: '', label: t('Fois au même endroit') } as const] : []),
			...(wide ? [{ key: 'boulevards', value: num(wide / 1000, 1), unit: 'km', label: t('Boulevards') } as const] : []),
			total
		];
	}
	const found = outing ? outing.places.length : places.length;
	return [
		...(outing ? [] : [total]),
		...(outing?.fresh_m ? [{ key: 'fresh', value: num(outing.fresh_m / 1000, 1), unit: 'km', label: t('Chemins nouveaux') } as const] : []),
		...(found ? [{ key: 'found', value: num(found), unit: '', label: tn(found, 'Lieu trouvé', 'Lieux trouvés') } as const] : []),
		...(outing ? [{ key: 'distance', value: num(outing.line.at(-1)![2] / 1000, 1), unit: 'km', label: t('Distance') } as const, total] : [])
	];
};
