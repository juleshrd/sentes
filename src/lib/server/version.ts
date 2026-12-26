/** Which version runs here, whether a newer one is out, and what changed. */
import { version } from '../../../package.json';
import { locale } from '../i18n/index.js';
import { deleteSetting, getSetting, setSetting } from './db.js';

export const VERSION = version;
/** `stable`: a published version. `experimental`: built from the branch of that name, at every push. */
const CHANNEL = process.env.CHANNEL === 'stable' ? 'stable' : 'experimental';
const COMMIT = /^[0-9a-f]{7,40}$/.exec(process.env.SOURCE_COMMIT ?? '')?.[0].slice(0, 7) ?? null;

const RELEASES = 'https://api.github.com/repos/juleshrd/sentes/releases/latest';
const DAY_MS = 24 * 3_600_000;
const LOOK_MS = 3_600_000;

const changelogs = import.meta.glob<string>('/changelog/*.md', { query: '?raw', import: 'default', eager: true });

/** The name runners see: 1.2 rather than 1.2.0. Tags and package.json keep the three numbers. */
export const shortVersion = (version: string) => version.replace(/^(\d+\.\d+)\.0$/, '$1');

/** The notes of one version, one line each. */
export function notesOf(changelog: string, version: string): string[] {
	const section = changelog.split(/^## /m).slice(1).find((s) => s.split(/\s/, 1)[0] === shortVersion(version));
	return section ? bullets(section) : [];
}
const bullets = (text: string) => [...text.matchAll(/^- (.+)$/gm)].map((m) => m[1].trim());

/** A release holds its notes in each language, English first, then `<!-- fr -->` and so on. */
export function releaseNotes(body: string, language: string): string[] {
	const [english, ...others] = body.split(/^<!-- (?=[a-z]{2} -->)/m);
	const own = others.find((part) => part.startsWith(`${language} -->`));
	return bullets(own ?? english);
}

export function isNewer(candidate: string, current: string): boolean {
	const [a, b] = [candidate, current].map((v) => v.split('.').map(Number));
	const i = [0, 1, 2].find((n) => a[n] !== b[n]);
	return i !== undefined && a[i] > b[i];
}

interface Latest { version: string; url: string; body: string }
const latest = (): Latest | null => JSON.parse(getSetting('latest_version') ?? 'null');
const checking = () => getSetting('version_check') !== 'off';

export function setChecking(on: boolean) {
	if (on) deleteSetting('version_check');
	else {
		setSetting('version_check', 'off');
		deleteSetting('latest_version');
	}
	deleteSetting('version_checked_at');
}

/** Asks GitHub for the latest version, at most once a day. Nothing about the runner is sent. */
export async function lookForVersion(now = Date.now()) {
	if (CHANNEL !== 'stable' || !checking() || now - Number(getSetting('version_checked_at') ?? 0) < DAY_MS) return;
	setSetting('version_checked_at', String(now));
	const response = await fetch(RELEASES, {
		headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Sentes' },
		signal: AbortSignal.timeout(10_000)
	});
	if (!response.ok) return;
	const release = (await response.json()) as { tag_name?: unknown; html_url?: unknown; body?: unknown };
	const found = /^v(\d+\.\d+\.\d+)$/.exec(String(release.tag_name))?.[1];
	if (!found || !String(release.html_url).startsWith('https://github.com/')) return;
	setSetting('latest_version', JSON.stringify({ version: found, url: String(release.html_url), body: String(release.body ?? '') } satisfies Latest));
}

let timer: NodeJS.Timeout | undefined;
export function startVersionCheck() {
	// A new instance has nothing to catch up on.
	if (!getSetting('seen_version')) markVersionSeen();
	const look = () => void lookForVersion().catch((error) => console.error('[version]', error instanceof Error ? error.message : error));
	timer ??= setInterval(look, LOOK_MS).unref();
	look();
}

export const markVersionSeen = () => setSetting('seen_version', VERSION);

const update = () => {
	const found = latest();
	return found && isNewer(found.version, VERSION) ? found : null;
};
const notes = () => notesOf(changelogs[`/changelog/${locale()}.md`] ?? '', VERSION);
const unseen = () => getSetting('seen_version') !== VERSION && notes().length > 0;

/** For the settings. */
export function versionStatus() {
	const found = update();
	return {
		version: shortVersion(VERSION), channel: CHANNEL, commit: COMMIT, notes: notes(), unseen: unseen(), checking: checking(),
		update: found && { version: shortVersion(found.version), url: found.url, notes: releaseNotes(found.body, locale()) }
	};
}
export type VersionStatus = ReturnType<typeof versionStatus>;

/** For the Today screen: one thing to say, or nothing. */
export function versionNews(): { kind: 'available' | 'installed'; version: string } | null {
	const found = update();
	if (found) return { kind: 'available', version: shortVersion(found.version) };
	return unseen() ? { kind: 'installed', version: shortVersion(VERSION) } : null;
}
