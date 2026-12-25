import { t } from '#lib/i18n/index.js';
import { error } from '@sveltejs/kit';
import { listSkills, skillZip } from '#lib/server/skills.js';

export const GET = ({ params }) => {
	const [, name, type] = /^([a-z-]+)\.(zip|md)$/.exec(params.file) ?? [];
	const skill = listSkills().get(name);
	if (!skill) error(404, t('Ce fichier n’existe pas.'));
	return new Response(type === 'zip' ? (skillZip(name) as BodyInit) : skill.text, {
		headers: {
			'Content-Type': type === 'zip' ? 'application/zip' : 'text/markdown; charset=utf-8',
			'Content-Disposition': `attachment; filename="${type === 'zip' ? `${name}.zip` : 'SKILL.md'}"`
		}
	});
};
