<script lang="ts">
	import { capitalize, longDate } from '#lib/dates.js';
	import { change, duration, num } from '#lib/format.js';
	import { bucketLabel, gridFor, ticksOf, VIEWS } from '#lib/history.js';
	import { t, tn } from '#lib/i18n/index.js';
	import type { openMeasure } from '#lib/server/fitness.js';
	import type { Unit } from '#lib/server/training.js';
	import HistoryChart from '../HistoryChart.svelte';
	import Legend from '../Legend.svelte';
	import LinkRow from '../LinkRow.svelte';
	import Reading from '../Reading.svelte';
	import Segmented from '../Segmented.svelte';

	/** A period of running in kilometres, hours or climb, then the same against the period before. */
	let { volume }: { volume: NonNullable<ReturnType<typeof openMeasure>['volume']> } = $props();
	const UNITS: { key: Unit; label: string }[] = [{ key: 'km', label: t('Km') }, { key: 'min', label: t('Heures') }, { key: 'gain', label: capitalize(t('D+')) }];
	const FLOORS = { day: { km: 6, min: 1, gain: 60 }, week: { km: 15, min: 3, gain: 150 }, month: { km: 60, min: 6, gain: 300 }, year: { km: 300, min: 30, gain: 1500 } };
	let unit = $state<Unit>('km');
	let selected = $derived.by<number | null>(() => { void [unit, volume.span]; return null; });

	const hours = $derived(unit === 'min');
	const bars = $derived([...volume.bars, ...(hours ? volume.ahead : [])]);
	const planned = (i: number) => (hours ? bars[i].planned : 0);
	const scale = $derived(hours ? 60 : 1);
	const floor = $derived(FLOORS[VIEWS[volume.view].bucket][unit]);
	const grid = $derived(gridFor(Math.max(...bars.map((b, i) => b[unit] + planned(i))) / scale, floor));
	const show = (n: number) => (hours ? duration(n * 60) : num(n, unit === 'km' && n < 100 ? 1 : 0));
	const suffix = $derived({ km: 'km', min: '', gain: 'm' }[unit]);
	const withUnit = (n: number) => [show(n), suffix].filter(Boolean).join(' ');
	/** The last bar one can read: the day under way, or what the plan holds after it. */
	const last = $derived(bars.findLastIndex((b, i) => b.from <= volume.date || planned(i) > 0));
	const bar = $derived(selected === null ? null : bars[selected]);
	const mean = $derived(volume.mean?.[unit] ?? null);
	const gap = $derived(volume.before?.[unit] ? (volume.now[unit] - volume.before[unit]) / volume.before[unit] : null);
	/** Next week, when it tops every week shown. */
	const peak = $derived(hours && volume.ahead.length && volume.ahead[0].planned > Math.max(...volume.bars.map((b) => b.min)) ? volume.ahead[0] : null);
	const describe = (i: number) => `${bucketLabel(volume.view, bars[i])}, ${bars[i].from > volume.date ? t('{time} prévues', { time: show(planned(i)) }) : withUnit(bars[i][unit])}`;
	const stacked = $derived(unit === 'km' && !volume.byDay && volume.view !== 'tout');
	const rows = $derived.by(() => {
		const { now, before } = volume;
		const line = (name: string, value: (v: typeof now) => string) => ({ name, now: value(now), before: before && value(before) });
		return [
			line(t('Distance'), (v) => `${num(v.km)} km`), line(t('Temps, renfo compris'), (v) => duration(v.min * 60)), line(capitalize(t('D+')), (v) => `${num(v.gain)} m`),
			line(t('Sorties'), (v) => num(v.runs)), line(t('La plus longue'), (v) => (v.longest_min ? duration(v.longest_min * 60) : '–'))
		];
	});
	const more = (i: number) => {
		const minutes = volume.long.next[i].min - (i ? volume.long.next[i - 1].min : volume.long.longest_min);
		return minutes > 0 ? t(i ? '{time} de plus que la précédente' : '{time} de plus que ta plus longue en 4 semaines', { time: duration(minutes * 60) })
			: i ? t('Pas plus longue que la précédente') : t('Tu as déjà fait aussi long ces 4 semaines');
	};
</script>

<section class="card">
	<h2 class="wide-only">{t('Kilomètres')}</h2>
	<Segmented bind:value={unit} label={t('Unité')} options={UNITS} />
	{#if bar && selected !== null}
		<Reading label={bucketLabel(volume.view, bar)} value={show(bar.from > volume.date ? planned(selected) : bar[unit])} unit={suffix}>
			{#if bar.from > volume.date}{t('Prévu dans ton plan')}
			{:else if planned(selected)}{t('Encore {time} prévues', { time: show(planned(selected)) })}
			{:else if stacked && bar.longest_km}{t('Plus longue sortie : {n} km', { n: num(bar.longest_km, 1) })}{/if}
		</Reading>
	{:else}
		<div class="figures">
			<Reading label={t('Au total')} value={show(volume.now[unit])} unit={suffix}>{#if gap !== null}{change(gap)}{/if}</Reading>
			{#if volume.week}<Reading label={t('Moyenne par semaine')} value={show(volume.week[unit])} unit={suffix}>{#if peak}{t('Semaine prochaine : {time}, un record', { time: show(peak.planned) })}{/if}</Reading>{/if}
		</div>
	{/if}
	<HistoryChart
		bind:selected {last} tone="effort" label={t('Volume de la période')} {describe} max={grid.max * scale}
		lines={[...grid.lines.map((at) => ({ at: at * scale, label: `${num(at, at % 1 ? 1 : 0)}${hours ? ' h' : ''}` })), ...(mean !== null ? [{ at: mean, label: '', strong: true }] : [])]}
		bars={bars.map((b, i) => ({
			tick: ticksOf(volume.view, bars)[i],
			parts: [
				...(stacked ? [{ from: 0, to: b.longest_km }, { from: b.longest_km, to: b.km, shade: 2 as const }] : [{ from: 0, to: b[unit] }]),
				{ from: b[unit], to: b[unit] + planned(i), shade: 3 as const }
			].filter((p) => p.to > p.from)
		}))}
	/>
	{#if stacked}<Legend tone="effort" items={[{ shade: 0, label: t('La plus longue sortie') }, { shade: 2, label: t('Les autres') }]} />
	{:else if bars.some((_, i) => planned(i))}<Legend tone="effort" items={[{ shade: 0, label: t('Fait') }, { shade: 3, label: t('Prévu') }]} />{/if}
</section>

<section class="card">
	<h2>{volume.before ? t('Face à la période d’avant') : t('En résumé')}</h2>
	<table>
		{#if volume.before}<thead><tr><th></th><th>{t('Cette période')}</th><th>{t('Avant')}</th></tr></thead>{/if}
		<tbody>{#each rows as r (r.name)}<tr><th>{r.name}</th><td class="strong">{r.now}</td>{#if r.before}<td class="muted">{r.before}</td>{/if}</tr>{/each}</tbody>
	</table>
	{#if volume.before && volume.span.to > volume.date}<p class="small muted">{t('La période d’avant s’arrête au même jour, pour comparer à durée égale.')}</p>{/if}
</section>

{#if volume.long.next.length && !volume.newer}
	<section class="card">
		<h2>{tn(volume.long.next.length, 'Ta prochaine sortie longue', 'Tes prochaines sorties longues')}</h2>
		<div class="rows lines">
			{#each volume.long.next as run, i (run.id)}<LinkRow href="/seance/{run.id}" title={capitalize(longDate(run.date))} sub={more(i)} value={duration(run.min * 60)} />{/each}
		</div>
	</section>
{/if}

<style>
	tbody th { white-space: normal; }
	.figures { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
</style>
