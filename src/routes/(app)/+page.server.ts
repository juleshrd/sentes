import { addDays, daysBetween } from '#lib/dates.js';
import { clock, exact } from '#lib/format.js';
import { clockTime, morningMinutes, toMinutes } from '#lib/clock.js';
import { bedtime, momentOf } from '#lib/moment.js';
import { discoveryOf, nameNewPaths } from '#lib/server/explored.js';
import { get } from '#lib/server/db.js';
import { syncIfStale, syncStatus } from '#lib/server/watch/sync.js';
import { connectedClients } from '#lib/server/oauth.js';
import { knownSteps, overview } from '#lib/server/overview.js';
import { pendingProposals } from '#lib/server/plan.js';
import { rewardsOn } from '#lib/server/rewards/index.js';
import { levelText, upcoming } from '#lib/rewards.js';
import { runnerDay } from '#lib/server/runner-day.js';
import { shapesOf } from '#lib/server/routes.js';
import { t, tn } from '#lib/i18n/index.js';
import { ISSUE_LABELS } from '#lib/labels.js';
import { hasPlan, isRun, sessionsBetween } from '#lib/server/sessions.js';
import { freshReview } from '#lib/server/week-review.js';
import { versionNews } from '#lib/server/version.js';
import { wakeTarget } from '#lib/server/wake.js';
import { isHilly } from '#lib/terrain.js';
import { withoutBrokenRests } from '#lib/rest.js';
import type { Activity, Session } from '#lib/types.js';

const endOf = (a: Activity) => toMinutes(a.start.slice(11)) + Math.round(a.duration_s / 60);
const lastEnd = (activities: Activity[]) => (activities.length ? Math.max(...activities.map(endOf)) : null);

/** The last thing trained today, planned or not. A walk does not count. */
function latestOf(sessions: ReturnType<typeof overview>['sessions'], extra: Activity[]) {
	const finished = [
		...sessions.filter((s) => s.done && s.type !== 'Repos').map((s) => ({
			sessionId: s.id as number | null, title: s.title, type: s.type as Session['type'] | null, km: s.km, minutes: s.actual_min, gain_m: s.gain_m, companions: s.companions, activities: s.activities
		})),
		...extra.filter((a) => !/walking/.test(a.sport)).map((a) => ({
			sessionId: null, title: a.name, type: null, km: a.distance_m && a.distance_m / 1000, minutes: Math.round(a.duration_s / 60), gain_m: a.gain_m, companions: [] as string[], activities: [a]
		}))
	].map((f) => ({ ...f, ended: lastEnd(f.activities) }));
	const last = finished.sort((a, b) => (a.ended ?? 0) - (b.ended ?? 0)).at(-1);
	if (!last) return null;
	const { activities, ...rest } = last;
	const runs = activities.filter((a) => isRun(a.sport) && a.distance_m);
	const flat = last.km && runs.length > 0 && last.minutes && !isHilly({ distance_m: last.km * 1000, gain_m: last.gain_m });
	const shapes = shapesOf(activities);
	return {
		...rest, pace: flat ? clock((runs.reduce((s, a) => s + a.duration_s, 0) * 1000) / runs.reduce((s, a) => s + a.distance_m!, 0)) : null, activityId: activities[0]?.id ?? null, hr: activities[0]?.hr ?? null,
		path: activities.map((a) => shapes.get(a.id)?.path).find(Boolean) ?? null,
		discovery: discoveryOf(activities.map((a) => a.id))
	};
}

/** In December and January, the year to look back on, when something was recorded in it. */
function yearToRelive(date: string): number | null {
	const month = date.slice(5, 7);
	if (month !== '12' && month !== '01') return null;
	const year = Number(date.slice(0, 4)) - (month === '01' ? 1 : 0);
	return get('select 1 from activity where date between ? and ?', `${year}-01-01`, `${year}-12-31`) ? year : null;
}

export const load = () => {
	const { date, minutes: now } = runnerDay();
	syncIfStale(2);
	const { day, week, sessions, extra, races, recovery, issues } = overview(date);
	const coach = get<Pick<Session, 'date' | 'id' | 'title' | 'coach'>>(
		`select date, id, title, coach from session where done and coach is not null
		 and date between ? and ? order by date desc, position desc, id desc limit 1`, addDays(date, -7), date
	);
	const latest = latestOf(sessions, extra);
	if (latest?.discovery) nameNewPaths();
	const tomorrow = addDays(date, 1);
	const wake = wakeTarget(tomorrow);
	const moment = momentOf({
		now, done: latest !== null, ended: latest?.ended ?? null, slept: !!day?.sleep_s, wake
	});
	const rewards = rewardsOn(date);
	/** The levels within reach of each session to come, by session. */
	const stakes: Record<number, string> = {};
	for (const [key, levels] of Map.groupBy(upcoming(rewards.skills), (l) => l.session)) {
		stakes[Number(key.slice(1))] = tn(levels.length, 'Palier à valider : {levels}', 'Paliers à valider : {levels}', { levels: levels.map(levelText).join(', ') });
	}
	// Activity records and full history belong to the detail screens.
	return {
		date, moment, latest,
		tonight: wake ? {
			wake, bed: clockTime(bedtime(wake)),
			/** Once bedtime has passed: the sleep still possible, rounded down so that it stays true for a few minutes. */
			left_min: now > bedtime(wake) ? Math.floor((morningMinutes(wake) - now) / 5) * 5 : null
		} : null,
		/** Past midnight, "tomorrow" would be ambiguous. */
		pastMidnight: now >= 1440,
		tomorrow: sessionsBetween(tomorrow, tomorrow).map(({ id, type, title, detail, planned_min, blocks }) => ({ id, type, title, detail, planned_min, blocks })),
		steps: day ? knownSteps(day) : null,
		day, coach, recovery,
		// Worded here: the first screen has no weight to spare.
		issues: issues.map(({ id, kind, label, start, log }) => {
			const last = log.at(-1);
			return {
				id, label, severity: last?.severity != null ? `${exact(last.severity)}/10` : undefined,
				sub: [t('{kind}, jour {n}', { kind: t(ISSUE_LABELS[kind]), n: daysBetween(start, date) + 1 }), last?.note].filter(Boolean).join('. ')
			};
		}),
		week: {
			start: week.start, goal: week.goal, phase: week.phase, km: week.km, gain_m: week.gain_m, pace: week.pace_s && clock(week.pace_s),
			done_min: week.done_min, planned_min: week.planned_min,
			sessions: withoutBrokenRests(week.sessions, week.extra).map(({ id, date, title, type, done, planned_min }) => ({ id, date, title, type, done, planned_min }))
		},
		sessions: withoutBrokenRests(sessions, extra).map(({ id, type, done, title, detail, planned_min, planned_gh, actual_min, blocks, km, rating }) =>
			({ id, type, done, title, detail, planned_min, planned_gh, actual_min, blocks, km, rating })),
		extra: extra.map(({ id, name, duration_s }) => ({ id, name, duration_s })),
		races: races.map(({ id, name, date, distance_km, main, in_days }) => ({ id, name, date, distance_km, main, in_days })),
		...rewards, stakes,
		hasPlan: hasPlan(),
		assistants: connectedClients().length,
		proposals: pendingProposals().length,
		review: freshReview(date),
		sync: syncStatus(),
		version: versionNews(),
		wrapped: yearToRelive(date)
	};
};
