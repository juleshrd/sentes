import { movementHistory } from '#lib/server/history.js';

export const load = ({ url }) => movementHistory(url.searchParams);
