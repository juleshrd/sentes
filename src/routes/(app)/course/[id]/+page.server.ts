import { error, fail } from '@sveltejs/kit';
import { daysBetween, today } from '#lib/dates.js';
import { t } from '#lib/i18n/index.js';
import { CourseError } from '#lib/server/gpx.js';
import { importGpx } from '#lib/server/race-route.js';
import { viewSheet } from '#lib/server/race-sheet.js';
import { getRace } from '#lib/server/races.js';

const idOf = (text: string) => (/^\d{1,9}$/.test(text) ? Number(text) : 0);

export const load = ({ params }) => {
	const view = viewSheet(idOf(params.id));
	if (!view) error(404, t('Cette course n’existe plus.'));
	return { ...view, in_days: daysBetween(today(), view.race.date) };
};

export const actions = {
	default: async ({ params, request }) => {
		const race = getRace(idOf(params.id));
		if (!race) error(404, t('Cette course n’existe plus.'));
		const file = (await request.formData()).get('file');
		if (!(file instanceof File) || !file.size) return fail(400, { message: t('Choisis un fichier GPX.') });
		try {
			const { others } = importGpx(race, await file.bytes());
			return { others: others.length };
		} catch (problem) {
			if (!(problem instanceof CourseError)) throw problem;
			return fail(400, { message: t('Ce fichier n’est pas un tracé GPX lisible. Télécharge-le à nouveau sur le site de la course.') });
		}
	}
};
