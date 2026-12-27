<script lang="ts">
	import { clockTime } from '#lib/clock.js';
	import { bucketLabel, rowLabel, ticksOf } from '#lib/history.js';
	import { t, tn } from '#lib/i18n/index.js';
	import { change, duration, num } from '#lib/format.js';
	import Header from '#lib/components/Header.svelte';
	import HistoryChart from '#lib/components/HistoryChart.svelte';
	import Legend from '#lib/components/Legend.svelte';
	import PeriodNav from '#lib/components/PeriodNav.svelte';
	import Reading from '#lib/components/Reading.svelte';
	import Stats from '#lib/components/Stats.svelte';

	const HOUR = 3600;
	let { data } = $props();
	let selected = $derived.by<number | null>(() => (data.span, null));
	const bar = $derived(selected === null ? null : data.bars[selected]);
	const last = $derived(data.bars.findLastIndex((b) => b.from <= data.date));
	const ticks = $derived(ticksOf(data.view, data.bars));
	const nights = $derived(data.bars.filter((b) => b.nights).reverse());
	const s = $derived(data.summary);

	const hours = $derived(Math.max(8, Math.ceil(Math.max(...data.bars.map((b) => b.sleep ?? 0)) / HOUR)));
	const timed = $derived(data.bars.filter((b) => b.bed !== null && b.wake !== null));
	/** Whole even hours around the earliest bedtime and the latest wake-up. */
	const top = $derived(Math.floor(Math.min(24 * 60, ...timed.map((b) => b.bed!)) / 120) * 120);
	const bottom = $derived(Math.ceil(Math.max(32 * 60, ...timed.flatMap((b) => [b.wake!, b.target ?? 0])) / 120) * 120);
	const name = (i: number) => bucketLabel(data.view, data.bars[i]);
	const describeLength = (i: number) => `${name(i)}, ${data.bars[i].sleep ? duration(data.bars[i].sleep!) : t('pas de donnée')}`;
	const describeTimes = (i: number) => {
		const { bed, wake } = data.bars[i];
		return `${name(i)}, ${bed !== null && wake !== null ? t('{from} à {to}', { from: clockTime(bed), to: clockTime(wake) }) : t('pas de donnée')}`;
	};
	const NIGHTS = { good: t('Score de 80 et plus'), fair: t('Score de 70 à 79'), poor: t('Score sous 70') };
</script>

<Header title={t('Sommeil')} sub={t('La nuit compte pour le jour où tu te réveilles')} back="/forme" />
<PeriodNav view={data.view} span={data.span} older={data.older} newer={data.newer} />

<div class="cols even">
	<div class="col">
		<section class="card">
			<h2>{t('Temps de sommeil')}</h2>
			{#if bar}
				<Reading label={bucketLabel(data.view, bar)} value={bar.sleep ? duration(bar.sleep) : '–'} unit={data.byDay ? '' : t('par nuit')}>
					{#if bar.sleep}{[bar.score !== null && t('score {n}', { n: num(bar.score) }), bar.deep !== null && t('profond {time}', { time: duration(bar.deep) }), bar.rem !== null && t('paradoxal {time}', { time: duration(bar.rem) }), bar.nap && t('sieste {n} min', { n: num(bar.nap) })].filter(Boolean).join(' · ')}
					{:else}{t('Pas de nuit enregistrée.')}{/if}
				</Reading>
			{:else}
				<Reading label={t('Moyenne par nuit')} value={s.sleep ? duration(s.sleep) : '–'}>
					{#if s.score !== null}{t('Score moyen {n}', { n: num(s.score) })}{/if}
					{#if data.trend !== null}<br />{change(data.trend)}{/if}
				</Reading>
			{/if}
			<HistoryChart
				bind:selected {last} tone="sleep" label={t('Durée du sommeil par nuit')} describe={describeLength} max={hours}
				lines={[{ at: 4, label: '4 h' }, { at: 7, label: '7 h', strong: true }, ...(hours >= 10 ? [{ at: 10, label: '10 h' }] : [])]}
				bars={data.bars.map((b, i) => {
					let from = 0;
					// Phases can miss a little of the total: light sleep takes the rest.
					const ends = [b.deep ?? 0, (b.deep ?? 0) + (b.rem ?? 0), b.sleep ?? 0];
					return { tick: ticks[i], parts: ends.flatMap((end, shade) => {
						const part = { from: from / HOUR, to: end / HOUR, shade: shade as 0 | 1 | 2 };
						if (end <= from) return [];
						from = end;
						return [part];
					}) };
				})}
			/>
			<Legend tone="sleep" items={[{ shade: 0, label: t('Profond') }, { shade: 1, label: t('Paradoxal') }, { shade: 2, label: t('Léger') }]} />
		</section>
		<section class="card" style="--o: 2">
			<h2>{t('Repères')}</h2>
			<Stats items={[
				{ value: s.bed === null ? '–' : clockTime(s.bed), label: t('coucher moyen') },
				{ value: s.wake === null ? '–' : clockTime(s.wake), label: t('lever moyen') },
				{ value: s.score === null ? '–' : num(s.score), label: t('score moyen') },
				{ value: num(s.short), unit: `/ ${s.nights}`, label: t('nuits sous 7 h') },
				...(s.aimed ? [{ value: num(s.on_time), unit: `/ ${s.aimed}`, label: t('levers tenus') }] : []),
				{ value: num(s.naps), unit: s.nap ? t('de {n} min', { n: num(s.nap) }) : '', label: t('siestes') }
			]} />
			{#if s.aimed}<p class="small muted">{t('Un lever est tenu jusqu’à 10 minutes après l’heure visée.')}</p>{/if}
		</section>
	</div>
	<div class="col">
		<section class="card" style="--o: 1">
			<h2>{t('Coucher et lever')}</h2>
			{#if bar}
				<Reading label={bucketLabel(data.view, bar)} value={bar.bed !== null && bar.wake !== null ? t('{from} à {to}', { from: clockTime(bar.bed), to: clockTime(bar.wake) }) : '–'}>
					{#if bar.target && bar.wake}{t('Lever visé {time}', { time: clockTime(bar.target) })}{#if data.byDay}{', '}{bar.on_time ? t('tenu') : t('{n} min après', { n: num(bar.wake - bar.target) })}{/if}{/if}
				</Reading>
			{:else}
				<Reading label={t('En moyenne')} value={s.bed !== null && s.wake !== null ? t('{from} à {to}', { from: clockTime(s.bed), to: clockTime(s.wake) }) : '–'}>
					{#if s.spread !== null}{t('Ton coucher varie d’environ {n} min autour de sa moyenne', { n: num(s.spread) })}{/if}
				</Reading>
			{/if}
			<HistoryChart
				bind:selected {last} tone="sleep" down label={t('Heures de coucher et de lever')} describe={describeTimes} min={top} max={bottom} height={230}
				lines={Array.from({ length: (bottom - top) / 120 + 1 }, (_, i) => top + i * 120).map((at) => ({ at, label: clockTime(at) }))}
				bars={data.bars.map((b, i) => ({ tick: ticks[i], parts: b.bed !== null && b.wake !== null ? [{ from: b.bed, to: b.wake, shade: 1 }] : [], mark: b.target }))}
			/>
			{#if s.aimed}<Legend tone="sleep" items={[{ shade: 1, label: t('Du coucher au lever') }, { shade: 'mark', label: t('Lever visé') }]} />{/if}
			{#if data.tomorrow}<p class="muted">{t('Lever visé demain :')} <strong style="color: var(--ink)">{data.tomorrow}</strong></p>{/if}
		</section>
		{#if data.ratings}
			<section class="card" style="--o: 3">
				<div class="head"><h2>{t('Sommeil et ressenti')}</h2><span>{t('toutes tes séances')}</span></div>
				<div class="rows">
					{#each data.ratings as r (r.key)}
						<div class="row"><span><span class="strong">{NIGHTS[r.key]}</span><span class="small muted">{tn(r.sessions, '{n} séance notée', '{n} séances notées')}</span></span><strong>{r.rating === null ? '–' : `${num(r.rating, 1)}/10`}</strong></div>
					{/each}
				</div>
			</section>
		{/if}
	</div>
</div>

{#if nights.length}
	<section class="card full-width">
		<h2 id="history-heading">{data.view === 'tout' ? t('Année par année') : data.view === 'annee' ? t('Mois par mois') : data.view === 'semestre' ? t('Semaine par semaine') : t('Nuit par nuit')}</h2>
		<!-- svelte-ignore a11y_no_noninteractive_tabindex (the scrolling table needs a keyboard target) -->
		<div class="table-scroll" role="region" aria-labelledby="history-heading" tabindex="0">
			<table>
				<thead><tr><th>{data.byDay ? t('Jour') : t('Moyenne par nuit')}</th><th>{t('Sommeil')}</th><th>{t('Coucher')}</th><th>{t('Lever')}</th><th>{t('Score')}</th></tr></thead>
				<tbody>
					{#each nights as b (b.from)}
						<tr><th>{rowLabel(data.view, b)}</th><td>{duration(b.sleep!)}</td><td>{b.bed === null ? '–' : clockTime(b.bed)}</td><td>{b.wake === null ? '–' : clockTime(b.wake)}</td><td>{b.score === null ? '–' : num(b.score)}</td></tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>
{/if}
