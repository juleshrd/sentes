/** Tells the runner that a new activity has arrived, unless they already know. */
import { addDays, today } from '../dates.js';
import { t } from '../i18n/index.js';
import { sportLabel, typeLabel } from '../labels-base.js';
import type { Activity, Session } from '../types.js';
import { all, deleteSetting, get, getSetting, run, setSetting } from './db.js';
import { connectedClients } from './oauth.js';
import { hasDevices, sendToAll, type Message } from './push.js';
import { MIN_MINUTES } from './rewards/entry.js';
import { activitiesBetween, getActivity, isRated, isTraining, matchActivities, sessionsBetween } from './sessions.js';

/** An open Day screen reloads within seconds of a sync: time to know that the runner is looking. */
const SETTLE_MS = 8_000;
/** While the runner talks with their assistant, they are probably telling this very session. */
const TALK_MS = 3 * 60_000;
const LONGEST_WAIT_MS = 15 * 60_000;
/** A push service that is still down after this has lost the moment. */
const GIVE_UP_MS = 2 * 3_600_000;
/** The brand has to refuse twice, this far apart: one refusal alone can be trouble on their side. */
const REFUSED_FOR_MS = 25 * 60_000;
/** It can wait for the morning, and for a push service that is down. */
const ACCESS_HOURS = [8, 22];
const ACCESS_RETRY_MS = 30 * 60_000;

let appSeenAt = 0;
let assistantSeenAt = 0;
export const appSeen = () => void (appSeenAt = Date.now());
export const assistantSeen = () => void (assistantSeenAt = Date.now());

/** Call it for an activity that was not in the database. An old one that turns up late is not news. */
export function announce({ id, date }: Pick<Activity, 'id' | 'date'>) {
	if (hasDevices() && date >= addDays(today(), -1)) run('insert into notice (activity_id, found_at) values (?, ?) on conflict do nothing', id, Date.now());
}

const sessionOf = (activity: Activity): Session | undefined => {
	const planned = sessionsBetween(activity.date, activity.date);
	const recorded = activitiesBetween(activity.date, activity.date);
	return planned.find((s) => matchActivities(s, planned, recorded).some((a) => a.id === activity.id));
};

/** Null when the runner already told or celebrated it. It shows on a locked screen: no figures, no name, no place. */
export function messageFor(activity: Activity): Message | null {
	const session = sessionOf(activity);
	const key = session ? `s${session.id}` : `a${activity.id}`;
	if (session && (isRated(session) || session.logged_by !== null)) return null;
	if (get('select 1 from reward where key = ?', key)) return null;

	const name = session ? typeLabel(session.type) : (sportLabel(activity.sport) ?? t('Activité'));
	const counts = session?.done && (session.actual_min === null || session.actual_min >= MIN_MINUTES);
	const tell = (session || isTraining(activity.sport)) && connectedClients().length;
	return {
		title: counts ? t('Activité chargée, viens voir tes paliers !') : t('Activité chargée, viens la voir !'),
		body: tell ? t('{name} : raconte-la à ton assistant tant que c’est frais.', { name }) : t('{name} : elle t’attend dans Sentes.', { name }),
		// The end of the session, with its levels, opens by itself.
		path: session ? `/seance/${session.id}${counts ? '?fin' : ''}` : `/activite/${activity.id}`
	};
}

let sending = false;
/** Sends what is due. Called again and again: whatever has to wait stays in the table. */
export async function sendNotices(now = Date.now()) {
	if (sending) return;
	sending = true;
	try {
		const done = (id: string) => run('delete from notice where activity_id = ?', id);
		const due = new Map<string, { message: Message; ids: string[] }>();
		for (const { activity_id: id, found_at } of all<{ activity_id: string; found_at: number }>('select * from notice order by found_at')) {
			const age = now - found_at;
			if (age < SETTLE_MS) continue;
			const activity = getActivity(id);
			if (!activity || appSeenAt > found_at || age > GIVE_UP_MS) {
				done(id);
				continue;
			}
			if (now - assistantSeenAt < TALK_MS && age < LONGEST_WAIT_MS) continue;
			const message = messageFor(activity);
			if (!message) {
				done(id);
				continue;
			}
			// A warm-up recorded apart belongs to the same session: one message for both.
			const same = due.get(message.path);
			if (same) same.ids.push(id);
			else due.set(message.path, { message, ids: [id] });
		}
		for (const { message, ids } of due.values()) if (await sendToAll(message)) ids.forEach(done);
	} finally {
		sending = false;
	}
}

/** The watch account refused its key. True once it is certain, and not just a passing trouble. */
export function accessRefused(now = Date.now()): boolean {
	const since = Number(getSetting('refused_at') ?? 0);
	if (!since) setSetting('refused_at', String(now));
	if (!since || now - since < REFUSED_FOR_MS) return false;
	if (!getSetting('refused_notice')) setSetting('refused_notice', 'due');
	return true;
}

/** It answers again, or the runner connected it again: the next refusal will be another story. */
export function accessWorks() {
	deleteSetting('refused_at');
	deleteSetting('refused_notice');
	accessTriedAt = 0;
}

let accessTriedAt = 0;
/** Without it, the figures just stop, and only the app says why. Told once, until the watch answers again. */
export async function sendAccessNotice(now = new Date()) {
	const [from, to] = ACCESS_HOURS;
	if (getSetting('refused_notice') !== 'due' || !hasDevices() || now.getHours() < from || now.getHours() >= to) return;
	if (now.getTime() - accessTriedAt < ACCESS_RETRY_MS) return;
	accessTriedAt = now.getTime();
	const sent = await sendToAll({
		title: t('Ta montre n’est plus reliée à Sentes'),
		body: getSetting('watch') === 'coros' ? t('COROS refuse l’accès. Touche pour te reconnecter.') : t('Garmin refuse ta clé, elle a sans doute expiré. Touche pour en mettre une nouvelle.'),
		path: '/reglages#garmin'
	});
	// Fixed while it was being sent: nothing left to remember.
	if (sent && getSetting('refused_notice')) setSetting('refused_notice', 'sent');
}
