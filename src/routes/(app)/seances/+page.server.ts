import { isFilter } from '#lib/journal.js';
import { mapSummary } from '#lib/server/explored.js';
import { pastImport, syncIfStale, syncStatus } from '#lib/server/watch/sync.js';
import { listCompanions, samePerson } from '#lib/server/companions.js';
import { journal } from '#lib/server/journal.js';

const PAGE = 24;

export const load = ({ url }) => {
	syncIfStale(2);
	const pages = Math.min(200, Math.max(1, Math.trunc(Number(url.searchParams.get('pages'))) || 1));
	const type = url.searchParams.get('type');
	const asked = url.searchParams.get('avec');
	const companion = asked ? (listCompanions().find((c) => samePerson(c.name, asked))?.name ?? null) : null;
	const filter = !companion && isFilter(type) ? type : null;
	const { more, ...rest } = journal(pages * PAGE, filter, companion);
	return { ...rest, map: mapSummary(), filter, companion, next: more ? pages + 1 : null, sync: syncStatus(), past: pastImport() };
};
