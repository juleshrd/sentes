import { addDays, weekStart } from '../../dates.js';
import { clock, duration, exact, num, percent } from '../../format.js';
import { t, tn, type Message } from '../../i18n/index.js';
import type { Fact, FactKind } from '../../rewards.js';
import { isEasyType } from '../effort.js';
import { GUT_OK } from '../nutrition.js';
import type { Best } from '../recording.js';
import { isDone, type Entry } from './entry.js';

const MAX_FACTS = 3;
/** Beyond this, it is no longer the plan: its records are not celebrated. */
const OVERSHOOT = 1.3;
const SUMMITS: { name: Message; of: Message; height: number }[] = [
	{ name: 'Mont Ventoux', of: 'du mont Ventoux', height: 1910 },
	{ name: 'Canigou', of: 'du Canigou', height: 2785 },
	{ name: 'Mont Blanc', of: 'du mont Blanc', height: 4806 },
	{ name: 'Kilimandjaro', of: 'du Kilimandjaro', height: 5895 },
	{ name: 'Everest', of: 'de l’Everest', height: 8849 }
];

const sum = (values: (number | null)[]) => values.reduce<number>((a, b) => a + (b ?? 0), 0);
const mean = (values: number[]) => sum(values) / values.length;
const time = (minutes: number) => duration(minutes * 60);
const known = (values: (number | null)[]) => values.filter((v) => v !== null);

const RECORDS: [metres: string, title: Message][] = [
	['42195', 'Ton marathon le plus rapide'], ['21097.5', 'Ton semi le plus rapide'], ['10000', 'Ton 10 km le plus rapide'], ['5000', 'Ton 5 km le plus rapide'], ['1000', 'Ton kilomètre le plus rapide']
];
/** The longest distance covered faster than ever, on a session meant to be hard. */
function record(best: Best, before: Entry[]): Fact | null {
	for (const [metres, title] of RECORDS) {
		const now = best[metres]?.[0];
		const past = before.flatMap((e) => e.best?.[metres]?.[0] ?? []);
		if (!now || !past.length || now >= Math.min(...past)) continue;
		return { kind: 'record', value: clock(now), title: t(title), detail: t('Le précédent était de {time}.', { time: clock(Math.min(...past)) }) };
	}
	return null;
}

/** Heartbeats per flat-equivalent kilometre: 100 m of climb is worth about 1 km. */
function beatsPerKm(e: Entry): number | null {
	if (!e.km || !e.hr || !e.minutes || e.indoor || e.km < 3) return null;
	return (e.minutes * e.hr) / (e.km + (e.gain_m ?? 0) / 100);
}

/** The summit whose height was passed between two cumulated climbs, if any. */
export function summitPassed(before: number, after: number): string | null {
	const everest = SUMMITS.at(-1)!.height;
	const times = Math.floor(after / everest);
	if (times >= 2 && times > Math.floor(before / everest)) return t('{n} fois l’Everest', { n: times });
	const passed = SUMMITS.filter((s) => before < s.height && after >= s.height).at(-1);
	return passed ? t(passed.name) : null;
}

const withinPlan = (e: Entry) =>
	e.type !== null && e.minutes !== null && e.planned_min !== null && e.minutes <= e.planned_min * OVERSHOOT;

/** Strength work has no distance and no record to beat: being regular is what counts. */
function strengthFacts(entry: Entry, before: Entry[]): Fact[] {
	const sessions = [...before.filter((e) => e.strength), entry];
	const weeks = new Set(sessions.map((e) => weekStart(e.date)));
	const start = weekStart(entry.date);
	const facts: Fact[] = [];
	let inARow = 0;
	while (weeks.has(addDays(start, -7 * inARow))) inARow++;
	if (inARow >= 2) {
		facts.push({ kind: 'strength-weeks', value: t('{n} semaines', { n: inARow }), title: t('De renfo sans interruption'), detail: t('La régularité compte plus que la durée.') });
	}
	const thisWeek = sessions.filter((e) => e.date >= start).length;
	facts.push({
		kind: 'strength',
		value: time(sum(sessions.map((e) => e.minutes))),
		title: t('De renfo depuis le départ'),
		detail: tn(sessions.length, '{n} séance, dont {week} cette semaine.', '{n} séances, dont {week} cette semaine.', { week: thisWeek })
	});
	return facts;
}

function runFacts(entry: Entry, before: Entry[]): Fact[] {
	const facts: Fact[] = [];
	const runs = before.filter((e) => !e.strength);
	const sameType = runs.filter((e) => e.type === entry.type);
	const gain = entry.gain_m ?? 0;
	const climbedBefore = sum(runs.map((e) => e.gain_m));
	const climbed = climbedBefore + gain;
	const summit = summitPassed(climbedBefore, climbed);

	const fastest = entry.best && withinPlan(entry) && record(entry.best, runs);
	if (fastest) facts.push(fastest);
	const fuel = entry.fuel;
	if (fuel?.planned_gh && fuel.gh !== null && fuel.gh >= fuel.planned_gh && fuel.gut !== null && fuel.gut >= GUT_OK && !fuel.symptoms?.length) {
		facts.push({
			kind: 'fuel',
			value: `${num(fuel.planned_gh)} g/h`,
			title: t('Palier nutrition validé'),
			detail: t(fuel.symptoms ? 'Ventre à {gut}/10, aucun symptôme.' : 'Ventre à {gut}/10.', { gut: exact(fuel.gut) })
		});
	}
	if (summit) {
		facts.push({ kind: 'summit', value: `${num(climbed)} m`, title: summit, detail: t('Ton D+ cumulé vient de dépasser cette hauteur.') });
	}
	if (withinPlan(entry) && runs.length >= 3) {
		const longest = Math.max(...runs.map((e) => e.minutes ?? 0));
		if (entry.minutes! > longest) {
			facts.push({ kind: 'longest', value: time(entry.minutes!), title: t('Ta plus longue sortie du plan'), detail: t('Le précédent record était de {time}.', { time: time(longest) }) });
		}
	}

	const { easy } = entry;
	if (easy) {
		const recent = known(sameType.map((e) => e.easy?.hr ?? null)).slice(-4);
		const lower = recent.length >= 3 ? Math.round(mean(recent)) - easy.hr : 0;
		const compared = () => t('Contre {hr} bpm en moyenne sur tes {n} dernières séances de ce type.', { hr: Math.round(mean(recent)), n: recent.length });
		if (!easy.over) {
			facts.push({ kind: 'easy', value: `${easy.hr} bpm`, title: t('De moyenne, vraiment facile'), detail: lower >= 3 ? compared() : t('Ton repère facile : {n} bpm.', { n: easy.cap }) });
		} else if (lower >= 5) facts.push({ kind: 'easier', value: `${easy.hr} bpm`, title: t('De moyenne, plus facile'), detail: compared() });
	}

	if (withinPlan(entry) && gain >= 50) {
		const climbs = runs.filter((e) => e.date >= addDays(entry.date, -30)).map((e) => e.gain_m ?? 0);
		const steeper = climbs.filter((c) => c >= gain).length;
		if (climbs.length >= 3 && steeper === 0) {
			facts.push({ kind: 'climb', value: `${num(gain)} m`, title: t('Ton plus gros D+ du mois'), detail: t('Tu étais à {n} m au mieux sur 30 jours.', { n: num(Math.max(...climbs)) }) });
		} else if (climbs.length >= 8 && steeper <= 2) {
			facts.push({ kind: 'climb', value: `${num(gain)} m`, title: t(steeper === 1 ? 'Ton 2e plus gros D+ du mois' : 'Ton 3e plus gros D+ du mois'), detail: t('Sur {n} sorties en 30 jours.', { n: climbs.length + 1 }) });
		}
	}

	const cost = beatsPerKm(entry);
	const costs = known(sameType.map(beatsPerKm)).slice(-5);
	if (entry.type && isEasyType(entry.type) && cost !== null && costs.length >= 3) {
		const saved = Math.round((1 - cost / mean(costs)) * 100);
		if (saved >= 3) {
			facts.push({ kind: 'efficiency', value: `−${percent(saved)}`, title: t('De battements par km'), detail: t('Relief pris en compte, par rapport à tes {n} dernières du même type.', { n: costs.length }) });
		}
	}

	const kmBefore = sum(runs.map((e) => e.km));
	const hundreds = Math.floor((kmBefore + (entry.km ?? 0)) / 100);
	if (hundreds > Math.floor(kmBefore / 100)) {
		facts.push({ kind: 'distance', value: `${num(hundreds * 100)} km`, title: t('Cumulés depuis le départ'), detail: t('En {n} sorties.', { n: runs.length + 1 }) });
	}
	const ahead = SUMMITS.find((s) => s.height > climbed);
	if (gain && ahead && !summit) {
		facts.push({ kind: 'ascent', value: `${num(climbed)} m`, title: t('D+ cumulé'), detail: t('{share} de la hauteur {summit}.', { share: percent(Math.round((climbed / ahead.height) * 100)), summit: t(ahead.of) }) });
	}
	return facts;
}

function onPlan(entry: Entry): Fact[] {
	const { minutes, planned_min: planned } = entry;
	if (minutes === null || !planned || Math.abs(minutes - planned) > planned * 0.1) return [];
	return [{ kind: 'on-plan', value: time(minutes), title: t('Pile dans le plan'), detail: t('{time} au programme.', { time: time(planned) }) }];
}

const RANK: FactKind[] = [
	'record', 'fuel', 'summit', 'longest', 'strength-weeks', 'easy', 'easier', 'climb', 'efficiency', 'distance',
	'on-plan', 'strength', 'ascent', 'count'
];
/** Always worth saying, even twice in a row. */
const RARE: FactKind[] = ['record', 'fuel', 'summit', 'longest', 'distance'];

/**
 * Up to three true things about a session, the most remarkable first. Kinds shown last time go
 * to the back, so the screen changes from one session to the next without any randomness.
 */
export function pickFacts(entry: Entry, earlier: Entry[], lastKinds: FactKind[] = []): Fact[] {
	const before = earlier.filter(isDone);
	const count = before.length + 1;
	const facts: Fact[] = [
		...(entry.strength ? strengthFacts(entry, before) : runFacts(entry, before)),
		...onPlan(entry),
		{
			kind: 'count',
			value: num(count),
			title: count > 1 ? t('Séances depuis le départ') : t('Séance faite, c’est parti'),
			detail: t('{n} km courus au total.', { n: num(sum([...before, entry].map((e) => e.km)), 1) })
		}
	];
	const place = (f: Fact) =>
		RANK.indexOf(f.kind) + (lastKinds.includes(f.kind) && !RARE.includes(f.kind) ? RANK.length : 0);
	return facts.sort((a, b) => place(a) - place(b)).slice(0, MAX_FACTS);
}

export function pickTip(entry: Entry): string | null {
	if (entry.type === 'EF' && entry.easy?.over) {
		const { hr, cap, agreed } = entry.easy;
		// Nobody checked the watch's limit with the runner: it is no reason to slow down.
		return agreed
			? t('{hr} bpm de moyenne, pour un plafond facile à {cap}. La prochaine, ralentis.', { hr, cap })
			: t('{hr} bpm de moyenne, au-dessus de la zone 2 de ta montre ({cap}). Tu parlais sans effort ? Garde ton allure et choisis ton plafond avec ton assistant.', { hr, cap });
	}
	if (entry.minutes !== null && entry.planned_min && entry.minutes > entry.planned_min * OVERSHOOT) {
		return t('La séance a dépassé la durée prévue ({time}). Garde de la marge pour la suite de la semaine.', { time: time(entry.planned_min) });
	}
	return null;
}
