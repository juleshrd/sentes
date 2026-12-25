import { addDays, today } from '#lib/dates.js';
import { get } from '#lib/server/db.js';
import { syncIfStale, syncStatus } from '#lib/server/watch/sync.js';
import { connectedClients } from '#lib/server/oauth.js';
import { overview } from '#lib/server/overview.js';
import { pendingProposals } from '#lib/server/plan.js';
import { rewardsOn } from '#lib/server/rewards/index.js';
import { hasPlan } from '#lib/server/sessions.js';
import { versionNews } from '#lib/server/version.js';
import { withoutBrokenRests } from '#lib/rest.js';
import type { Session } from '#lib/types.js';

export const load = () => {
	const date = today();
	syncIfStale(2);
	const { day, week, sessions, extra, races, recovery, issues } = overview(date);
	const coach = get<Pick<Session, 'date' | 'id' | 'title' | 'coach'>>(
		`select date, id, title, coach from session where done and coach is not null
		 and date between ? and ? order by date desc, position desc, id desc limit 1`, addDays(date, -7), date
	);
	// Activity records and full history belong to the detail screens.
	return {
		date, day, issues, coach, recovery,
		week: {
			start: week.start, goal: week.goal, phase: week.phase, km: week.km, gain_m: week.gain_m,
			done_min: week.done_min, planned_min: week.planned_min,
			sessions: withoutBrokenRests(week.sessions, week.extra).map(({ id, date, title, type, done, planned_min }) => ({ id, date, title, type, done, planned_min }))
		},
		sessions: withoutBrokenRests(sessions, extra).map(({ id, type, done, title, detail, planned_min, planned_gh, actual_min, blocks, km, rating }) =>
			({ id, type, done, title, detail, planned_min, planned_gh, actual_min, blocks, km, rating })),
		extra: extra.map(({ id, name, duration_s }) => ({ id, name, duration_s })),
		races: races.map(({ id, name, date, distance_km, main, in_days }) => ({ id, name, date, distance_km, main, in_days })),
		...rewardsOn(date),
		hasPlan: hasPlan(),
		assistants: connectedClients().length,
		proposals: pendingProposals().length,
		sync: syncStatus(),
		version: versionNews()
	};
};
