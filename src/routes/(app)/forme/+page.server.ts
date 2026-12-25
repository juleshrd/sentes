import { fitness, openMeasure } from '#lib/server/fitness.js';

/** A computer shows the first measure open beside the list. */
export const load = ({ url }) => ({ ...fitness(), ...openMeasure('recuperation', url.searchParams) });
