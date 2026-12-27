/**
 * What each main screen makes the browser download on first open: the entry, the layouts
 * and the page, with everything they import, CSS included. Run `npm run build` first.
 * Fails when the Day screen grows past its budget, so a heavy import cannot slip in
 * unnoticed. MapLibre is left out on purpose: it loads only when a map comes on screen.
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const ROOT = new URL('..', import.meta.url).pathname;
const CLIENT = join(ROOT, '.svelte-kit/output/client');
const MANIFEST = join(CLIENT, '.vite/manifest.json');
if (!existsSync(MANIFEST)) {
	console.error('No build found: run `npm run build` first.');
	process.exit(2);
}
const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'));

/** The screens that compose each tab: the layouts above it, then the page itself. */
const SCREENS = {
	'/': ['src/routes/+layout.svelte', 'src/routes/(app)/+layout.svelte', 'src/routes/(app)/+page.svelte'],
	'/plan': ['src/routes/+layout.svelte', 'src/routes/(app)/+layout.svelte', 'src/routes/(app)/plan/+page.svelte'],
	'/forme': ['src/routes/+layout.svelte', 'src/routes/(app)/+layout.svelte', 'src/routes/(app)/forme/+page.svelte'],
	'/course': ['src/routes/+layout.svelte', 'src/routes/(app)/+layout.svelte', 'src/routes/(app)/course/+page.svelte']
};
const ENTRY = [
	'node_modules/@sveltejs/kit/src/runtime/client/entry.js',
	'node_modules/@sveltejs/kit/src/runtime/client/client-entry.js'
];
/** The Day screen, gzip, everything included. Raised only deliberately. */
const BUDGET_KB = 65;

const NODES = join(ROOT, '.svelte-kit/generated/build/client-optimized/nodes');
const nodeOf = (source) => {
	for (const file of readdirSync(NODES)) {
		if (readFileSync(join(NODES, file), 'utf8').includes(source)) {
			return `.svelte-kit/generated/build/client-optimized/nodes/${file}`;
		}
	}
	throw new Error(`No built node found for ${source}`);
};

const byFile = new Map();
for (const [key, node] of Object.entries(manifest)) {
	if (node.file) byFile.set(node.file.split('/').pop(), key);
}
const resolve = (imported) => manifest[imported] ? imported : byFile.get(imported.replace(/^_/, '').split('/').pop());

const kb = (bytes) => (bytes / 1024).toFixed(1);
function weigh(roots) {
	const files = new Set();
	const seen = new Set();
	const walk = (key) => {
		const resolved = resolve(key);
		if (!resolved || seen.has(resolved)) return;
		seen.add(resolved);
		const node = manifest[resolved];
		if (node.file) files.add(node.file);
		for (const css of node.css ?? []) files.add(css);
		for (const imported of node.imports ?? []) walk(imported);
	};
	roots.forEach(walk);
	let raw = 0;
	let gz = 0;
	for (const file of files) {
		const path = join(CLIENT, file);
		if (!existsSync(path)) continue;
		const content = readFileSync(path);
		raw += content.length;
		gz += gzipSync(content, { level: 9 }).length;
	}
	return { files: files.size, raw, gz };
}

let failed = false;
for (const [screen, sources] of Object.entries(SCREENS)) {
	const { files, raw, gz } = weigh([...ENTRY, ...sources.map(nodeOf)]);
	const over = screen === '/' && gz / 1024 > BUDGET_KB;
	if (over) failed = true;
	console.log(`${screen.padEnd(8)} ${kb(raw).padStart(6)} kB raw  ${kb(gz).padStart(5)} kB gzip  ${String(files).padStart(2)} files${over ? `  OVER BUDGET (${BUDGET_KB} kB)` : ''}`);
}

/** The language catalogues: the root layout waits for the one in use before hydrating, so a
 * first open in a language other than French downloads it in series, on top of its screen.
 * Reported for visibility, not budgeted: French, the default, never downloads them. */
for (const [key, node] of Object.entries(manifest)) {
	const match = /^src\/lib\/i18n\/(\w+)\.ts$/.exec(node.src ?? '');
	if (!match || match[1] === 'index') continue;
	const { files, raw, gz } = weigh([key]);
	console.log(`${`lang ${match[1]}`.padEnd(8)} ${kb(raw).padStart(6)} kB raw  ${kb(gz).padStart(5)} kB gzip  ${String(files).padStart(2)} files  waited for before hydration`);
}
process.exit(failed ? 1 : 0);
