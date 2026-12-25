/** The skills in /skills, served three ways: over MCP, through a tool, and as files to install by hand. Each language has the same ones, under the same names. */
import { memorySkillFiles, SkillCatalog } from '@modelcontextprotocol/server/ext/skills';
import { createHash } from 'node:crypto';
import { zipSync, strToU8 } from 'fflate';
import { locale, LOCALES, type Locale } from '../i18n/index.js';

const files = import.meta.glob<string>('/skills/*/*/SKILL.md', { query: '?raw', import: 'default', eager: true });

/**
 * An assistant that installs a skill keeps a copy that nobody updates. The version is taken from the
 * text, so it changes with it, and sits in the body because some assistants drop the frontmatter.
 */
const stamp = (text: string, version: string) =>
	text.replace(/^# .+$/m, (title) => `${title}\n\nSentes skill version: ${version}. If get_today gives another one for this skill, this copy is outdated: follow read_skill instead, and offer the runner to update it.`);

async function load(language: string) {
	const skills = new Map(
		Object.entries(files).filter(([path]) => path.split('/')[2] === language).map(([path, text]) => {
			const name = path.split('/')[3];
			const description = /^description: (.+)$/m.exec(text)?.[1] ?? '';
			const version = createHash('sha256').update(text).digest('hex').slice(0, 6);
			return [name, { name, description, version, text: stamp(text, version) }] as const;
		})
	);
	// They are read when the app is built: without them, assistants would lose their methods in silence.
	if (!skills.size) throw new Error(`No skill in ${language}: is skills/ missing from the build?`);
	const catalog = await SkillCatalog.load(
		memorySkillFiles(Object.fromEntries([...skills].map(([name, s]) => [`${name}/SKILL.md`, s.text]))),
		{ strict: true }
	);
	return { skills, catalog };
}

const loaded = Object.fromEntries(await Promise.all(Object.keys(LOCALES).map(async (l) => [l, await load(l)] as const))) as Record<Locale, Awaited<ReturnType<typeof load>>>;

/** In the language of the app. */
export const listSkills = () => loaded[locale()].skills;
export const skillVersions = () => Object.fromEntries([...listSkills().values()].map((s) => [s.name, s.version]));
export const skillCatalog = () => loaded[locale()].catalog;

export function skillZip(name: string): Uint8Array | undefined {
	const skill = listSkills().get(name);
	return skill && zipSync({ [`${name}/SKILL.md`]: strToU8(skill.text) });
}
