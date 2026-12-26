import type { Surface } from './terrain.js';
import { locale, region, t, type Message } from './i18n/index.js';

export const ASSISTANTS = {
	claude: {
		name: 'Claude',
		connector: 'https://claude.ai/customize/connectors',
		steps: ['Ouvre les connecteurs de Claude, sur le web ou l’ordinateur.', 'Touche « + », puis « Ajouter un connecteur personnalisé ».', 'Colle l’adresse ci-dessous, puis connecte-toi à Sentes et accepte.'],
		note: 'Marche avec toutes les formules. La formule gratuite accepte un seul connecteur personnalisé.',
		skills: 'Claude te proposera d’enregistrer chaque méthode. Sinon, télécharge les fichiers et ajoute-les dans Personnaliser, Skills.',
		tasks: 'https://claude.ai/scheduled-task',
		morning: 'Inclus dans les formules payantes de Claude. La tâche tourne même ordinateur éteint. Si un outil de Sentes est réglé sur « Always ask », elle peut attendre ta réponse : autorise d’avance la lecture et log_day.'
	},
	chatgpt: {
		name: 'ChatGPT',
		connector: 'https://chatgpt.com/plugins',
		steps: ['Ouvre les plugins de ChatGPT, dans un navigateur.', 'Touche « + », puis « Add custom MCP server ».', 'Colle l’adresse ci-dessous et choisis OAuth, puis connecte-toi à Sentes et accepte.'],
		note: 'OpenAI le documente pour les formules Business, Enterprise et Edu. Pour Plus et Pro, ce n’est pas garanti.',
		skills: 'Dans les plugins de ChatGPT, onglet Skills, ajoute les fichiers ci-dessous si ta formule le permet.',
		tasks: 'https://chatgpt.com',
		morning: 'Le nombre de tâches dépend de ta formule. OpenAI ne garantit pas qu’une tâche puisse écrire dans un connecteur personnalisé : lance un essai avec « Run now », dans Scheduled.'
	},
	mistral: {
		name: 'Mistral',
		connector: 'https://chat.mistral.ai',
		steps: ['Ouvre les connecteurs de Mistral.', 'Ajoute un connecteur MCP personnalisé.', 'Colle l’adresse ci-dessous, puis connecte-toi à Sentes et accepte.'],
		note: 'Mistral détecte seul la connexion sécurisée.',
		skills: 'Mistral peut te proposer d’enregistrer chaque méthode. Sinon, crée-les dans Context, Skills, avec les fichiers ci-dessous.',
		tasks: 'https://chat.mistral.ai',
		morning: 'Fonction encore en préversion chez Mistral. Avant le premier matin, ouvre Connectors, My Connectors, Sentes, Functions, et active « Always allow » pour les outils de lecture et log_day.'
	}
} as const satisfies Record<string, { name: string; connector: string; steps: Message[]; note: Message; skills: Message; tasks: string; morning: Message }>;
export type AssistantKey = keyof typeof ASSISTANTS;

export const RUNS = {
	road: { label: 'Sur route', coach: 'Tu es mon coach de course à pied. Je cours surtout sur route.' },
	trail: { label: 'En trail', coach: 'Tu es mon coach de trail. Je cours surtout en trail.' },
	both: { label: 'Les deux', coach: 'Tu es mon coach de course à pied et de trail. Je cours sur route et en trail.' }
} as const satisfies Record<Surface, { label: Message; coach: Message }>;

export const SITUATIONS = {
	race: { label: 'J’ai une course', ask: 'J’ai une course en vue : [nom, date et distance, ou un lien]. Enregistre-la, puis construis-moi un plan jusqu’au jour J.' },
	search: { label: 'Je cherche un objectif', ask: 'Je n’ai pas encore de course. Regarde ce que je fais aujourd’hui et propose-moi deux ou trois objectifs réalistes, puis un plan.' },
	progress: { label: 'Je veux juste progresser', ask: 'Je n’ai pas de course et ce n’est pas le sujet. Construis-moi un bloc de 6 à 8 semaines pour progresser régulièrement.' },
	existing: { label: 'J’ai déjà un plan', ask: 'J’ai déjà un plan et des habitudes. Je te les donne juste après : reprends-les sans rien inventer, structure chaque séance en blocs et montre-moi le résultat avant d’enregistrer.' }
} as const satisfies Record<string, { label: Message; ask: Message }>;
export type SituationKey = keyof typeof SITUATIONS;

const SKILLS = ['sentes-demarrage', 'sentes-matin', 'sentes-seance', 'sentes-coach', 'sentes-renfo', 'sentes-nutrition', 'sentes-course'];

export const firstMessage = (situation: SituationKey, surface: Surface | null) => `${t(surface ? RUNS[surface].coach : 'Tu es mon coach de course à pied et de trail.')} ${t('Mes données et mon plan sont dans mon app Sentes, à laquelle tu es connecté.')}

1. ${t('Lis la méthode « sentes-demarrage » avec l’outil read_skill et suis-la.')}
2. ${t('Si tu sais enregistrer des skills, propose-moi d’installer ceux de Sentes, sans rien changer à leur texte : {names}.', { names: new Intl.ListFormat(region()).format(SKILLS) })}
3. ${t(SITUATIONS[situation].ask)}

${t('Pose-moi tes questions une ou deux à la fois, et ne change jamais mon plan sans mon accord.')}`;

/** Asks for the daily task. The method itself is read from Sentes at each run, so it can improve without touching the task. */
export const morningMessage = (time: string) => `${t('Crée une tâche planifiée « Point du matin Sentes », tous les jours à {time}, à mon heure locale, avec le connecteur Sentes. Si j’en ai déjà une, ajuste-la au lieu d’en créer une seconde. Montre-moi le nom, l’heure et la consigne avant de l’activer, puis propose-moi un essai.', { time: locale() === 'fr' ? time.replace(':', ' h ') : time })}

${t('La consigne, à garder telle quelle :')}
${t('« {text} »', { text: t('Fais mon point du matin. Lis la méthode sentes-matin avec l’outil read_skill de Sentes et suis-la. Personne ne répondra pendant l’exécution. Ta seule écriture est le mot du matin, et le bilan de la semaine le lundi, avec log_day. Ne change pas mon plan et n’invente aucun ressenti.') })}

${t('Si tu ne peux pas créer de tâche planifiée, dis-le-moi simplement.')}`;

export const MORNING_ASK: Message = 'Fais mon point du matin';

export const HABITS: Message[] = ['Je fais quoi aujourd’hui ?', 'J’ai fait ma séance, 8/10, bonnes jambes.', 'J’ai une course le 12 juin, 42 km.', 'Je ne suis pas à 100 % cette semaine.', 'Voici une photo du gel que j’ai acheté.', 'J’ai eu mal au genou droit il y a cinq ans.'];
