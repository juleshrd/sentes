import { locale, region, t } from './i18n/index.js';

const NBSP = '\u00a0';

/** Number formats are expensive to build: one per region and precision, kept. */
const formats = new Map<string, Intl.NumberFormat>();
const format = (digits: number) => {
	const key = `${region()}${digits}`;
	let formed = formats.get(key);
	if (!formed) formats.set(key, (formed = new Intl.NumberFormat(region(), { minimumFractionDigits: digits, maximumFractionDigits: digits })));
	return formed;
};

export const num = (value: number, digits = 0) =>
	// The narrow space French uses between thousands all but disappears on a phone.
	format(digits).format(value).replace(/\u202f/g, NBSP);

/** A figure as it was entered: `8.5` → `8,5` in French. */
export const exact = (value: number) => (locale() === 'fr' ? String(value).replace('.', ',') : String(value));

/** `Léa, Tom et Zoé` */
const lists = new Map<string, Intl.ListFormat>();
export const list = (names: string[]) => {
	let formed = lists.get(region());
	if (!formed) lists.set(region(), (formed = new Intl.ListFormat(region())));
	return formed.format(names);
};

export const percent = (value: number | string) => (locale() === 'fr' ? `${value}${NBSP}%` : `${value}%`);

/** 6720 → `1 h 52`, or `1h52` in English. 1500 → `25 min`. */
export function duration(seconds: number): string {
	const minutes = Math.round(seconds / 60);
	const h = Math.floor(minutes / 60);
	const gap = locale() === 'fr' ? NBSP : '';
	return h ? `${h}${gap}h${gap}${String(minutes % 60).padStart(2, '0')}` : `${minutes}${NBSP}min`;
}

/** 2842 → `47:22`, 5276 → `1:27:56`. */
export function clock(seconds: number): string {
	const s = Math.round(seconds);
	const pad = (n: number) => String(n).padStart(2, '0');
	const h = Math.floor(s / 3600);
	const m = Math.floor((s % 3600) / 60);
	return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}

/** Metres per second to `6:44` per kilometre. */
export const pace = (metresPerSecond: number) =>
	metresPerSecond > 0.3 ? clock(1000 / metresPerSecond) : '–';

/** `4:30` → 270 */
export const paceSeconds = (pace: string) => Number(pace.split(':')[0]) * 60 + Number(pace.split(':')[1]);

/** The time of a race, from minutes: `42:30` under an hour, `3 h 45` beyond. */
export const raceTime = (minutes: number) => (minutes < 60 ? clock(minutes * 60) : duration(minutes * 60));

/** `400 m`, `1000 m`, `6 km` */
export const metres = (value: number) => (value >= 2000 ? `${num(value / 1000, value % 1000 ? 1 : 0)}${NBSP}km` : `${value}${NBSP}m`);

/** 0.08 → `8 % de plus que la période précédente`. */
export function change(share: number): string {
	const points = Math.round(Math.abs(share) * 100);
	if (points < 2) return t('Stable par rapport à la période précédente');
	return share > 0 ? t('{share} de plus que la période précédente', { share: percent(points) }) : t('{share} de moins que la période précédente', { share: percent(points) });
}
