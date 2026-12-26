import { t, type Message } from './i18n/index.js';
import type { BodyPart, EffortLevel, Fact, Issue, IssueSide, Product, SessionTag, SymptomCode } from './types.js';

export { blockFigures, countdown, sportLabel, typeLabel, typeTone } from './labels-base.js';

export const FACT_LABELS: Record<Fact['kind'], Message> = {
	history: 'Blessures passées', equipment: 'Matériel', terrain: 'Terrain', availability: 'Disponibilités',
	preference: 'Goûts', level: 'Niveau', health: 'Santé', life: 'Vie autour'
};
export const PRODUCT_LABELS: Record<Product['kind'], Message> = {
	drink: 'Boisson', gel: 'Gel', bar: 'Barre', fruit: 'Pâte de fruit',
	savoury: 'Salé', electrolytes: 'Électrolytes', other: 'Autre'
};
export const ISSUE_LABELS: Record<Issue['kind'], Message> = {
	pain: 'Douleur', illness: 'Maladie', fatigue: 'Fatigue', other: 'Suivi'
};
export const SYMPTOM_LABELS: Record<SymptomCode, Message> = {
	nausea: 'nausée', vomiting: 'vomissements', bloating: 'ballonnements', stomach_cramps: 'crampes au ventre',
	reflux: 'reflux', urgent_toilet: 'envie pressante', side_stitch: 'point de côté', taste_fatigue: 'lassitude du goût'
};
/** Known codes get their label; older rows and free text stay exactly as written. */
export const symptomLabel = (symptom: string) =>
	Object.hasOwn(SYMPTOM_LABELS, symptom) ? t(SYMPTOM_LABELS[symptom as SymptomCode]) : symptom;
export const BODY_PART_LABELS: Record<BodyPart, Message> = {
	foot: 'Pied', ankle: 'Cheville', achilles: 'Tendon d’Achille', calf: 'Mollet', shin: 'Tibia', knee: 'Genou',
	quad: 'Quadriceps', hamstring: 'Ischio-jambiers', groin: 'Aine', hip: 'Hanche', glute: 'Fessier',
	lower_back: 'Bas du dos', upper_body: 'Haut du corps'
};
export const SIDE_LABELS: Record<IssueSide, Message> = { left: 'côté gauche', right: 'côté droit', both: 'des deux côtés' };
export const EFFORT_LABELS: Record<EffortLevel, Message> = {
	very_easy: 'très facile', easy: 'facile', moderate: 'modéré', hard: 'difficile', very_hard: 'très difficile'
};
export const TAG_LABELS: Record<SessionTag, Message> = {
	legs_fresh: 'Jambes légères', legs_heavy: 'Jambes lourdes', legs_sore: 'Courbatures',
	breath_easy: 'Souffle facile', breath_short: 'Souffle court', heart_high: 'Cardio haut',
	tired: 'Fatigue', hard_to_start: 'Mise en route difficile', too_fast: 'Trop vite',
	held_back: 'Allure retenue', soft_ground: 'Terrain meuble', cut_short: 'Écourtée',
	extended: 'Prolongée', interrupted: 'Interruptions', busy_day: 'Journée chargée'
};
/** What calls for care, and what goes well. The others are only circumstances. */
export const TAG_TONES: Partial<Record<SessionTag, 'effort' | 'rec'>> = {
	legs_heavy: 'effort', legs_sore: 'effort', breath_short: 'effort', heart_high: 'effort', tired: 'effort',
	hard_to_start: 'effort', too_fast: 'effort', cut_short: 'effort',
	legs_fresh: 'rec', breath_easy: 'rec', held_back: 'rec'
};
