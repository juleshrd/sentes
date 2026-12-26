import { error, fail } from '@sveltejs/kit';
import { daysBetween, today } from '#lib/dates.js';
import { t } from '#lib/i18n/index.js';
import { CourseError } from '#lib/server/gpx.js';
import { importGpx } from '#lib/server/race-route.js';
import { estimateCurve, listOutings } from '#lib/server/race-estimate.js';
import { courseOf, viewSheet } from '#lib/server/race-sheet.js';
import { getRace, setTarget } from '#lib/server/races.js';

const idOf = (text: string) => (/^\d{1,9}$/.test(text) ? Number(text) : 0);

export const load = ({ params }) => {
	const view = viewSheet(idOf(params.id));
	if (!view) error(404, t('Cette course n’existe plus.'));
	const date = today();
	const course = view.estimate && courseOf(view.race, view.route);
	const line = course ? estimateCurve(date, course, listOutings(date), 'semestre').map(({ exact: _, ...point }) => point) : [];
	return { ...view, in_days: daysBetween(date, view.race.date), curve: { to: date, line } };
};

/** `7 h 30`, `7:30`, `7h` or `7`: hours first. Null when it is no time. */
function readTime(text: string): number | null {
	const found = /^(\d{1,3})\s*(?:[h:]\s*(\d{1,2})?)?\s*(?:min)?$/i.exec(text.trim());
	const minutes = found ? Number(found[1]) * 60 + Number(found[2] ?? 0) : 0;
	return minutes > 0 && Number(found?.[2] ?? 0) < 60 && minutes <= 20_000 ? minutes : null;
}

export const actions = {
	target: async ({ params, request }) => {
		const race = getRace(idOf(params.id));
		if (!race) error(404, t('Cette course n’existe plus.'));
		const text = String((await request.formData()).get('target') ?? '').trim();
		const minutes = readTime(text);
		if (text && minutes === null) return fail(400, { target: t('Écris ton temps comme 7 h 30.') });
		setTarget(race.id, minutes);
	},
	gpx: async ({ params, request }) => {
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
