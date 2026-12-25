import { isFilter } from '#lib/journal.js';
import { syncIfStale, syncStatus } from '#lib/server/watch/sync.js';
import { journal } from '#lib/server/journal.js';

const PAGE = 24;

export const load = ({ url }) => {
	syncIfStale(2);
	const pages = Math.min(200, Math.max(1, Math.trunc(Number(url.searchParams.get('pages'))) || 1));
	const type = url.searchParams.get('type');
	const filter = isFilter(type) ? type : null;
	const { more, ...rest } = journal(pages * PAGE, filter);
	return { ...rest, filter, next: more ? pages + 1 : null, sync: syncStatus() };
};
