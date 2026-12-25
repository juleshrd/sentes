/**
 * The language of the app. The French text in the code is the key: `t('Plus tard')`.
 * Other languages live in one catalogue each, `en.ts` for English, and only the one in use is downloaded.
 * An instance has one runner, so one language: the server and the browser each hold it here.
 */
import type en from './en.js';

export const LOCALES = { fr: 'Français', en: 'English' } as const;
export type Locale = keyof typeof LOCALES;
/** A text that exists in every language: `npm run check` refuses any other. */
export type Message = keyof typeof en;
type Catalogue = Record<Message, string>;

const CATALOGUES: Record<Exclude<Locale, 'fr'>, () => Promise<{ default: Catalogue }>> = { en: () => import('./en.js') };
/** For dates and numbers. */
const REGIONS: Record<Locale, string> = { fr: 'fr-FR', en: 'en-GB' };

let current: Locale = 'fr';
let catalogue: Catalogue | null = null;

export const isLocale = (value: unknown): value is Locale => typeof value === 'string' && Object.hasOwn(LOCALES, value);
export const locale = () => current;
export const region = () => REGIONS[current];

export async function setLocale(next: Locale) {
	if (next === current) return;
	const loaded = next === 'fr' ? null : (await CATALOGUES[next]()).default;
	[current, catalogue] = [next, loaded];
}

/** French keeps its double punctuation on the same line as the word before it. */
const spaced = (text: string) => text.replace(/ (?=[:;?!%»])/g, '\u00a0').replaceAll('« ', '«\u00a0');

/**
 * The text in the language of the app, with its `{names}` filled in.
 * Call it while rendering, never at the top of a module: the language is not known yet there.
 */
export function t(message: Message, values?: Record<string, string | number>): string {
	const text = catalogue?.[message] ?? spaced(message);
	return values ? text.replace(/\{(\w+)\}/g, (hole, name: string) => String(values[name] ?? hole)) : text;
}

/** One form or the other, by the rules of the language: 0 is singular in French, plural in English. `{n}` is the count. */
export function tn(count: number, one: Message, other: Message, values?: Record<string, string | number>): string {
	return t(new Intl.PluralRules(current).select(count) === 'one' ? one : other, { n: count, ...values });
}

/** The best match for a browser's `Accept-Language`. English for everyone who does not read French. */
export const preferredLocale = (header: string | null): Locale => {
	for (const part of (header ?? '').toLowerCase().split(',')) {
		const code = part.trim().slice(0, 2);
		if (isLocale(code)) return code;
	}
	return header ? 'en' : 'fr';
};
