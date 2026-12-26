<script lang="ts">
	import { capitalize, longDate, shortDate } from '#lib/dates.js';
	import { duration, num } from '#lib/format.js';
	import { gridFor } from '#lib/history.js';
	import { t, tn } from '#lib/i18n/index.js';
	import type { fitness } from '#lib/server/fitness.js';
	import HistoryChart from '../HistoryChart.svelte';
	import Legend from '../Legend.svelte';
	import LinkRow from '../LinkRow.svelte';
	import Reading from '../Reading.svelte';

	/** Twelve weeks of running in kilometres, hours or climb, then the last four weeks against the four before. */
	let { training }: { training: ReturnType<typeof fitness>['training'] } = $props();
	type Unit = 'km' | 'min' | 'gain';
	const UNITS: { key: Unit; label: string }[] = [{ key: 'km', label: t('Km') }, { key: 'min', label: t('Heures') }, { key: 'gain', label: capitalize(t('D+')) }];
	let unit = $state<Unit>('km');
	let selected = $derived.by<number | null>(() => { void unit; return null; });

	const hours = $derived(unit === 'min');
	const ahead = $derived(hours ? training.ahead : []);
	const weeks = $derived(training.weeks.slice(hours && ahead.length ? -8 : 0));
	const bars = $derived([
		...weeks.map((w, i) => ({ start: w.start, value: w[unit], longest: w.longest_km, planned: hours && i === weeks.length - 1 ? training.left_min : 0, past: true })),
		...ahead.map((w) => ({ start: w.start, value: 0, longest: 0, planned: w.min, past: false }))
	]);
	const scale = $derived(hours ? 60 : 1);
	const grid = $derived(gridFor(Math.max(...bars.map((b) => b.value + b.planned)) / scale, { km: 15, min: 3, gain: 150 }[unit]));
	const show = (n: number) => (hours ? duration(n * 60) : num(n, unit === 'km' ? 1 : 0));
	const suffix = $derived({ km: 'km', min: '', gain: 'm' }[unit]);
	const withUnit = (n: number) => [show(n), suffix].filter(Boolean).join(' ');
	const now = $derived(bars[weeks.length - 1]);
	const bar = $derived(selected === null ? now : bars[selected]);
	const mean = $derived(training.mean[unit]);
	/** Next week, when it tops every week shown. */
	const peak = $derived(ahead.length && ahead[0].min > Math.max(...training.weeks.map((w) => w.min)) ? ahead[0] : null);
	const label = (start: string) => t('Semaine du {date}', { date: shortDate(start) });
	const describe = (i: number) => `${label(bars[i].start)}, ${bars[i].past ? withUnit(bars[i].value) : t('{time} prévues', { time: show(bars[i].planned) })}`;
	const rows = $derived.by(() => {
		const { now, before } = training;
		const line = (name: string, value: (v: typeof now) => string) => ({ name, now: value(now), before: before && value(before) });
		return [
			line(t('Distance'), (v) => `${num(v.km)} km`), line(t('Temps, renfo compris'), (v) => duration(v.min * 60)), line(capitalize(t('D+')), (v) => `${num(v.gain)} m`),
			line(t('Sorties'), (v) => num(v.runs)), line(t('La plus longue'), (v) => (v.longest_min ? duration(v.longest_min * 60) : '–'))
		];
	});
	const more = (i: number) => {
		const minutes = training.long_runs[i].min - (i ? training.long_runs[i - 1].min : training.now.longest_min);
		return minutes > 0 ? t(i ? '{time} de plus que la précédente' : '{time} de plus que ta plus longue en 4 semaines', { time: duration(minutes * 60) })
			: i ? t('Pas plus longue que la précédente') : t('Tu as déjà fait aussi long ces 4 semaines');
	};
</script>

<section class="card">
	<h2 class="wide-only">{t('Kilomètres')}</h2>
	<div class="units" role="group" aria-label={t('Unité')}>
		{#each UNITS as u (u.key)}<button type="button" aria-pressed={unit === u.key} onclick={() => (unit = u.key)}>{u.label}</button>{/each}
	</div>
	<Reading label={bar === now ? t('Cette semaine') : label(bar.start)} value={show(bar.past ? bar.value : bar.planned)} unit={suffix}>
		{#if !bar.past}{t('Prévu dans ton plan')}
		{:else if bar.planned}{t('Encore {time} prévues', { time: show(bar.planned) })}
		{:else if mean !== null}{t('Ta moyenne : {n} par semaine', { n: unit === 'km' ? `${num(mean)} km` : withUnit(mean) })}{/if}
		{#if hours && bar === now && peak}<br />{t('La semaine prochaine : {time}, ta plus grosse depuis 12 semaines', { time: show(peak.min) })}{/if}
	</Reading>
	<HistoryChart
		bind:selected last={bars.length - 1} tone="effort" label={t('Volume par semaine')} {describe} max={grid.max * scale}
		lines={[...grid.lines.map((at) => ({ at: at * scale, label: `${num(at, at % 1 ? 1 : 0)}${hours ? ' h' : ''}` })), ...(mean !== null ? [{ at: mean, label: '', strong: true }] : [])]}
		bars={bars.map((b, i) => ({
			tick: i % 4 === (weeks.length - 1) % 4 ? shortDate(b.start) : '',
			parts: [
				...(unit === 'km' && b.longest ? [{ from: 0, to: b.longest }, { from: b.longest, to: b.value, shade: 2 as const }] : b.value ? [{ from: 0, to: b.value }] : []),
				...(b.planned ? [{ from: b.value, to: b.value + b.planned, shade: 3 as const }] : [])
			].filter((p) => p.to > p.from)
		}))}
	/>
	{#if unit === 'km'}<Legend tone="effort" items={[{ shade: 0, label: t('La plus longue sortie') }, { shade: 2, label: t('Le reste de la semaine') }]} />
	{:else if hours && (ahead.length || now.planned)}<Legend tone="effort" items={[{ shade: 0, label: t('Fait') }, { shade: 3, label: t('Prévu') }]} />{/if}
</section>

<section class="card">
	<h2>{t('Tes 4 dernières semaines')}</h2>
	<table>
		<thead><tr><th></th><th>{t('Maintenant')}</th>{#if training.before}<th>{t('Les 4 d’avant')}</th>{/if}</tr></thead>
		<tbody>{#each rows as r (r.name)}<tr><th>{r.name}</th><td class="strong">{r.now}</td>{#if r.before}<td class="muted">{r.before}</td>{/if}</tr>{/each}</tbody>
	</table>
</section>

{#if training.long_runs.length}
	<section class="card">
		<h2>{tn(training.long_runs.length, 'Ta prochaine sortie longue', 'Tes prochaines sorties longues')}</h2>
		<div class="rows lines">
			{#each training.long_runs as run, i (run.id)}<LinkRow href="/seance/{run.id}" title={capitalize(longDate(run.date))} sub={more(i)} value={duration(run.min * 60)} />{/each}
		</div>
	</section>
{/if}

<style>
	.units { display: grid; grid-template-columns: repeat(3, 1fr); padding: 3px; border-radius: 13px; background: var(--soft); }
	button { min-height: 44px; border: 0; border-radius: 10px; background: none; color: var(--muted); font: inherit; font-weight: 550; letter-spacing: inherit; cursor: pointer; }
	[aria-pressed='true'] { background: var(--card); color: var(--ink); box-shadow: var(--surface); }
	@media (hover: hover) { button:hover { color: var(--ink); } }
	@media (min-width: 1000px) and (min-height: 500px) { button { min-height: 38px; } }
</style>
