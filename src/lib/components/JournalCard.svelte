<script lang="ts">
	import { t } from '#lib/i18n/index.js';
	import { capitalize, weekdayDay } from '#lib/dates.js';
	import { findExercise } from '#lib/exercises.js';
	import { duration, exact, num } from '#lib/format.js';
	import type { Filter, JournalEntry } from '#lib/journal.js';
	import Figure from './Figure.svelte';
	import Icon, { type IconName } from './Icon.svelte';
	let { entry: e }: { entry: JournalEntry } = $props();

	/** First match wins, from the most telling to the most general. */
	const LOOKS: [Filter, IconName, string][] = [
		['competitions', 'flag', 'effort'], ['renfo', 'strength', 'sleep'], ['tapis', 'treadmill', 'rec'], ['escaliers', 'stairs', 'effort'],
		['marche', 'race', 'food'], ['natation', 'swim', 'sleep'], ['velo', 'bike', 'food'], ['autres', 'form', 'rec'], ['course-a-pied', 'run', 'rec']
	];
	const [, icon, tone] = $derived(LOOKS.find(([filter]) => e.filters.includes(filter)) ?? LOOKS.at(-1)!);
	const raced = $derived(e.filters.includes('competitions'));
	const exercise = $derived(e.exercise ? findExercise(e.exercise) : undefined);
	const distance = $derived(e.distance_m ? (e.filters.includes('natation') ? `${num(e.distance_m)} m` : `${num(e.distance_m / 1000, 1)} km`) : null);
	const time = $derived(e.seconds ? duration(e.seconds) : null);
	const figure = $derived(distance ?? time ?? e.count);
	const details = $derived([
		capitalize(weekdayDay(e.date)), distance ? time : null, e.gain_m ? t('{n} m D+', { n: num(e.gain_m) }).replaceAll(' ', '\u00a0') : null, figure === e.count ? null : e.count, e.place
	].filter(Boolean).join(', '));
</script>

<a href={e.href}>
	<span class={['shape', e.path ? null : tone]} aria-hidden="true">
		{#if e.path}<svg viewBox="0 0 160 110"><path d={e.path} /></svg>
		{:else if exercise}<Figure {exercise} />
		{:else}<Icon name={icon} size={46} />{#if e.waiting}<span class="small">{t('Trace en attente')}</span>{/if}{/if}
		{#if raced}<span class="flag"><Icon name="flag" size={15} /></span>{/if}
	</span>
	<span class="text">
		<span class="title">{e.title}</span>
		<span class="line"><span class="figure">{figure ?? t('Faite')}</span>{#if e.rating !== null}<span class="mark" aria-label={t('Ressenti {score} sur 10', { score: exact(e.rating) })}>{exact(e.rating)}<small>/10</small></span>{/if}</span>
		<span class="small muted">{details}</span>
	</span>
</a>

<style>
	a { display: flex; flex-direction: column; min-width: 0; padding: 8px; border-radius: 16px; background: var(--card); box-shadow: var(--surface); text-decoration: none; transition: transform 0.15s, box-shadow 0.15s; }
	a:active { transform: scale(0.97); }
	@media (hover: hover) { a:hover { box-shadow: 0 0 0 1.5px var(--field); } }
	@media (prefers-reduced-motion: reduce) { a { transition: none; } a:active { transform: none; } }
	.shape { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; aspect-ratio: 160 / 110; border-radius: 10px; background: var(--cs, var(--soft)); color: var(--c); overflow: hidden; }
	.shape > svg { width: 100%; height: 100%; }
	.shape > svg path { fill: none; stroke: var(--accent); stroke-width: 2.2; stroke-linejoin: round; stroke-linecap: round; }
	.shape.sleep { --line: color-mix(in srgb, var(--sleep) 25%, transparent); }
	.flag { position: absolute; top: 8px; right: 8px; display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; background: var(--effort); color: var(--card); }
	.text { display: flex; flex-direction: column; flex: 1; gap: 2px; padding: 10px 6px 6px; }
	.line { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
	.title { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; line-height: 1.3; font-size: 15px; font-weight: 560; }
	small { font-size: inherit; font-weight: 500; }
	.figure { font-size: 17px; font-weight: 650; letter-spacing: -0.03em; white-space: nowrap; }
	.mark { flex: none; min-width: 26px; padding: 1px 6px; border-radius: 7px; background: var(--rec-soft); color: var(--rec); font-size: 13px; font-weight: 650; text-align: center; }
</style>
