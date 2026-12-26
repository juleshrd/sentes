import { t, type Message } from './i18n/index.js';

/** Bodyweight exercises the app can illustrate. Coordinates are those of a 240 × 160 drawing whose floor is at y = 125. */
type Point = [number, number];
export interface Drawing {
	head: Point;
	shoulder: Point;
	hip: Point;
	/** From the hip or the shoulder to the end of the limb: near side first, then far side. */
	legs: Point[][];
	arms: Point[][];
	/** The muscles at work. */
	focus: Point[][];
	props?: string;
	arrows?: string[];
}
/** What a strength session works on, coarse enough to spot what is missing. */
export const MUSCLES = { core: 'Ventre et dos', glutes: 'Fessiers', thighs: 'Cuisses', calves: 'Mollets' } as const satisfies Record<string, Message>;
export type Muscle = keyof typeof MUSCLES;
export interface Exercise { name: Message; muscles: string; works: Muscle[]; cues: Message[]; drawing: Drawing }

const CHAIR = 'M18 52V125M14 92H62M58 92V125';

export const EXERCISES: Exercise[] = [
	{ name: 'Planche', muscles: 'Abdos, tout le tronc', works: ['core'], cues: ['Coudes sous les épaules', 'Corps droit de la tête aux talons', 'Serre fessiers et abdos, respire'],
		drawing: { head: [186, 84], shoulder: [170, 93], hip: [100, 106], legs: [[[65, 112], [32, 118], [28, 124]]], arms: [[[170, 123], [196, 123]]], focus: [[[168, 95], [102, 106]]] } },
	{ name: 'Planche latérale', muscles: 'Obliques, moyen fessier', works: ['core', 'glutes'], cues: ['Coude sous l’épaule', 'Hanches hautes', 'Bras du dessus tendu vers le ciel'],
		drawing: { head: [184, 72], shoulder: [170, 82], hip: [104, 101], legs: [[[68, 111], [34, 119], [30, 124]]], arms: [[[170, 123], [196, 123]], [[172, 55], [174, 28]]], focus: [[[150, 88], [106, 100]]] } },
	{ name: 'Pont fessier sur une jambe', muscles: 'Fessiers, ischios', works: ['glutes'], cues: ['Pousse dans le talon au sol', 'Monte jusqu’à aligner genou, hanche et épaule', 'Bassin à plat, sans rotation'],
		drawing: { head: [34, 112], shoulder: [50, 117], hip: [110, 88], legs: [[[143, 72], [148, 120], [160, 123]], [[138, 62], [168, 42]]], arms: [[[72, 122], [94, 123]]], focus: [[[100, 92], [118, 85]]], arrows: ['M205 118V92'] } },
	{ name: 'Superman', muscles: 'Lombaires, fessiers, dos', works: ['core', 'glutes'], cues: ['Allongé sur le ventre', 'Décolle bras et jambes ensemble, tiens 2 s', 'Regard vers le sol, nuque longue'],
		drawing: { head: [60, 104], shoulder: [76, 115], hip: [122, 118], legs: [[[156, 112], [192, 103], [198, 108]]], arms: [[[51, 110], [25, 102]]], focus: [[[80, 115], [120, 118]]], arrows: ['M40 90L33 82', 'M184 92L192 84'] } },
	{ name: 'Dead bug', muscles: 'Abdos profonds', works: ['core'], cues: ['Dos plaqué au sol tout du long', 'Tends bras et jambe opposés, lentement', 'Reviens, change de côté'],
		drawing: { head: [62, 111], shoulder: [80, 117], hip: [140, 117], legs: [[[174, 108], [208, 102], [212, 96]], [[140, 85], [172, 85]]], arms: [[[57, 108], [33, 103]], [[80, 93], [80, 70]]], focus: [[[86, 117], [134, 117]]], arrows: ['M196 90L214 86', 'M40 94L26 92'] } },
	{ name: 'Squat', muscles: 'Quadriceps, fessiers', works: ['thighs', 'glutes'], cues: ['Pieds largeur de bassin', 'Descends comme pour t’asseoir, talons au sol', 'Genoux dans l’axe des pieds'],
		drawing: { head: [126, 34], shoulder: [118, 48], hip: [100, 90], legs: [[[145, 92], [128, 122], [142, 124]]], arms: [[[140, 58], [166, 60]]], focus: [[[104, 90], [141, 92]]], arrows: ['M70 60V98', 'M60 98V60'] } },
	{ name: 'Fentes', muscles: 'Quadriceps, fessiers, équilibre', works: ['thighs', 'glutes'], cues: ['Un grand pas, buste droit', 'Le genou arrière frôle le sol', 'Pousse dans le talon avant pour revenir'],
		drawing: { head: [110, 24], shoulder: [110, 38], hip: [110, 82], legs: [[[148, 84], [148, 120], [162, 124]], [[94, 116], [64, 112], [56, 123]]], arms: [[[106, 60], [104, 82]]], focus: [[[114, 82], [144, 84]]] } },
	{ name: 'Montée sur marche', muscles: 'Quadriceps, fessiers', works: ['thighs', 'glutes'], cues: ['Marche d’escalier, ou chaise calée contre un mur', 'Pousse seulement sur la jambe du haut', 'Redescends lentement'],
		drawing: { props: 'M128 125V95H210V125', head: [124, 11], shoulder: [122, 24], hip: [118, 62], legs: [[[145, 70], [150, 95], [164, 95]], [[108, 95], [98, 122], [110, 124]]], arms: [[[128, 45], [140, 58]]], focus: [[[121, 63], [143, 70]]], arrows: ['M225 105V60'] } },
	{ name: 'Squat bulgare', muscles: 'Quadriceps, fessiers, équilibre', works: ['thighs', 'glutes'], cues: ['Pied arrière sur une chaise calée ou le canapé', 'Descends droit, le poids sur la jambe avant', 'Va lentement'],
		drawing: { props: CHAIR, head: [113, 25], shoulder: [112, 38], hip: [110, 80], legs: [[[146, 88], [146, 122], [160, 124]], [[88, 112], [52, 90]]], arms: [[[108, 60], [106, 80]]], focus: [[[113, 81], [143, 88]]], arrows: ['M185 60V100'] } },
	{ name: 'Mollets excentriques', muscles: 'Mollets, tendon d’Achille', works: ['calves'], cues: ['Avant du pied sur une marche, une main au mur', 'Monte sur deux pieds, descends sur un en 3 s', 'Talon sous le niveau de la marche'],
		drawing: { props: 'M40 125V100H148V125M206 -20V125', head: [160, -8], shoulder: [160, 4], hip: [161, 40], legs: [[[163, 70], [161, 99], [146, 100]]], arms: [[[180, 18], [203, 20]]], focus: [[[162, 74], [161, 96]]], arrows: ['M192 96V122'] } },
	{ name: 'Chaise contre le mur', muscles: 'Quadriceps', works: ['thighs'], cues: ['Dos plaqué au mur', 'Cuisses parallèles au sol', 'Genoux au-dessus des chevilles'],
		drawing: { props: 'M43 -20V125', head: [54, 26], shoulder: [52, 40], hip: [52, 82], legs: [[[94, 82], [94, 122], [108, 124]]], arms: [[[62, 62], [82, 68]]], focus: [[[56, 82], [90, 82]]] } },
	{ name: 'Squat sauté', muscles: 'Quadriceps, fessiers, explosivité', works: ['thighs', 'glutes'], cues: ['Descends en squat, saute haut', 'Atterris sans bruit, genoux souples', 'Amortis jusqu’au squat suivant'],
		drawing: { head: [118, 5], shoulder: [118, 18], hip: [120, 58], legs: [[[126, 80], [120, 102], [132, 104]]], arms: [[[125, 0], [131, -18]]], focus: [[[122, 60], [125, 78]]], arrows: ['M80 110V40'] } },
	{ name: 'Montée explosive', muscles: 'Fessiers, mollets, poussée', works: ['glutes', 'calves'], cues: ['Pied entier sur la marche', 'Pousse fort, monte l’autre genou haut', 'Redescends en contrôle, sans sauter'],
		drawing: { props: 'M90 125V95H200V125', head: [130, 1], shoulder: [128, 14], hip: [130, 52], legs: [[[132, 74], [130, 94], [144, 95]], [[154, 46], [158, 70], [168, 72]]], arms: [[[146, 24], [156, 12]], [[116, 30], [108, 44]]], focus: [[[131, 54], [132, 72]]], arrows: ['M218 110V40'] } },
	{ name: 'Bonds alternés', muscles: 'Mollets, fessiers, foulée', works: ['calves', 'glutes'], cues: ['Dehors, sur l’herbe ou une piste', 'Foulée bondissante, genou avant haut', 'Poussée forte derrière'],
		drawing: { head: [134, 8], shoulder: [130, 20], hip: [120, 60], legs: [[[150, 55], [154, 86], [166, 88]], [[100, 84], [80, 104], [70, 108]]], arms: [[[148, 32], [160, 20]], [[112, 36], [100, 50]]], focus: [[[123, 59], [147, 56]], [[98, 86], [82, 102]]] } }
];

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** The illustrated exercise a name refers to, in French or in the language of the app: the longest known name it starts with. */
export const findExercise = (name: string): Exercise | undefined =>
	EXERCISES.filter((e) => [e.name, t(e.name)].some((known) => plain(name).startsWith(plain(known)))).sort((a, b) => b.name.length - a.name.length)[0];
