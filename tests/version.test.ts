import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getSetting, open, resetForTests, setSetting } from '#lib/server/db.js';
import { skillVersions, listSkills } from '#lib/server/skills.js';
import { isNewer, lookForVersion, markVersionSeen, notesOf, releaseNotes, setChecking, shortVersion, versionNews, versionStatus, VERSION } from '#lib/server/version.js';

describe('updating the database', () => {
	let folder: string, path: string;
	beforeEach(() => {
		folder = mkdtempSync(join(tmpdir(), 'sentes-'));
		path = join(folder, 'sentes.db');
		vi.spyOn(console, 'log').mockImplementation(() => undefined);
	});
	afterEach(() => {
		rmSync(folder, { recursive: true });
		vi.restoreAllMocks();
	});
	const FIRST = ['create table a (x int)'];
	const copies = () => (readdirSync(folder).includes('backups') ? readdirSync(join(folder, 'backups')).sort() : []);
	const start = (migrations: string[], sql?: string) => {
		const db = open(path, migrations);
		if (sql) db.exec(sql);
		const tables = db.prepare("select name from sqlite_master where type = 'table' order by name").all().map((t) => t.name);
		db.close();
		return tables;
	};

	it('copies the data first, and only when something changes', () => {
		start(FIRST, 'insert into a values (7)');
		start(FIRST);
		expect(copies()).toEqual([]);
		expect(start([...FIRST, 'drop table a', 'create table b (x int)'])).toEqual(['b']);
		expect(copies()).toHaveLength(1);
		const copy = open(join(folder, 'backups', copies()[0]), FIRST);
		expect(copy.prepare('select x from a').get()).toEqual({ x: 7 });
		copy.close();
	});
	it('leaves everything as it was when it fails', () => {
		start(FIRST, 'insert into a values (7)');
		expect(() => open(path, [...FIRST, 'create table b (x int)', 'nonsense'])).toThrow();
		expect(copies()).toEqual([]);
		expect(start(FIRST)).toEqual(['a']);
	});
	it('refuses data from a newer version', () => {
		start([...FIRST, 'create table b (x int)']);
		expect(() => open(path, FIRST)).toThrow('newer version');
	});
	it('keeps the last five copies', () => {
		const migrations = [...FIRST];
		start(migrations);
		for (let i = 0; i < 7; i++) {
			migrations.push(`create table t${i} (x int)`);
			start(migrations);
		}
		expect(copies()).toHaveLength(5);
		expect(copies().at(-1)).toContain('schema7');
	});
});

describe('versions', () => {
	beforeEach(resetForTests);
	afterEach(() => vi.unstubAllGlobals());
	const available = (version: string) => setSetting('latest_version', JSON.stringify({ version, url: 'https://github.com/x', body: '- One\n\n<!-- fr -->\n- Un' }));

	it('compares numbers, not texts', () => {
		expect([isNewer('1.10.0', '1.9.3'), isNewer('2.0.0', '1.9.3'), isNewer('1.9.3', '1.9.3'), isNewer('1.9.2', '1.9.3'), isNewer('1.0.9', '1.1.0')]).toEqual([true, true, false, false, false]);
	});
	it('leaves out a last zero', () => {
		expect(['1.2.0', '1.2.1', '1.10.0', '2.0.0', '1.0.10'].map(shortVersion)).toEqual(['1.2', '1.2.1', '1.10', '2.0', '1.0.10']);
	});
	it('reads the notes of one version', () => {
		const changelog = '# News\n\n<!-- ## 9.0.0\n- Example -->\n\n## 1.1 (May)\n- Two\n- Three\n\n## 1.1.1\n- Fix\n\n## 1.0\n- One\n';
		expect(notesOf(changelog, '1.1.0')).toEqual(['Two', 'Three']);
		expect(notesOf(changelog, '1.1.1')).toEqual(['Fix']);
		expect(notesOf(changelog, '9.0.0')).toEqual([]);
	});
	it('reads a release in the language of the app, or in English', () => {
		const body = '- One\n\n<!-- fr -->\n<details><summary>français</summary>\n\n- Un\n\n</details>';
		expect([releaseNotes(body, 'en'), releaseNotes(body, 'fr'), releaseNotes(body, 'de')]).toEqual([['One'], ['Un'], ['One']]);
	});
	it('announces a newer version only', () => {
		markVersionSeen();
		expect(versionNews()).toBeNull();
		available(VERSION);
		expect(versionNews()).toBeNull();
		available('999.0.0');
		expect(versionNews()).toEqual({ kind: 'available', version: '999.0' });
		expect(versionStatus().update?.notes).toEqual(['Un']);
		setChecking(false);
		expect(versionNews()).toBeNull();
	});
	it('never asks GitHub from an experimental build', async () => {
		const fetched = vi.fn();
		vi.stubGlobal('fetch', fetched);
		await lookForVersion();
		expect(fetched).not.toHaveBeenCalled();
		expect(getSetting('version_checked_at')).toBeUndefined();
	});
});

it('stamps each skill with a version that assistants can compare', () => {
	for (const [name, version] of Object.entries(skillVersions())) {
		expect(listSkills().get(name)!.text).toMatch(new RegExp(`^# .+\\n\\nSentes skill version: ${version}\\.`, 'm'));
	}
});
