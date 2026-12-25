import { t } from '#lib/i18n/index.js';
import { error } from '@sveltejs/kit';
import { isDate, weekStart } from '#lib/dates.js';
import { weekToShare } from '#lib/server/rewards/index.js';

export const load = ({ params }) => {
	const week = isDate(params.semaine) ? weekToShare(weekStart(params.semaine)) : null;
	if (!week) error(404, t('Aucune séance du plan faite cette semaine-là.'));
	return { week };
};
