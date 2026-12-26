import { fitness, openMeasure } from '#lib/server/fitness.js';

/** A computer shows the first measure open beside the list: the first one the watch gives. */
export const load = ({ url }) => {
	const data = fitness();
	return { ...data, ...openMeasure(data.recovery || data.days.some((d) => d.hrv) ? 'recuperation' : 'kilometres', url.searchParams) };
};
