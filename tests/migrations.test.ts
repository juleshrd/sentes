import { expect, it } from 'vitest';
import { MIGRATIONS, open } from '#lib/server/db.js';

it('leaves existing rows empty when the structured-feedback migrations run', () => {
	const previous = MIGRATIONS.slice(0, -3);
	const db = open(':memory:', previous);
	db.prepare("insert into session (date, type, title) values ('2030-01-01', 'EF', 'Run')").run();
	db.prepare("insert into fact (kind, text, created_at) values ('availability', 'Never on Tuesdays', '2030-01-01')").run();
	db.prepare("insert into issue (kind, label, start) values ('pain', 'Knee', '2030-01-01')").run();
	db.exec(`${MIGRATIONS.slice(-3).join(';')}; pragma user_version = ${MIGRATIONS.length}`);
	expect(db.prepare('select effort, tags from session').get()).toEqual({ effort: null, tags: '[]' });
	expect(db.prepare('select avoid_days from fact').get()).toEqual({ avoid_days: '[]' });
	expect(db.prepare('select body_part, side from issue').get()).toEqual({ body_part: null, side: null });
	db.close();
});
