import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fullDate } from '#lib/dates.js';
import { duration, num, percent } from '#lib/format.js';
import { LOCALES, locale, preferredLocale, setLocale, t, tn, type Locale } from '#lib/i18n/index.js';
import en from '#lib/i18n/en.js';
import { resetForTests, setSetting } from '#lib/server/db.js';
import { seedDemo } from '#lib/server/demo.js';
import { startLocale } from '#lib/server/locale.js';
import { viewSessions } from '#lib/server/overview.js';
import { listSkills } from '#lib/server/skills.js';

const FILES = readdirSync('src', { recursive: true, encoding: 'utf8' })
	.filter((f) => /\.(ts|svelte)$/.test(f) && !f.includes('i18n'))
	.map((f) => [f, readFileSync(`src/${f}`, 'utf8')] as const);
const entries = Object.entries(en);
const variables = (text: string) => [...new Set(text.match(/\{\w+\}/g))].sort();

beforeEach(resetForTests);
afterEach(() => setLocale('fr'));

describe('the English catalogue', () => {
	it('keeps the variables of each text', () => {
		for (const [fr, text] of entries) expect(variables(text), fr).toEqual(variables(fr));
	});
	it('has no empty text and no French left', () => {
		for (const [fr, text] of entries) {
			expect(text.trim(), fr).not.toBe('');
			expect(text, fr).not.toMatch(/[àâçèêîïôùûœ«»]| [:;?!]/);
		}
	});
	it('holds only texts the app uses', () => {
		const code = FILES.map(([, text]) => text).join('\n');
		expect(entries.map(([fr]) => fr).filter((fr) => !code.includes(fr.replaceAll('\n', '\\n')))).toEqual([]);
	});
});

describe('the screens', () => {
	it('leave no French text outside t()', () => {
		const accented = /[A-Za-z]*[àâçéèêëîïôùûœÀÉÈÊ][^<{]*/;
		const left = FILES.filter(([f]) => f.endsWith('.svelte')).flatMap(([f, text]) => {
			const markup = text.replace(/<(script|style)[\s\S]*?<\/\1>/g, '').replace(/<!--[\s\S]*?-->/g, '');
			// Texts inside {…} go through t(), whose keys the compiler checks.
			let bare = markup;
			for (let before = ''; before !== bare; ) [before, bare] = [bare, bare.replace(/\{[^{}]*\}/g, '')];
			return accented.test(bare) ? [`${f}: ${accented.exec(bare)![0].trim()}`] : [];
		});
		expect(left).toEqual([]);
	});
});

describe('the language', () => {
	it('is French until someone chooses', async () => {
		await startLocale();
		expect(locale()).toBe('fr');
		setSetting('locale', 'en');
		await startLocale();
		expect(locale()).toBe('en');
	});
	it('is guessed from the browser, English when unknown', () => {
		expect(preferredLocale('fr-CA,fr;q=0.9,en;q=0.8')).toBe('fr');
		expect(preferredLocale('en-US,en;q=0.9,fr;q=0.8')).toBe('en');
		expect(preferredLocale('de')).toBe('en');
	});
	it('changes texts, plurals, numbers and dates', async () => {
		expect([t('Réglages'), num(1234.5, 1), percent(8)]).toEqual(['Réglages', '1\u00a0234,5', '8\u00a0%']);
		await setLocale('en');
		expect([t('Réglages'), num(1234.5, 1), percent(8)]).toEqual(['Settings', '1,234.5', '8%']);
		expect(tn(1, '{n} tour', '{n} tours')).toBe('1 round');
		expect(tn(3, '{n} tour', '{n} tours')).toBe('3 rounds');
		expect(duration(6300)).toBe('1h45');
		expect(fullDate('2027-04-18')).toContain('April');
	});
});

describe('the assistant', () => {
	it('gets the same skills in every language', async () => {
		const names: string[][] = [];
		for (const l of Object.keys(LOCALES) as Locale[]) {
			await setLocale(l);
			for (const s of listSkills().values()) expect(s.text).toContain(`name: ${s.name}\n`);
			names.push([...listSkills().keys()].sort());
		}
		expect(names[0]).toHaveLength(6);
		expect(names[1]).toEqual(names[0]);
	});
});

it('fills the demo in the language of the app', async () => {
	await setLocale('en');
	await seedDemo();
	const { sessions } = viewSessions('0000-01-01', '9999-12-31');
	expect(sessions.length).toBeGreaterThan(50);
	for (const s of sessions) expect(JSON.stringify([s.title, s.blocks, s.feeling, s.detail]), s.title).not.toMatch(/[àâçéèêîôùû]|Endurance|Sortie/);
});
