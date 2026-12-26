/** Made-up data for screenshots, tests and trying the app out (DEMO=1). Nobody's real figures. */
import { addDays, today, weekStart } from '../dates.js';
import { duration } from '../format.js';
import { locale } from '../i18n/index.js';
import type { Activity } from '../types.js';
import { saveCircuit } from './circuits.js';
import { hasPassword, setPassword } from './auth.js';
import { run, transaction } from './db.js';
import type { Lap, Sample } from './watch/fit.js';
import { saveActivity, saveDay } from './watch/sync.js';
import { logIssue, openIssue } from './issues.js';
import { saveFuel, saveProduct } from './nutrition.js';
import { addSession, propose, saveWeek, type SessionInput } from './plan.js';
import { remember } from './profile.js';
import type { Course } from './gpx.js';
import { buildRoute, saveRoute as saveRaceRoute } from './race-route.js';
import { saveSheet } from './race-sheet.js';
import { saveRace } from './races.js';
import { distanceBetween } from '../route.js';
import { saveRecording } from './recording.js';
import { saveRoute } from './routes.js';
import { fillFromActivities, isRun } from './sessions.js';
import { isEmpty } from './transfer.js';
import { saveWakeSteps } from './wake.js';
import { saveWeekReview } from './week-review.js';
import { saveZones } from './zones.js';

/** What the runner and their assistant would have written, in the language of the app. */
const say = (fr: string, en: string) => (locale() === 'fr' ? fr : en);

/** The same numbers on every run. */
function random(seed: number) {
	return () => {
		seed = (seed * 16807) % 2147483647;
		return seed / 2147483647;
	};
}

interface Part { seconds: number; speed: number; hr: number; /** FIT's code: 0 is an effort, 1 a rest, 2 a warm-up, 3 a cool-down. */ intensity: number }
/** Threshold repetitions between a warm-up and a cool-down, each a little faster than the last. */
function intervals(reps: number, rand: () => number): Part[] {
	return [
		{ seconds: 1200, speed: 2.6, hr: 136, intensity: 2 },
		...Array.from({ length: reps }, (_, i): Part[] => [
			{ seconds: 240, speed: 3.1 + i * 0.012 + rand() * 0.05, hr: 160 + Math.min(12, i * 2), intensity: 0 },
			...(i < reps - 1 ? [{ seconds: 120, speed: 2.1, hr: 142, intensity: 1 }] : [])
		]).flat(),
		{ seconds: 600, speed: 2.5, hr: 138, intensity: 3 }
	];
}

/** A loop that wanders through the Vosges, over a few hills, or along the lake when `parts` says how it was run. */
function demoRun(minutes: number, rand: () => number, parts?: Part[]): Sample[] {
	const samples: Sample[] = [];
	const hills = 2 + Math.floor(rand() * 3);
	const bends = [2, 3, 5, 9].map((turns) => ({ turns, size: (0.5 * rand()) / Math.sqrt(turns), phase: rand() * 6.3 }));
	const shape = (progress: number) => {
		const angle = progress * 2 * Math.PI;
		const radius = 1 + bends.reduce((sum, b) => sum + b.size * Math.sin(b.turns * angle + b.phase), 0);
		return [radius * Math.cos(angle), radius * Math.sin(angle)];
	};
	const centre = [48.04 + rand() * 0.03, 7.0 + rand() * 0.04];
	const steps = parts?.flatMap((p) => Array<Part>(p.seconds / 5).fill(p));
	const metres = (minutes * 60 * 2.6) / 7.5;
	for (let t = 0, d = 0; t <= minutes * 60; t += 5) {
		const part = steps?.[Math.min(steps.length - 1, t / 5)];
		const altitude = part ? 580 + 3 * Math.sin(t / 400) : 580 + 60 * Math.sin((t / (minutes * 60)) * Math.PI * hills) ** 2 + 4 * Math.sin(t / 90);
		const [x, y] = shape(t / (minutes * 60));
		samples.push({
			time: t, distance: (d += 5 * (part?.speed ?? 2.6)), altitude, hr: part ? Math.round(part.hr + 2 * Math.sin(t / 70)) : Math.round(134 + (altitude - 580) * 0.3),
			lat: centre[0] + (y * metres) / 111_200, lon: centre[1] + (x * metres) / 74_400
		});
	}
	return samples;
}

/** The course of the main race: a made-up loop of 52 km over three ridges, back to where it starts. */
function raceCourse(): Course {
	const hills = [[7, 330, 3.2], [13, 210, 1.8], [20.5, 420, 3.4], [28, 180, 1.6], [35, 460, 3.6], [42, 200, 1.7], [47, 150, 1.4]];
	const at = (share: number) => {
		const angle = share * 2 * Math.PI;
		const radius = 1 + 0.22 * Math.sin(3 * angle) + 0.09 * Math.sin(7 * angle + 1) + 0.03 * Math.sin(19 * angle);
		return { lat: 48.05 + 0.056 * radius * Math.sin(angle), lon: 6.98 + 0.084 * radius * Math.cos(angle) };
	};
	const rough = Array.from({ length: 2601 }, (_, i) => at(i / 2600));
	let length = 0;
	const points = rough.map((p, i) => ({ ...p, distance: (length += i ? distanceBetween(rough[i - 1], p) : 0) }));
	const scale = 52_000 / length;
	return {
		name: say('Trail des Trois Crêtes', 'Three Ridges Trail'), others: [], places: [],
		points: points.map((p) => {
			const km = (p.distance * scale) / 1000;
			return { ...p, distance: p.distance * scale, ele: 610 + hills.reduce((sum, [top, height, width]) => sum + height * Math.exp(-(((km - top) / width) ** 2)), 0) };
		})
	};
}

/** Longer by a quarter of an hour each week, up to three hours. */
const longRun = (week: number) => Math.min(180, 75 + week * 15);

const TEMPLATE: ((week: number) => Omit<SessionInput, 'date'>)[] = [
	(w) => (w % 2
		? { type: 'Renfo', title: say('Jambes', 'Legs'), planned_min: 30, blocks: [{ kind: 'strength', label: say('Jambes', 'Legs'), circuit: say('Jambes', 'Legs'), reps: 3 }] }
		: { type: 'Renfo', title: say('Gainage', 'Core'), planned_min: 25, blocks: [{ kind: 'strength', label: say('Gainage', 'Core'), circuit: say('Gainage', 'Core'), reps: Math.min(4, 2 + Math.floor(w / 2)) }] }),
	(w) => ({ type: 'Qualité', title: `${Math.min(9, 4 + w)} × 4 min ${say('au seuil', 'threshold')}`, planned_min: 60, blocks: [{ kind: 'warmup', label: say('Échauffement', 'Warm-up'), minutes: 20 }, { kind: 'interval', label: say('Seuil', 'Threshold'), reps: Math.min(9, 4 + w), minutes: 4, pace: '5:20', rest_min: 2, intensity: say('seuil', 'threshold') }, { kind: 'cooldown', label: say('Retour au calme', 'Cool-down'), minutes: 10 }] }),
	() => ({ type: 'EF', title: say('Endurance 45 min', 'Easy 45 min'), planned_min: 45, detail: say('Tu dois pouvoir parler en phrases complètes.', 'You should be able to talk in full sentences.') }),
	(w) => ({ type: 'Escaliers', title: `${2 * Math.min(8, 3 + w)} ${say('montées d’escaliers', 'stair climbs')}`, planned_min: 55, blocks: [{ kind: 'easy', label: say('Rejoindre les escaliers', 'Run to the stairs'), minutes: 20 }, { kind: 'climbs', label: say('Montées 2 par 2', 'Climbs, two steps at a time'), reps: Math.min(8, 3 + w) }, { kind: 'climbs', label: say('Montées 1 par 1, pieds rapides', 'Climbs, one step at a time, quick feet'), reps: Math.min(8, 3 + w) }, { kind: 'cooldown', label: say('Retour', 'Run home'), minutes: 15 }] }),
	() => ({ type: 'Repos', title: say('Repos complet', 'Full rest') }),
	(w) => ({ type: 'Sortie longue', title: `${say('Sortie longue', 'Long run')} ${duration(longRun(w) * 60)}`, planned_min: longRun(w), planned_gh: Math.min(80, 40 + w * 10), fuel_plan: say('Boisson 1:0.8, une gorgée toutes les 15 min', '1:0.8 drink, a sip every 15 min') }),
	() => ({ type: 'EF', title: say('Endurance 40 min', 'Easy 40 min'), planned_min: 40 })
];

export async function seedDemo() {
	if (!isEmpty()) return;
	if (!hasPassword()) await setPassword('demo-sentes');
	const rand = random(42);
	const date = today();
	const start = addDays(weekStart(date), -28);
	const wobble = (centre: number, spread: number) => Math.round(centre + (rand() - 0.5) * 2 * spread);

	transaction(() => {
		saveProduct({ name: say('Boisson 1:0.8 citron', 'Lemon drink 1:0.8'), brand: say('Marque A', 'Brand A'), kind: 'drink', serving: say('1 mesure de 45 g', '1 scoop of 45 g'), carbs_g: 40, ratio: '1:0.8', sodium_mg: 300, stock: 12 });
		saveProduct({ name: say('Gel cola', 'Cola gel'), brand: say('Marque B', 'Brand B'), kind: 'gel', serving: say('1 gel de 60 ml', '1 gel of 60 ml'), carbs_g: 25, caffeine_mg: 75, stock: 4 });
		saveProduct({ name: say('Crackers salés', 'Salted crackers'), kind: 'savoury', serving: say('1 poignée', '1 handful') });
		saveProduct({ name: say('Électrolytes', 'Electrolytes'), kind: 'electrolytes', serving: say('1 comprimé', '1 tablet'), sodium_mg: 400, stock: 20 });
		remember({ kind: 'history', text: say('Entorse de la cheville gauche', 'Left ankle sprain'), since: '2022' });
		remember({ kind: 'terrain', text: say('Escaliers à 2 km, collines le week-end', 'Stairs 2 km away, hills at the weekend') });
		remember({ kind: 'availability', text: say('Jamais le vendredi', 'Never on Fridays'), avoid_days: [5] });
		saveCircuit({ name: say('Gainage', 'Core'), rounds: 3, rest_s: 30, exercises: [{ name: say('Planche', 'Plank'), seconds: 45 }, { name: say('Planche latérale', 'Side plank'), seconds: 30, per_side: true }, { name: say('Pont fessier sur une jambe', 'Single-leg glute bridge'), reps: 12, per_side: true }, { name: 'Dead bug', reps: 10, per_side: true }] });
		saveCircuit({ name: say('Jambes', 'Legs'), rounds: 3, rest_s: 60, exercises: [{ name: 'Squat', reps: 15 }, { name: say('Fentes', 'Lunges'), reps: 10, per_side: true }, { name: say('Mollets excentriques', 'Eccentric calf raise'), reps: 12, per_side: true }] });
		for (let i = 44; i >= 0; i--) {
			const sleep = wobble(25_800, 5000);
			saveDay({
				date: addDays(date, -i), steps: wobble(11_000, 4000), step_goal: 10_000, rhr: wobble(49, 3), stress: wobble(28, 8),
				battery_max: wobble(82, 14), battery_min: wobble(22, 10), hrv: wobble(52, 10), hrv_low: 43, hrv_high: 62,
				sleep_s: sleep, sleep_score: wobble(78, 12), deep_s: Math.round(sleep * 0.18), rem_s: Math.round(sleep * 0.22),
				light_s: Math.round(sleep * 0.6), awake_s: 900, bed: '23:20', wake: '07:05', vo2max: Math.round((50 + (44 - i) * 0.03 + rand() * 0.4) * 10) / 10
			});
		}
		// Its own numbers, so that the days above stay the same.
		const past = random(11);
		const between = (from: number, to: number) => Math.round(from + past() * (to - from));
		const clock = (minutes: number) => `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
		for (let i = 740; i >= 0; i--) {
			// Now and then the watch stays on the charger.
			if (i > 44 && past() < 0.04) continue;
			const day = addDays(date, -i);
			const bed = between(22 * 60 + 30, 24 * 60 + 50);
			const sleep = between(360, 520);
			saveDay({
				date: day, bed: clock(bed), wake: clock(bed + sleep + 12),
				...(i > 44 && {
					steps: between(5000, 16_000), step_goal: 10_000, rhr: between(47, 54), stress: between(20, 40), sleep_s: sleep * 60,
					sleep_score: between(60, 92), deep_s: sleep * 11, rem_s: sleep * 13, light_s: sleep * 36, awake_s: 700,
					run_m: past() < (i > 365 ? 0.4 : 0.5) ? between(5000, 15_000) : 0
				})
			});
		}
		saveZones({ floors: [95, 114, 142, 157, 172], max: 188, resting: 49, threshold: null, method: 'HR_MAX' });
		saveWakeSteps([{ start: addDays(date, -400), wake: '07:15', weekend: '08:00' }]);
		for (let w = 0; w < 14; w++) {
			const monday = addDays(start, w * 7);
			saveWeek({ start: monday, phase: w < 7 ? 'Base' : say('Spécifique', 'Specific'), goal: w % 4 === 3 ? say('Semaine allégée', 'Lighter week') : say('Construire le volume', 'Build volume') });
			TEMPLATE.forEach((make, i) => {
				const s = { ...make(Math.max(0, w - 2)), date: addDays(monday, i) };
				const id = addSession(s);
				// One missed session, as in any real training.
				if (w === 10 && i === 0) return;
				if (s.type === 'Repos' || s.date > date || (s.date === date && i % 2)) return;
				if (w === 1 && i === 0) {
					// Told without the watch.
					run("update session set done = 1, auto = 0, actual_min = 25, rating = 8, feeling = ?, logged_by = 'Claude' where id = ?", say('Bien gainé.', 'Core held well.'), id);
					return;
				}
				const treadmill = i === 6 && w === 2;
				// Quality and the short easy run go along the lake, the rest over the hills.
				const parts = s.type === 'Qualité' ? intervals(s.blocks![1].reps!, rand)
					: i === 2 ? Array.from({ length: 9 }, (_, k): Part => ({ seconds: 300, speed: 2.55 + k * 0.012 + rand() * 0.06, hr: 131 + k, intensity: 0 })) : undefined;
				const minutes = parts ? parts.reduce((sum, p) => sum + p.seconds, 0) / 60 : wobble(s.planned_min!, 5);
				const running = s.type !== 'Renfo';
				const easy = s.type !== 'Qualité' && s.type !== 'Escaliers';
				const seconds = minutes * 60;
				const speed = parts ? parts.reduce((sum, p) => sum + p.seconds * p.speed, 0) / seconds : (easy ? 2.45 : 2.75) + w * 0.02;
				const activity: Activity = {
					id: `demo-${id}`, source: 'demo', source_id: String(id), date: s.date, start: `${s.date} 12:10`,
					name: running ? say('Course à pied', 'Running') : say('Musculation', 'Strength'), sport: treadmill ? 'treadmill_running' : running ? 'running' : 'strength_training', place: running && !treadmill ? say('Démo', 'Demo') : null,
					distance_m: running ? seconds * speed : null, duration_s: seconds, moving_s: seconds, gain_m: parts ? wobble(18, 6) : running ? wobble(110, 70) : null, loss_m: running ? 100 : null,
					hr: running ? wobble(easy ? 138 : 156, 5) : 88, hr_max: running ? wobble(easy ? 152 : 178, 4) : 120, speed: running ? speed : null, gap_speed: running ? 2.5 + w * 0.025 + rand() * 0.12 : null,
					cadence: running ? 168 : null, power: null, kcal: minutes * 11, te: easy ? 2.8 : 3.6, te_anaerobic: easy ? 0 : 1.4,
					z1: seconds * 0.1, z2: seconds * (easy ? 0.35 + w * 0.1 : 0.2), z3: seconds * (easy ? 0.5 - w * 0.1 : 0.3), z4: seconds * (easy ? 0.05 : 0.35), z5: easy ? 0 : seconds * 0.05
				};
				saveActivity(activity);
				if (isRun(activity.sport) && !treadmill) {
					const laps = s.type === 'Qualité' ? parts!.map((p): Lap => ({ seconds: p.seconds, distance_m: p.seconds * p.speed, hr: p.hr, intensity: p.intensity, trigger: 1 })) : [];
					saveRecording(activity.id, demoRun(minutes, rand, parts), laps);
				}
				fillFromActivities(s.date);
				if (s.date < date) {
					const effort = s.type === 'Qualité' || s.type === 'Escaliers' ? 'hard' : s.type === 'Sortie longue' ? 'moderate' : 'easy';
					const tags = s.type === 'Qualité' ? ['too_fast'] : s.type === 'Sortie longue' && w % 3 === 0 ? ['legs_heavy'] : s.type === 'EF' && w % 2 === 0 ? ['legs_fresh', 'breath_easy'] : [];
					run("update session set rating = ?, effort = ?, tags = ?, feeling = ?, logged_by = 'Claude' where id = ?", wobble(8, 1), effort, JSON.stringify(tags), say('Bonnes jambes, souffle tranquille.', 'Good legs, easy breathing.'), id);
				}
				if (s.type === 'Sortie longue' || s.date === date) {
					run('update session set companions = ? where id = ?', JSON.stringify(w % 2 ? [say('ma sœur', 'my sister')] : ['Léo', say('ma sœur', 'my sister')]), id);
				}
				if (s.type === 'Sortie longue') {
					saveFuel(id, {
						items: [
							{ product: say('Boisson 1:0.8 citron', 'Lemon drink 1:0.8'), quantity: [1, 1, 1.5, 2][w] ?? 2 },
							{ product: say('Électrolytes', 'Electrolytes'), quantity: 1 }
						],
						gut: w === 1 ? 5 : 8.5, symptoms: w === 1 || w === 2 ? ['bloating'] : [], fluid_ml: 500
					});
				}
			});
		}
		run(`update day set run_m = (select cast(sum(distance_m) as int) from activity where date = day.date and sport like '%running') where date >= ?`, start);
		run('update day set run_s = cast(run_m / 2.6 as int), climb_m = cast(run_m * 0.012 as int) where run_m is not null');
		run('update day set distance_m = coalesce(run_m, 0) + cast(steps * 0.45 as int), steps = steps + cast(coalesce(run_m, 0) * 0.5 as int)');
		const other = { source: 'demo', place: null, loss_m: null, hr_max: null, speed: null, gap_speed: null, cadence: null, power: null, te: null, te_anaerobic: null, z1: null, z2: null, z3: null, z4: null, z5: null };
		const swim = addDays(start, 11);
		saveActivity({ ...other, id: 'demo-swim', source_id: 'swim', date: swim, start: `${swim} 12:20`, name: say('Natation', 'Swimming'), sport: 'lap_swimming', distance_m: 1000, duration_s: 1970, moving_s: 1750, gain_m: null, hr: 121, kcal: 250 });
		const hike = addDays(start, 13);
		saveActivity({ ...other, id: 'demo-hike', source_id: 'hike', date: hike, start: `${hike} 14:00`, name: say('Randonnée', 'Hiking'), sport: 'hiking', place: say('Démo', 'Demo'), distance_m: 13_600, duration_s: 11_300, moving_s: 9600, gain_m: 340, hr: 101, kcal: 840 });
		saveRoute('demo-hike', demoRun(190, random(7)));
		const main = saveRace({ name: say('Trail des Trois Crêtes', 'Three Ridges Trail'), date: addDays(start, 13 * 7 + 5), place: say('Course imaginaire', 'Made-up race'), distance_km: 52, gain_m: 1900, time_limit_min: 600, target_min: 420, goal: say('Finir en gardant de bonnes jambes.', 'Finish with good legs.'), main: true, status: say('Inscrit', 'Entered') });
		saveRaceRoute(main.id, buildRoute(raceCourse()));
		const drink = say('Boisson 1:0.8 citron', 'Lemon drink 1:0.8'), gel = say('Gel cola', 'Cola gel'), crackers = say('Crackers salés', 'Salted crackers');
		saveSheet(main.id, {
			start: '08:00', fade_pct: 8,
			points: [
				{ name: say('Départ', 'Start'), km: 0, kind: 'check', take: [{ product: drink, quantity: 1.5 }], fluid_ml: 750 },
				{ name: say('Col du Hêtre', 'Beech Pass'), km: 10.4, kind: 'aid', stop_min: 3, offers: say('eau, sel, fruits', 'water, salt, fruit'), take: [{ product: drink, quantity: 1.5 }, { product: gel, quantity: 1 }], fluid_ml: 1000 },
				{ name: say('Refuge du Lac', 'Lake Hut'), km: 24, kind: 'aid', cutoff: '12:15', stop_min: 6, offers: say('soupe, pain, fromage', 'soup, bread, cheese'), take: [{ product: drink, quantity: 1 }, { product: gel, quantity: 1 }], fluid_ml: 750, note: say('Remplir les deux flasques avant la grande montée.', 'Fill both flasks before the long climb.') },
				{ name: say('Fontaine', 'Fountain'), km: 32.5, kind: 'water', stop_min: 1, take: [{ product: gel, quantity: 1 }, { product: crackers, quantity: 1, carbs_g: 15 }], fluid_ml: 500 },
				{ name: say('Grande Crête', 'High Ridge'), km: 40, kind: 'aid', cutoff: '15:30', stop_min: 4, take: [{ product: drink, quantity: 1 }, { product: gel, quantity: 1 }], fluid_ml: 750 }
			],
			gear: say('Couverture de survie|Sifflet|1 L d’eau au départ|Veste imperméable|Téléphone chargé', 'Survival blanket|Whistle|1 L of water at the start|Waterproof jacket|Charged phone').split('|'),
			advice: say('Jusqu’au col, reste sous 142 bpm, même si ça double.|Marche dès que la pente dépasse 15 %.|Bois avant la grande montée, pas pendant.', 'Stay under 142 bpm until the pass, even when others overtake.|Walk as soon as the slope goes over 15%.|Drink before the long climb, not during it.').split('|')
		}, 'Claude');
		saveRace({ name: say('Trail des Sapins', 'Fir Tree Trail'), date: addDays(start, 12), distance_km: 16, gain_m: 400, status: say('Terminé', 'Finished') });
		saveRace({ name: say('La Ronde du Lac', 'Round the Lake'), date: addDays(start, 8 * 7 + 6), distance_km: 21.1, gain_m: 60, target_min: 116, status: say('Inscrit', 'Entered') });
		saveRace({ name: say('10 km des Quais', 'Riverside 10K'), date: addDays(date, -58), distance_km: 10, gain_m: 25, result: '52:24', result_min: 52.4 });
		const earlierAchilles = openIssue('pain', say('Tendon d’Achille droit', 'Right Achilles tendon'), addDays(date, -400), addDays(date, -380), 'achilles', 'right');
		logIssue(earlierAchilles, addDays(date, -399), 3, say('Douloureux au réveil.', 'Painful on waking.'));
		logIssue(openIssue('pain', say('Tendon d’Achille droit', 'Right Achilles tendon'), addDays(date, -2), null, 'achilles', 'right'), addDays(date, -1), 2, say('Raide au réveil, passe en marchant.', 'Stiff on waking, eases off when walking.'));
		saveWeekReview({
			week: addDays(date, -7),
			text: say('Semaine complète : le seuil et la sortie longue sont passés sans forcer, et tu les as bien notés. Tes nuits les plus courtes sont tombées avant les escaliers, là où tes jambes étaient les plus lourdes.', 'A full week: the threshold session and the long run went by without forcing, and you rated them well. Your shortest nights came before the stairs, just where your legs felt heaviest.'),
			adjust: say('Garder le même volume, et une montée de moins si la nuit d’avant est courte.', 'Keep the same volume, with one climb fewer when the night before is short.')
		}, 'Claude');
		const next = addDays(weekStart(date), 12);
		propose(say('Samedi chargé : la sortie longue passe au dimanche.', 'Busy Saturday: the long run moves to Sunday.'), [{ op: 'shift', from: next, to: next, days: 1 }], 'Claude', { adaptedTo: say('Cheville gauche fragile : un jour de plus avant les collines.', 'Fragile left ankle: one more day before the hills.') });
	});
}
