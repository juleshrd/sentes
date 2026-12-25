import { t } from '#lib/i18n/index.js';
import { error, redirect } from '@sveltejs/kit';
import { today } from '#lib/dates.js';
import { circuitsOf } from '#lib/server/circuits.js';
import { getSession, saveRounds } from '#lib/server/sessions.js';

function find(params: { id: string }) {
	const id = Number(params.id);
	const session = Number.isSafeInteger(id) ? getSession(id) : undefined;
	const circuits = session ? circuitsOf(session.blocks) : [];
	if (!session || !circuits.length) error(404, t('Cette séance n’a pas de circuit à suivre.'));
	return { session, circuits };
}

export const load = ({ params }) => {
	const { session, circuits } = find(params);
	return { id: session.id, title: session.title, early: session.date > today(), circuits };
};

export const actions = {
	default: async ({ params, request }) => {
		const { session, circuits } = find(params);
		const form = await request.formData();
		const rounds = circuits.map(({ index }) => {
			const done = Number(form.get(`rounds-${index}`));
			return { index, done_reps: Number.isInteger(done) && done >= 0 && done <= 50 ? done : 0 };
		});
		saveRounds(session, rounds);
		redirect(303, `/seance/${session.id}?fin`);
	}
};
