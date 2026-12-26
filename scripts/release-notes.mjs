/**
 * Prints the text of a GitHub release from changelog/, every language in one page. The app reads it
 * back: see releaseNotes() in src/lib/server/version.ts. Fails if the tag, package.json and the
 * changelogs do not agree. Usage: node scripts/release-notes.mjs v1.2.0
 */
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const stop = (message) => {
	console.error(message);
	process.exit(1);
};

const version = (process.argv[2] ?? '').replace(/^v/, '');
if (!/^\d+\.\d+\.\d+$/.test(version)) stop('Give a version such as v1.2.0.');
if (JSON.parse(read('package.json')).version !== version) stop(`package.json is not at ${version}.`);

// Changelogs say 1.2 for 1.2.0, as the app does.
const name = version.replace(/^(\d+\.\d+)\.0$/, '$1');
const languages = readdirSync(new URL('changelog/', root)).map((f) => f.replace('.md', '')).sort((a, b) => Number(b === 'en') - Number(a === 'en') || a.localeCompare(b));
const parts = languages.map((language) => {
	const section = read(`changelog/${language}.md`).split(/^## /m).slice(1).find((s) => s.split(/\s/, 1)[0] === name);
	const lines = section?.match(/^- .+$/gm);
	if (!lines) stop(`changelog/${language}.md says nothing about ${name}.`);
	const label = new Intl.DisplayNames(language, { type: 'language' }).of(language);
	return language === 'en' ? lines.join('\n') : `<!-- ${language} -->\n<details><summary>${label}</summary>\n\n${lines.join('\n')}\n\n</details>`;
});
console.log(parts.join('\n\n'));
