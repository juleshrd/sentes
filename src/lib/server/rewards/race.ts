import { t } from '../../i18n/index.js';
import { clock, duration, num } from '../../format.js';
import type { Reward } from '../../rewards.js';
import type { Activity, Session, Track } from '../../types.js';
import { pointAt, projection, svgPath } from '../../route.js';
import { getLine, THUMBNAIL, thumbnailLine } from '../routes.js';

type Replay = NonNullable<Reward['raceReplay']>;

/** The watch time may differ from the official race result. */
export function raceReplay(session: Session, run: Activity | undefined, track: Track | null): Replay {
	const line = run && getLine(run.id);
	const points = line?.length ? thumbnailLine(line) : null;
	const project = points && projection(points, THUMBNAIL.width, THUMBNAIL.height, 12);
	let summit = null;
	const highlights: Replay['highlights'] = [];
	if (track) {
		const climb = track.climbs.reduce((best, c) => c.gain_m > best.gain_m ? c : best, track.climbs[0]);
		if (climb) {
			highlights.push({
				label: t('Plus grande montée'), value: `+${num(climb.gain_m)} m`,
				detail: t('Du km {from} au km {to} en {time}.', { from: num(climb.from_m / 1000, 1), to: num(climb.to_m / 1000, 1), time: clock(climb.duration_s) })
			});
		}
		const [metres, altitude, , seconds] = track.points.reduce((best, p) => p[1] > best[1] ? p : best);
		if (seconds > 0 && metres > 0) {
			if (line && project && metres >= line[0][2] && metres <= line.at(-1)![2]) summit = project(pointAt(line, metres));
			highlights.push({
				label: t('Point culminant'), value: `${num(altitude)} m`,
				detail: t('Au km {km}, après {time} de course.', { km: num(metres / 1000, 1), time: clock(seconds) })
			});
		}
	}
	const time = run?.duration_s ? clock(run.duration_s) : session.actual_min && duration(session.actual_min * 60);
	if (time) {
		highlights.push({
			label: run?.duration_s ? t('Temps enregistré') : t('Temps de la séance'), value: time,
			detail: session.planned_min ? t('{time} au programme.', { time: duration(session.planned_min * 60) }) : session.title
		});
	}
	return {
		path: points ? svgPath(points, THUMBNAIL.width, THUMBNAIL.height, 12) : null,
		finish: project && points ? project(points.at(-1)!) : null, summit, highlights
	};
}
