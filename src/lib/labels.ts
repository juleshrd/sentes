import { t, type Message } from './i18n/index.js';
import type { BodyPart, EffortLevel, IssueSide, SessionTag, SymptomCode } from './types.js';

export { blockFigures, countdown, FACT_LABELS, ISSUE_LABELS, PRODUCT_LABELS, sportLabel, typeLabel, typeTone } from './labels-base.js';

export const SYMPTOM_LABELS: Record<SymptomCode, Message> = {
	nausea: 'Nausée', vomiting: 'Vomissements', bloating: 'Ballonnements', stomach_cramps: 'Crampes abdominales',
	reflux: 'Reflux', urgent_toilet: 'Envie pressante d’aller aux toilettes', side_stitch: 'Point de côté', taste_fatigue: 'Fatigue gustative'
};
/** Known codes get their label; older rows and free text stay exactly as written. */
export const symptomLabel = (symptom: string) =>
	Object.hasOwn(SYMPTOM_LABELS, symptom) ? t(SYMPTOM_LABELS[symptom as SymptomCode]) : symptom;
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
