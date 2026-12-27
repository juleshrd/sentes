<script lang="ts">
	import { capitalize, dayMonth, monthYear, shortDateYear, shortMonth } from '#lib/dates.js';
	import { bucketLabel, gridFor, movementParts, rowLabel, ticksOf } from '#lib/history.js';
	import { t, tn } from '#lib/i18n/index.js';
	import { change, duration, num } from '#lib/format.js';
	import Header from '#lib/components/Header.svelte';
	import HistoryChart from '#lib/components/HistoryChart.svelte';
	import Legend from '#lib/components/Legend.svelte';
	import PeriodNav from '#lib/components/PeriodNav.svelte';
	import Reading from '#lib/components/Reading.svelte';
	import Segmented from '#lib/components/Segmented.svelte';

	let { data } = $props();
	/** One selection for both charts: they show the same days. */
	let selected = $derived.by<number | null>(() => (data.span, null));
	const bar = $derived(selected === null ? null : data.bars[selected]);
	const last = $derived(data.bars.findLastIndex((b) => b.from <= data.date));
	const ticks = $derived(ticksOf(data.view, data.bars));
	const past = $derived(data.bars.slice(0, last + 1).filter((b) => b.steps !== null || b.distance !== null || b.run).reverse());

	const year = $derived(data.year);
	const ever = $derived(data.view === 'tout');
	/** A record from another year needs its year. */
	const when = (date: string) => (ever ? shortDateYear(date) : dayMonth(date));
	/** A year or more is read in totals and shorter periods in averages, until the runner chooses. */
	let chosen = $state<'mean' | 'total' | null>(null);
	const figure = $derived(chosen ?? (year ? 'total' : 'mean'));
	/** A day is its own total: only longer bars change. */
	const summed = $derived(figure === 'total' && !data.byDay);
	const sums = $derived(figure === 'total' && (selected === null || summed) ? (selected === null ? data.total : data.totals[selected]) : null);
	const bars = $derived(summed ? data.totals.map((m) => ({ steps: m.steps || null, distance: m.distance || null, run: m.run || null, goal: null })) : data.bars);
	const running = (values: number[]) => values.reduce<number[]>((list, v) => [...list, list.at(-1)! + v], [0]);
	const curves = $derived.by(() => {
		if (!year?.before) return null;
		const [now, before] = [running(data.totals.slice(0, last + 1).map((m) => m.distance)), running(year.before.months)];
		const top = Math.max(now.at(-1)!, before.at(-1)!) || 1;
		const line = (values: number[]) => values.map((v, i) => `${((i / 12) * 100).toFixed(1)} ${(100 - (v / top) * 100).toFixed(1)}`).join('L');
		return { now: line(now), before: line(before), gap: data.total.distance - year.before.distance };
	});
	const thousands = (n: number) => (n >= 1_000_000 && summed ? `${num(n / 1e6, n % 1e6 ? 1 : 0)} M` : n >= 10_000 && summed ? `${num(n / 1000)}k` : num(n));

	const km = (metres: number) => num(metres / 1000, 1);
	const reached = (b: { steps: number | null; goal: number | null }) => b.steps !== null && b.goal !== null && b.steps >= b.goal;
	const stepGrid = $derived(gridFor(Math.max(...bars.map((b) => b.steps ?? 0)), 6000));
	const kmGrid = $derived(gridFor(Math.max(...bars.map((b) => Math.max(b.distance ?? 0, b.run ?? 0))) / 1000, 6));
	const name = (i: number) => bucketLabel(data.view, data.bars[i]);
	const describeSteps = (i: number) => `${name(i)}, ${bars[i].steps === null ? t('pas de donnée') : t('{n} pas', { n: num(bars[i].steps!) })}`;
	const describeKm = (i: number) => {
		const { distance, run } = bars[i];
		return `${name(i)}, ${distance === null ? t('pas de donnée') : `${km(distance)} km`}${run ? `, ${t('dont {n} km de course', { n: km(run) })}` : ''}`;
	};
</script>

{#snippet goals({ goals, hits }: { goals: number; hits: number })}{#if goals}{tn(goals, 'Objectif atteint {hits} jour sur {n}', 'Objectif atteint {hits} jours sur {n}', { hits })}{/if}{/snippet}

<Header title={t('Pas et distance')} sub={t('Vie quotidienne et course à pied')} back="/forme" />
<PeriodNav view={data.view} span={data.span} older={data.older} newer={data.newer} />
<div class="figure"><Segmented bind:value={() => figure, (value) => (chosen = value)} label={t('Chiffre affiché')} options={[{ key: 'mean', label: t('Moyenne par jour') }, { key: 'total', label: t('Total') }]} /></div>

<div class="cols even">
	<div class="col">
		<section class="card">
			<h2>{t('Pas')}</h2>
			{#if sums}
				<Reading label={bar ? bucketLabel(data.view, bar) : t('Au total')} value={num(sums.steps)} unit={t('pas')}>{@render goals(bar ?? data.summary)}</Reading>
			{:else if bar}
				<Reading label={bucketLabel(data.view, bar)} value={bar.steps === null ? '–' : num(bar.steps)} unit={data.byDay ? t('pas') : t('pas par jour')}>
					{#if bar.worn_part && bar.steps === null}{t('Montre portée une partie de la journée.')}
					{:else if bar.steps === null}{t('Pas de donnée : montre non portée, ou journée à venir.')}
					{:else if bar.goals}{@render goals(bar)}
					{:else if bar.goal}{reached(bar) ? t('Objectif de {n} atteint', { n: num(bar.goal) }) : t('Objectif {n}', { n: num(bar.goal) })}{/if}
				</Reading>
			{:else}
				<Reading label={t('Moyenne par jour')} value={data.summary.steps === null ? '–' : num(data.summary.steps)} unit={t('pas')}>
					{@render goals(data.summary)}
					{#if data.trends.steps !== null}<br />{change(data.trends.steps)}{/if}
				</Reading>
			{/if}
			<HistoryChart
				bind:selected {last} tone="rec" label={t('Pas par jour')} describe={describeSteps} max={stepGrid.max}
				lines={stepGrid.lines.map((at) => ({ at, label: thousands(at) }))}
				bars={bars.map((b, i) => ({ tick: ticks[i], parts: b.steps ? [{ from: 0, to: b.steps, shade: summed || reached(b) ? 0 : 1 }] : [] }))}
			/>
			{#if !summed}<Legend tone="rec" items={[{ shade: 0, label: t('Objectif atteint') }, { shade: 1, label: t('Sous l’objectif') }]} />{/if}
		</section>
		{#if year}
			<section class="card" style="--o: 2">
				<h2>{ever ? t('Depuis le début') : t('Ton année')}</h2>
				<dl>
					{#each [
						year.climb ? { value: num(year.climb), unit: 'm', label: t('D+ en courant') } : null,
						year.run_s ? { value: num(year.run_s / 3600), unit: 'h', label: t('à courir') } : null,
						year.run_days ? { value: num(year.run_days), unit: tn(year.run_days, 'jour', 'jours'), label: t('avec une course') } : null,
						year.best.run && { value: km(year.best.run.value), unit: 'km', label: t('plus gros jour de course, {date}', { date: when(year.best.run.date) }) },
						year.best.steps && { value: num(year.best.steps.value), unit: t('pas'), label: t('plus grosse journée, {date}', { date: when(year.best.steps.date) }) },
						year.best.month && { value: num(year.best.month.value / 1000), unit: 'km', label: ever ? t('plus grosse année, {year}', { year: year.best.month.date.slice(0, 4) }) : t('plus gros mois, {month}', { month: monthYear(year.best.month.date) }) }
					].filter((s) => s !== null) as s (s.label)}<div><dt class="small muted">{s.label}</dt><dd>{s.value}<small>{' '}{s.unit}</small></dd></div>{/each}
				</dl>
			</section>
		{/if}
	</div>
	<div class="col">
		<section class="card">
			<h2>{t('Distance à pied')}</h2>
			{#if sums}
				<Reading label={bar ? bucketLabel(data.view, bar) : t('Au total')} value={num(sums.distance / 1000)} unit="km">{t('{run} km de course, {rest} km au quotidien', { run: num(sums.run / 1000), rest: num((sums.distance - sums.run) / 1000) })}</Reading>
			{:else if bar}
				<Reading label={bucketLabel(data.view, bar)} value={bar.distance === null ? (bar.run ? km(bar.run) : '–') : km(bar.distance)} unit={data.byDay ? 'km' : t('km par jour')}>
					{#if bar.distance === null}{bar.run ? t('La course seulement : le total de la montre n’est pas fiable ce jour-là.') : t('Pas de donnée : montre non portée, ou journée à venir.')}
					{:else if !bar.run}{t('Sans course à pied')}
					{:else}{t('{run} km de course, {rest} km au quotidien', { run: km(bar.run), rest: km(bar.distance - bar.run) })}{/if}
				</Reading>
			{:else}
				<Reading label={t('Moyenne par jour')} value={data.summary.distance === null ? '–' : km(data.summary.distance)} unit="km">
					{#if data.summary.distance !== null}{t('{run} km de course, {rest} km au quotidien', { run: km(data.summary.run ?? 0), rest: km(data.summary.distance - (data.summary.run ?? 0)) })}{/if}
					{#if data.trends.distance !== null}<br />{change(data.trends.distance)}{/if}
				</Reading>
			{/if}
			<HistoryChart
				bind:selected {last} tone="effort" label={t('Distance à pied par jour')} describe={describeKm} max={kmGrid.max}
				lines={kmGrid.lines.map((at) => ({ at, label: `${num(at, at % 1 ? 1 : 0)}${summed ? '' : ' km'}` }))}
				bars={bars.map((b, i) => ({ tick: ticks[i], parts: movementParts(b) }))}
			/>
			<Legend tone="effort" items={[{ shade: 0, label: t('Course à pied') }, { shade: 2, label: t('Vie quotidienne') }]} />
		</section>
		{#if year?.before && curves}
			<section class="card" style="--o: 1">
				<h2>{t('Face à l’année d’avant')}</h2>
				<Reading label={t('À la même date')} value="{curves.gap < 0 ? '−' : '+'}{num(Math.abs(curves.gap) / 1000)}" unit="km">{t('{now} km contre {before} km', { now: num(data.total.distance / 1000), before: num(year.before.distance / 1000) })}</Reading>
				<svg class="effort" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="old" d="M{curves.before}" /><path d="M{curves.now}" /></svg>
				<div class="ends small muted"><span>{capitalize(shortMonth(data.span.from))}</span><span>{capitalize(shortMonth(data.span.to))}</span></div>
				<Legend tone="effort" items={[{ shade: 0, label: t('Ces 12 mois') }, { shade: 'mark', label: t('Les 12 d’avant') }]} />
			</section>
		{/if}
	</div>
</div>

{#if past.length}
	<section class="card full-width">
		<h2 id="history-heading">{data.view === 'tout' ? t('Année par année') : data.view === 'annee' ? t('Mois par mois') : data.view === 'semestre' ? t('Semaine par semaine') : t('Jour par jour')}</h2>
		<!-- svelte-ignore a11y_no_noninteractive_tabindex (the scrolling table needs a keyboard target) -->
		<div class="table-scroll" role="region" aria-labelledby="history-heading" tabindex="0">
			<table>
				<thead><tr><th>{data.byDay ? t('Jour') : summed ? t('Total') : t('Moyenne par jour')}</th><th>{t('Pas')}</th><th>{t('Distance')}</th><th>{t('Courus')}</th></tr></thead>
				<tbody>
					{#each past as b (b.from)}
						{const total = $derived(summed ? data.totals[data.bars.indexOf(b)] : null)}
						<tr><th>{rowLabel(data.view, b)}</th>{#if total}<td>{num(total.steps)}</td><td>{num(total.distance / 1000)} km</td><td>{num(total.run / 1000)} km</td>
							{:else}<td>{b.steps === null ? '–' : num(b.steps)}</td><td>{b.distance === null ? '–' : `${km(b.distance)} km`}</td><td>{b.run ? `${km(b.run)} km` : '–'}</td>{/if}</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>
{/if}

<style>
	@media (min-width: 760px) and (min-height: 500px) { .figure { justify-self: start; align-self: start; } }
	dl { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px 12px; }
	dl > div { display: flex; flex-direction: column-reverse; justify-content: flex-end; }
	dd { font-size: 22px; font-weight: 650; letter-spacing: -0.03em; line-height: 1.25; }
	small { font-size: 13px; font-weight: 550; letter-spacing: -0.01em; color: var(--muted); }
	svg { width: 100%; height: 140px; overflow: visible; }
	path { fill: none; stroke: var(--c); stroke-width: 2.6; stroke-linejoin: round; stroke-linecap: round; vector-effect: non-scaling-stroke; }
	.old { stroke: var(--ink); stroke-width: 1.8; opacity: 0.55; }
	.ends { display: flex; justify-content: space-between; margin-top: -8px; }
</style>
