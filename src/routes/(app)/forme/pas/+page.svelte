<script lang="ts">
	import { bucketLabel, gridFor, movementParts, rowLabel, ticksOf } from '#lib/history.js';
	import { t, tn } from '#lib/i18n/index.js';
	import { change, num } from '#lib/format.js';
	import Header from '#lib/components/Header.svelte';
	import HistoryChart from '#lib/components/HistoryChart.svelte';
	import Legend from '#lib/components/Legend.svelte';
	import PeriodNav from '#lib/components/PeriodNav.svelte';
	import Reading from '#lib/components/Reading.svelte';

	let { data } = $props();
	/** One selection for both charts: they show the same days. */
	let selected = $derived.by<number | null>(() => (data.span, null));
	const bar = $derived(selected === null ? null : data.bars[selected]);
	const last = $derived(data.bars.findLastIndex((b) => b.from <= data.date));
	const ticks = $derived(ticksOf(data.view, data.bars));
	const past = $derived(data.bars.slice(0, last + 1).filter((b) => b.steps !== null || b.distance !== null || b.run).reverse());

	const km = (metres: number) => num(metres / 1000, 1);
	const reached = (b: { steps: number | null; goal: number | null }) => b.steps !== null && b.goal !== null && b.steps >= b.goal;
	const stepGrid = $derived(gridFor(Math.max(...data.bars.map((b) => b.steps ?? 0)), 6000));
	const kmGrid = $derived(gridFor(Math.max(...data.bars.map((b) => Math.max(b.distance ?? 0, b.run ?? 0))) / 1000, 6));
	const name = (i: number) => bucketLabel(data.view, data.bars[i]);
	const describeSteps = (i: number) => `${name(i)}, ${data.bars[i].steps === null ? t('pas de donnée') : t('{n} pas', { n: num(data.bars[i].steps!) })}`;
	const describeKm = (i: number) => {
		const { distance, run } = data.bars[i];
		return `${name(i)}, ${distance === null ? t('pas de donnée') : `${km(distance)} km`}${run ? `, ${t('dont {n} km de course', { n: km(run) })}` : ''}`;
	};
</script>

<Header title={t('Pas et distance')} sub={t('Vie quotidienne et course à pied')} back="/forme" />
<PeriodNav view={data.view} span={data.span} older={data.older} newer={data.newer} />

<div class="cols even">
	<div class="col">
		<section class="card">
			<h2>{t('Pas')}</h2>
			{#if bar}
				<Reading label={bucketLabel(data.view, bar)} value={bar.steps === null ? '–' : num(bar.steps)} unit={data.byDay ? t('pas') : t('pas par jour')}>
					{#if bar.worn_part && bar.steps === null}{t('Montre portée une partie de la journée.')}
					{:else if bar.steps === null}{t('Pas de donnée : montre non portée, ou journée à venir.')}
					{:else if bar.goals}{tn(bar.goals, 'Objectif atteint {hits} jour sur {n}', 'Objectif atteint {hits} jours sur {n}', { hits: bar.hits })}
					{:else if bar.goal}{reached(bar) ? t('Objectif de {n} atteint', { n: num(bar.goal) }) : t('Objectif {n}', { n: num(bar.goal) })}{/if}
				</Reading>
			{:else}
				<Reading label={t('Moyenne par jour')} value={data.summary.steps === null ? '–' : num(data.summary.steps)} unit={t('pas')}>
					{#if data.summary.goals}{tn(data.summary.goals, 'Objectif atteint {hits} jour sur {n}', 'Objectif atteint {hits} jours sur {n}', { hits: data.summary.hits })}{/if}
					{#if data.trends.steps !== null}<br />{change(data.trends.steps)}{/if}
				</Reading>
			{/if}
			<HistoryChart
				bind:selected {last} tone="rec" label={t('Pas par jour')} describe={describeSteps} max={stepGrid.max}
				lines={stepGrid.lines.map((at) => ({ at, label: num(at) }))}
				bars={data.bars.map((b, i) => ({ tick: ticks[i], parts: b.steps ? [{ from: 0, to: b.steps, shade: reached(b) ? 0 : 1 }] : [] }))}
			/>
			<Legend tone="rec" items={[{ shade: 0, label: t('Objectif atteint') }, { shade: 1, label: t('Sous l’objectif') }]} />
		</section>
	</div>
	<div class="col">
		<section class="card">
			<h2>{t('Distance à pied')}</h2>
			{#if bar}
				<Reading label={bucketLabel(data.view, bar)} value={bar.distance === null ? (bar.run ? km(bar.run) : '–') : km(bar.distance)} unit={data.byDay ? 'km' : t('km par jour')}>
					{#if bar.distance === null}{bar.run ? t('La course seulement : le total de la montre n’est pas fiable ce jour-là.') : t('Pas de donnée : montre non portée, ou journée à venir.')}
					{:else if !bar.run}{t('Sans course à pied')}
					{:else}{t('{run} km de course, {rest} km au quotidien', { run: km(bar.run), rest: km(bar.distance - bar.run) })}{/if}
				</Reading>
			{:else}
				<Reading label={t('Moyenne par jour')} value={data.summary.distance === null ? '–' : km(data.summary.distance)} unit="km">
					{t('{n} km en tout, dont {run} km de course', { n: num(data.summary.total / 1000), run: num(data.summary.total_run / 1000) })}
					{#if data.trends.distance !== null}<br />{change(data.trends.distance)}{/if}
				</Reading>
			{/if}
			<HistoryChart
				bind:selected {last} tone="effort" label={t('Distance à pied par jour')} describe={describeKm} max={kmGrid.max}
				lines={kmGrid.lines.map((at) => ({ at, label: `${num(at, at % 1 ? 1 : 0)} km` }))}
				bars={data.bars.map((b, i) => ({ tick: ticks[i], parts: movementParts(b) }))}
			/>
			<Legend tone="effort" items={[{ shade: 0, label: t('Course à pied') }, { shade: 2, label: t('Vie quotidienne') }]} />
		</section>
	</div>
</div>

{#if past.length}
	<section class="card full-width">
		<h2>{data.view === 'annee' ? t('Mois par mois') : data.view === 'semestre' ? t('Semaine par semaine') : t('Jour par jour')}</h2>
		<table>
			<thead><tr><th>{data.byDay ? t('Jour') : t('Moyenne par jour')}</th><th>{t('Pas')}</th><th>{t('Distance')}</th><th>{t('Courus')}</th></tr></thead>
			<tbody>
				{#each past as b (b.from)}
					<tr><th>{rowLabel(data.view, b)}</th><td>{b.steps === null ? '–' : num(b.steps)}</td><td>{b.distance === null ? '–' : `${km(b.distance)} km`}</td><td>{b.run ? `${km(b.run)} km` : '–'}</td></tr>
				{/each}
			</tbody>
		</table>
	</section>
{/if}
