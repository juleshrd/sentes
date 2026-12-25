import { beforeEach, describe, expect, it } from 'vitest';
import { buildTrack } from '#lib/server/climbs.js';
import { resetForTests, run } from '#lib/server/db.js';
import { addSession } from '#lib/server/plan.js';
import { rewardFor, rewardsOn } from '#lib/server/rewards/index.js';
import { listOutings, routeDetailsOf, saveRoute } from '#lib/server/routes.js';
import { fillFromActivities, getSession, logFeedback } from '#lib/server/sessions.js';
import { activity } from './helpers.js';

const date = '2027-01-03';
const race = { date, title: 'Trail du col', type: 'Course', planned_min: 60 } as const;

describe('race replay', () => {
	beforeEach(resetForTests);

	it('projects the main run and remembers its climb and summit, separately from a warm-up', () => {
		const id = addSession(race);
		activity({ date, id: 'warmup', distance_m: 1200, duration_s: 500 });
		activity({ date, id: 'race', start: `${date} 09:00`, distance_m: 8000, duration_s: 3200 });
		const samples = Array.from({ length: 81 }, (_, i) => ({
			time: 40 * i, distance: 100 * i, altitude: 300 - 5 * Math.abs(40 - i), hr: null,
			lat: 45 + i * 0.0007, lon: 6 + Math.abs(40 - i) * 0.0005
		}));
		saveRoute('race', samples);
		run('update activity set track = ? where id = ?', JSON.stringify(buildTrack(samples)), 'race');
		const details = routeDetailsOf([{ id: 'race' }, { id: 'warmup' }]);
		expect(details.get('race')).toEqual({ track: buildTrack(samples), line: expect.any(Array) });
		expect(details.get('warmup')).toEqual({ track: null, line: null });
		expect(routeDetailsOf([]).size).toBe(0);
		fillFromActivities(date);
		const path = listOutings(1)[0].path;
		// The route goes west up to the summit, then back east and finishes due north of the start.
		const [, , summitX, summitY, finishX, finishY] = path!.match(/[\d.]+/g)!.map(Number);
		expect(summitX).toBeLessThan(finishX);
		expect(summitY).toBe(55);
		expect(finishY).toBe(12);
		expect(rewardsOn(date).reward).toMatchObject({
			title: race.title, date, sessionId: id, coach: null, km: 8, minutes: 53,
			raceReplay: {
				path, summit: [summitX, summitY], finish: [finishX, finishY],
				highlights: [
					{ value: '+200 m', detail: 'Du km 0,0 au km 4,0 en 26:40.' },
					{ value: '300 m', detail: 'Au km 4,0, après 26:40 de course.' },
					{ value: '53:20' }
				]
			}
		});
	});

	it('keeps the assistant’s words with a manually logged race and never invents a route', () => {
		const id = addSession(race);
		logFeedback(getSession(id)!, { coach: 'Dernière descente maîtrisée.', actual_min: 57 }, 'Claude');
		expect(rewardFor(`s${id}`, date)).toMatchObject({
			coach: 'Dernière descente maîtrisée.', date, sessionId: id,
			raceReplay: { path: null, summit: null, finish: null, highlights: [{ label: 'Temps de la séance' }] }
		});
	});

	it('leaves ordinary sessions and unplanned runs out of race replay', () => {
		const id = addSession({ ...race, type: 'EF' });
		logFeedback(getSession(id)!, { feeling: 'En jambes' }, 'Claude');
		expect(rewardFor(`s${id}`, date)).toMatchObject({ rated: true, raceReplay: null });
		activity({ date: '2027-01-04', id: 'extra', name: 'Parc' });
		expect(rewardFor('aextra', '2027-01-04')).toMatchObject({ title: 'Parc', sessionId: null, raceReplay: null });
	});
});
