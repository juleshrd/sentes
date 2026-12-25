import { error } from '@sveltejs/kit';
import { t } from '#lib/i18n/index.js';
import { isMeasure } from '#lib/measures.js';
import { fitness, openMeasure } from '#lib/server/fitness.js';

export const load = ({ params, url }) => {
	if (!isMeasure(params.mesure)) error(404, t('Cette page n’existe pas.'));
	return { ...fitness(), ...openMeasure(params.mesure, url.searchParams) };
};
