import { t } from '#lib/i18n/index.js';
import { error } from '@sveltejs/kit';
import { mapUpTo } from '#lib/server/explored.js';

export const load = async ({ url }) => {
	const habits = url.searchParams.get('vue') === 'habitudes';
	const map = await mapUpTo(url.searchParams.get('sortie'), { habits, lite: habits });
	if (!map) error(404, t('Cette activité n’existe pas.'));
	return map;
};
