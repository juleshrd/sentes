<script lang="ts">
	import { addDays, capitalize, daysBetween, fullDate, longDate, shortDate, shortDateYear, shortMonth } from '#lib/dates.js';
	import { clock, num } from '#lib/format.js';
	import { bucketLabel, gridFor, ticksOf } from '#lib/history.js';
	import { t, tn } from '#lib/i18n/index.js';
	import type { openMeasure } from '#lib/server/fitness.js';
	import type { Issue } from '#lib/types.js';
	import HistoryChart from '../HistoryChart.svelte';
	import Legend from '../Legend.svelte';
	import LinkRow from '../LinkRow.svelte';
	import Reading from '../Reading.svelte';

	/** The pace at one and the same heart rate, then the easy runs against the ceiling. */
	let { easy, issues }: { easy: NonNullable<ReturnType<typeof openMeasure>['easy']>; issues: Issue[] } = $props();
	const points = $derived(easy.line);
	const from = $derived(easy.span.from);
	/** One outlier must not flatten the curve: a run out of the frame sits on its edge. */
	const frame = $derived.by(() => {
		const paces = points.map((p) => p.pace);
		const [low, high] = [Math.floor((Math.min(...paces) - 25) / 30) * 30, Math.ceil((Math.max(...paces) + 25) / 30) * 30];
		return { low, high, lines: Array.from({ length: (high - low) / 30 + 1 }, (_, i) => low + i * 30).filter((s) => high - low <= 120 || s % 60 === 0) };
	});
	/** The year goes without saying only when it is this one. */
	const isThisYear = (date: string) => date.slice(0, 4) === easy.date.slice(0, 4);
	/** Months without easy runs leave a hole: a straight line there would be made up. */
	const path = $derived(points.map((p, i) => {
		const joined = i > 0 && daysBetween(points[i - 1].date, p.date) <= 120;
		return `${joined ? 'L' : 'M'}${x(p.date).toFixed(1)} ${y(p.pace).toFixed(1)}h0`;
	}).join(''));
	const total = $derived(daysBetween(from, easy.end) || 1);
	const x = (date: string) => Math.max(0, Math.min(100, (daysBetween(from, date) / total) * 100));
	/** Faster is higher. */
	const y = (pace: number) => Math.max(1, Math.min(99, ((pace - frame.low) / (frame.high - frame.low)) * 100));
	const ill = $derived(issues.filter((i) => i.kind === 'illness' && (i.end ?? easy.end) >= from));
	const yearly = $derived(easy.view === 'annee');
	const months = $derived.by(() => {
		const list: { date: string; label: string }[] = [];
		if (easy.view === 'mois') return [0, 7, 14, 21, 28].map((i) => addDays(from, i)).filter((d) => d <= easy.end && x(d) < 97).map((date) => ({ date, label: String(Number(date.slice(8))) }));
		if (easy.view === 'tout') return easy.bars.map((b, i) => ({ date: b.from, label: ticksOf('tout', easy.bars)[i] })).filter((m) => x(m.date) < 95);
		for (let m = `${from.slice(0, 7)}-01`; m <= easy.end; m = nextMonth(m)) if (m >= from && x(m) < 92 && (!yearly || Number(m.slice(5, 7)) % 2)) list.push({ date: m, label: shortMonth(m) });
		return list;
	});
	const nextMonth = (date: string) => { const [y, m] = date.split('-').map(Number); return `${m === 12 ? y + 1 : y}-${String((m % 12) + 1).padStart(2, '0')}-01`; };
	const gap = $derived(points.length > 1 ? Math.round(points.at(-1)!.pace - points[0].pace) : null);
	const verdict = $derived.by(() => {
		if (gap === null) return '';
		const date = isThisYear(points[0].date) ? shortDate(points[0].date) : shortDateYear(points[0].date);
		return Math.abs(gap) < 4 ? t('Stable depuis le {date}', { date }) : gap < 0
			? t('{n} s de moins par km que le {date} : tu progresses', { n: -gap, date }) : t('{n} s de plus par km que le {date}', { n: gap, date });
	});

	const ceiling = $derived(easy.ceiling);
	const under = $derived(easy.total - easy.over);
	const each = $derived(easy.each ?? []);
	let selected = $derived.by<number | null>(() => { void easy.span; return null; });
	const bar = $derived(selected === null ? null : easy.bars[selected]);
	const last = $derived(easy.bars.findLastIndex((b) => b.from <= easy.date));
	const grid = $derived(gridFor(Math.max(...easy.bars.map((b) => b.under + b.over)), 3));
	const counted = (n: number, all: number) => tn(all, 'footing sur {n} sous {bpm} bpm', 'footings sur {n} sous {bpm} bpm', { bpm: ceiling! });
	const reach = $derived(ceiling === null ? 10 : Math.max(10, ...each.map((r) => Math.abs(r.hr - ceiling))) + 2);
</script>

<section class="card">
	<h2 class="wide-only">{t('Endurance facile')}</h2>
	{#if easy.at !== null && points.length}
		<Reading label={t('Ton allure à {n} bpm', { n: easy.at })} value={clock(points.at(-1)!.pace)} unit="/km">{verdict || t('Il faut encore quelques semaines pour comparer.')}</Reading>
		<div class="field rec" role="img" aria-label={points.map((p) => `${shortDate(p.date)}, ${clock(p.pace)} /km`).join('. ')}>
			{#each frame.lines as line (line)}<span class="grid" style:top="{((line - frame.low) / (frame.high - frame.low)) * 100}%"><small>{clock(line)}</small></span>{/each}
			<div class="plot">
				{#each ill as i (i.id)}<span class="ill" style:left="{x(i.start)}%" style:width="{Math.max(1, x(i.end ?? easy.end) - x(i.start))}%"></span>{/each}
				{#each easy.runs as run, i (i)}<span class="run" style:left="{x(run.date)}%" style:top="{y(run.pace)}%"></span>{/each}
				<svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d={path} /></svg>
				<span class="last" style:left="{x(points.at(-1)!.date)}%" style:top="{y(points.at(-1)!.pace)}%"></span>
			</div>
		</div>
		<div class="months small muted" aria-hidden="true">{#each months as m (m.date)}<span style:left="{x(m.date)}%">{m.label}</span>{/each}</div>
		<Legend tone="rec" items={[{ shade: 0 as const, label: t('Médiane sur 4 semaines') }, ...(easy.runs.length ? [{ shade: 2 as const, label: t('Un footing') }] : [])]} />
		<p class="small muted">{t('Plus la courbe monte, plus tu vas vite pour le même effort. Le tapis, les séances rapides et les parcours très vallonnés ne comptent pas.')}{#if ill.length}{' '}{t('En gris : quand tu étais malade.')}{/if}</p>
	{:else}<p class="muted">{t('Il faut trois footings de 20 minutes avec la fréquence cardiaque pour tracer ta courbe.')}</p>{/if}
</section>

{#if ceiling !== null && easy.total}
	<section class="card">
		<h2>{t('Faciles pour de vrai ?')}</h2>
		{#if bar}<Reading label={bucketLabel(easy.view, bar)} value={String(bar.under)} unit={counted(bar.under, bar.under + bar.over)} />
		{:else}<Reading label={t('Sur la période')} value={String(under)} unit={counted(under, easy.total)} />{/if}
		{#if easy.each}
		<div class="beats" role="img" aria-label={each.map((r) => `${shortDate(r.date)}, ${r.hr} bpm`).join('. ')}>
			<div class="stems">
				{#each each as run, i (i)}
					{const part = $derived((Math.abs(run.hr - ceiling) / reach) * 50)}
					<span class={['stem', run.hr > ceiling ? 'effort up' : 'rec']} style:height="{part}%" style:top="{run.hr > ceiling ? 50 - part : 50}%" style:left="{((i + 0.5) / each.length) * 100}%"></span>
				{/each}
			</div>
			<span class="limit"><small>{ceiling}</small></span>
		</div>
		{:else}
			<HistoryChart
				bind:selected {last} tone="rec" label={t('Faciles pour de vrai ?')} height={130} max={grid.max} lines={grid.lines.filter((at) => at % 1 === 0).map((at) => ({ at, label: num(at) }))}
				describe={(i) => `${bucketLabel(easy.view, easy.bars[i])}, ${easy.bars[i].under} ${counted(easy.bars[i].under, easy.bars[i].under + easy.bars[i].over)}`}
				bars={easy.bars.map((b, i) => ({ tick: ticksOf(easy.view, easy.bars)[i], parts: [{ from: 0, to: b.under }, { from: b.under, to: b.under + b.over, shade: 2 as const }].filter((p) => p.to > p.from) }))}
			/>
			<Legend tone="rec" items={[{ shade: 0, label: t('Sous {n} bpm', { n: ceiling }) }, { shade: 2, label: t('Au-dessus') }]} />
		{/if}
		{#if easy.felt.told >= 3}<p>{t('Au ressenti, tu en as trouvé {n} faciles sur {total} racontés.', { n: easy.felt.easy, total: easy.felt.told })}</p>{/if}
		<p class="small muted">{#if easy.agreed}{t('Fréquence moyenne de chaque footing. {n} bpm est le plafond choisi avec ton assistant.', { n: ceiling })}{:else}{t('Fréquence moyenne de chaque footing. {n} bpm est le haut de la zone 2 réglée dans ta montre.', { n: ceiling })}{' '}{t('Si tu parles sans effort au-dessus, choisis ton propre plafond avec ton assistant.')}{/if}</p>
	</section>
	{#if easy.worst.length}
		<section class="card">
			<h2>{t('Ceux qui ont le plus débordé')}</h2>
			<div class="rows lines">{#each easy.worst as run (run.href + run.hr)}<LinkRow href={run.href} title={run.title} sub={[isThisYear(run.date) ? capitalize(longDate(run.date)) : fullDate(run.date), run.note].filter(Boolean).join('. ')} value="{run.hr} bpm" />{/each}</div>
		</section>
	{/if}
{/if}

<style>
	.field { position: relative; height: 190px; margin-top: 8px; }
	.plot { position: absolute; inset: 0 48px 0 0; }
	.grid { position: absolute; left: 0; right: 0; border-top: 1px solid var(--line); }
	small { position: absolute; right: 0; top: -9px; padding-left: 6px; background: var(--card); font-size: 13px; line-height: 18px; color: var(--muted); }
	.grid small { width: 42px; }
	svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
	path { fill: none; stroke: var(--c); stroke-width: 2.6; stroke-linejoin: round; stroke-linecap: round; vector-effect: non-scaling-stroke; }
	.ill { position: absolute; top: 0; bottom: 0; border-radius: 3px; background: var(--soft); }
	.run, .last { position: absolute; border-radius: 50%; translate: -50% -50%; background: var(--c); }
	.run { width: 7px; height: 7px; opacity: 0.3; }
	.last { width: 13px; height: 13px; border: 2.5px solid var(--card); }
	.months { position: relative; height: 18px; margin: -6px 48px 0 0; }
	.months span { position: absolute; }
	.beats { position: relative; height: 130px; }
	.stems { position: absolute; inset: 0 40px 0 0; }
	.limit { position: absolute; top: 50%; left: 0; right: 0; border-top: 1.5px dashed var(--field); }
	.limit small { width: 34px; }
	.stem { position: absolute; width: 2px; margin-left: -1px; background: color-mix(in oklab, var(--c) 50%, var(--card)); }
	.stem::after { content: ''; position: absolute; left: -4px; bottom: -5px; width: 10px; height: 10px; border-radius: 50%; background: var(--c); }
	.stem.up::after { top: -5px; bottom: auto; }
</style>
