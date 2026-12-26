import { exact, metres } from './format.js';
import { locale, t, tn, type Message } from './i18n/index.js';
import type { Block, BodyPart, EffortLevel, Fact, Issue, IssueSide, Product, SessionTag, SessionType, SymptomCode } from './types.js';

const TYPES: Record<SessionType, [Message, '' | 'rec' | 'sleep' | 'effort']> = {
	Repos: ['Repos', ''],
	Récup: ['Récupération', 'rec'],
	Renfo: ['Renforcement', 'sleep'],
	EF: ['Endurance', 'rec'],
	Qualité: ['Qualité', 'effort'],
	Escaliers: ['Escaliers', 'effort'],
	'Sortie longue': ['Sortie longue', 'rec'],
	Course: ['Course', 'effort']
};
export const typeLabel = (type: SessionType) => t(TYPES[type][0]);
export const typeTone = (type: SessionType) => TYPES[type][1];

const SPORTS: [RegExp, Message][] = [
	[/treadmill|indoor_running/, 'Course sur tapis'], [/trail/, 'Trail'], [/running|run$/, 'Course à pied'],
	[/strength/, 'Renforcement'], [/yoga/, 'Yoga'], [/pilates/, 'Pilates'], [/stair/, 'Escaliers'],
	[/hiking/, 'Randonnée'], [/walking/, 'Marche'], [/swimming/, 'Natation'], [/cycling|biking/, 'Vélo'], [/rowing/, 'Rameur'], [/elliptical/, 'Elliptique']
];
/** From a Garmin sport key. Undefined for a sport we have no word for. */
export const sportLabel = (sport: string) => {
	const label = SPORTS.find(([known]) => known.test(sport))?.[1];
	return label && t(label);
};

export const FACT_LABELS: Record<Fact['kind'], Message> = {
	history: 'Blessures passées', equipment: 'Matériel', terrain: 'Terrain', availability: 'Disponibilités',
	preference: 'Goûts', level: 'Niveau', health: 'Santé', life: 'Vie autour'
};
export const PRODUCT_LABELS: Record<Product['kind'], Message> = {
	drink: 'Boisson', gel: 'Gel', bar: 'Barre', fruit: 'Pâte de fruit',
	savoury: 'Salé', electrolytes: 'Électrolytes', other: 'Autre'
};
export const SYMPTOM_LABELS: Record<SymptomCode, Message> = {
	nausea: 'Nausée', vomiting: 'Vomissements', bloating: 'Ballonnements', stomach_cramps: 'Crampes abdominales',
	reflux: 'Reflux', urgent_toilet: 'Envie pressante d’aller aux toilettes', side_stitch: 'Point de côté', taste_fatigue: 'Fatigue gustative'
};
/** Known codes get their label; older rows and free text stay exactly as written. */
export const symptomLabel = (symptom: string) =>
	Object.hasOwn(SYMPTOM_LABELS, symptom) ? t(SYMPTOM_LABELS[symptom as SymptomCode]) : symptom;
export const ISSUE_LABELS: Record<Issue['kind'], Message> = {
	pain: 'Douleur', illness: 'Maladie', fatigue: 'Fatigue', other: 'Suivi'
};
export const BODY_PART_LABELS: Record<BodyPart, Message> = {
	foot: 'Pied', ankle: 'Cheville', achilles: 'Tendon d’Achille', calf: 'Mollet', shin: 'Tibia', knee: 'Genou',
	quad: 'Quadriceps', hamstring: 'Ischio-jambiers', groin: 'Aine', hip: 'Hanche', glute: 'Fessier',
	lower_back: 'Bas du dos', upper_body: 'Haut du corps'
};
export const SIDE_LABELS: Record<IssueSide, Message> = { left: 'Gauche', right: 'Droit', both: 'Des deux côtés' };
export const EFFORT_LABELS: Record<EffortLevel, Message> = {
	very_easy: 'Très facile', easy: 'Facile', moderate: 'Modéré', hard: 'Difficile', very_hard: 'Très difficile'
};
export const TAG_LABELS: Record<SessionTag, Message> = {
	legs_fresh: 'Jambes légères', legs_heavy: 'Jambes lourdes', legs_sore: 'Courbatures',
	breath_easy: 'Souffle facile', breath_short: 'Essoufflé', heart_high: 'Cœur haut',
	tired: 'Fatigué', hard_to_start: 'Difficile à démarrer', too_fast: 'Parti trop vite',
	held_back: 'Su retenue', soft_ground: 'Terrain meuble', cut_short: 'Ecourtée',
	extended: 'Prolongée', interrupted: 'Interruptions', busy_day: 'Journée chargée'
};

/** `3 × 6 min, récup 2 min, seuil` */
export function blockFigures(b: Block): string {
	const n = (v: number) => exact(Math.round(v * 100) / 100);
	const length = (m: number) => (m < 1 ? `${Math.round(m * 60)} s` : m % 1 ? `${Math.floor(m)} min ${String(Math.round((m % 1) * 60)).padStart(2, '0')}` : `${n(m)} min`);
	const times = (reps: number) =>
		b.kind === 'climbs' ? tn(reps, '{n} montée', '{n} montées') : b.kind === 'strength' ? tn(reps, '{n} tour', '{n} tours') : t('{n} fois', { n: reps });
	const each = b.metres ? metres(b.metres) : b.minutes ? length(b.minutes) : '';
	const work = b.reps && b.reps > 1 ? (each ? `${b.reps} × ${each}` : times(b.reps)) : each || (b.reps ? times(b.reps) : '');
	return [work, b.pace ? `${b.pace} /km` : '', b.rest_min ? t('récup {time}', { time: length(b.rest_min) }) : '', b.intensity ?? ''].filter(Boolean).join(', ');
}

/** How long until a race: `J−12`. */
export const countdown = (days: number) => (days === 0 ? t('Jour J') : tn(days, 'J−1', 'J−{n}'));
