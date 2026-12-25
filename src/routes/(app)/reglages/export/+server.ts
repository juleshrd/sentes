import { today } from '#lib/dates.js';
import { exportAll } from '#lib/server/transfer.js';

export const GET = () =>
	new Response(JSON.stringify(exportAll(), null, '\t'), {
		headers: {
			'Content-Type': 'application/json',
			'Content-Disposition': `attachment; filename="sentes-${today()}.json"`,
			'Cache-Control': 'no-store'
		}
	});
