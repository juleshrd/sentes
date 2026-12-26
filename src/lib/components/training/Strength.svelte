<script lang="ts">
	import { capitalize, longDate } from '#lib/dates.js';
	import { MUSCLES } from '#lib/exercises.js';
	import { duration, num } from '#lib/format.js';
	import { bucketLabel, ticksOf, type View } from '#lib/history.js';
	import { t, tn } from '#lib/i18n/index.js';
	import type { openMeasure } from '#lib/server/fitness.js';
	import Icon from '../Icon.svelte';
	import Legend from '../Legend.svelte';
	import LinkRow from '../LinkRow.svelte';
	import Reading from '../Reading.svelte';

	/** Which kind of strength was done each week or month, and the muscles it reached. */
	let { strength }: { strength: NonNullable<ReturnType<typeof openMeasure>['strength']> } = $props();
	const NAMES = { core: t('Gainage'), legs: t('Jambes'), other: t('Autre') };
	type Cell = (typeof strength.rows)[number]['cells'][number];
	const yearly = $derived(strength.view === 'annee' || strength.view === 'tout');
	/** Up to nine columns leave room for a tick on a phone. */
	const roomy = $derived(!yearly && strength.columns.length <= 9);
	/** The columns of a month are its weeks. */
	const by = $derived<View>(strength.view === 'mois' ? 'trimestre' : strength.view);
	const ticks = $derived(roomy ? strength.columns.map((c) => String(Number(c.from.slice(8)))) : ticksOf(by, strength.columns, 5));
	const markOf = (c: Cell) => (c.done ? 'done' : c.planned ? 'planned' : c.missed ? 'missed' : 'none');
	const said = (c: Cell) => [c.done ? t('{n} fait', { n: c.done }) : '', c.missed ? t('{n} manqué', { n: c.missed }) : '', c.planned ? t('{n} prévu', { n: c.planned }) : ''].filter(Boolean).join(', ') || t('rien');
	const most = $derived(Math.max(1, ...strength.muscles.map((m) => m.sessions)));
	const marks = $derived(new Set(strength.rows.flatMap((r) => r.cells.map(markOf))));
</script>

<section class="card">
	<h2 class="wide-only">{t('Renfo')}</h2>
	<div class="figures">
		<Reading label={t('Au total')} value={String(strength.sessions)} unit={tn(strength.sessions, 'séance', 'séances')}>
			{#if strength.min}{duration(strength.min * 60)}{#if strength.legs !== null}<br />{/if}{/if}
			{#if strength.legs !== null}{strength.legs ? tn(strength.legs, 'Dont {n} pour les jambes', 'Dont {n} pour les jambes') : t('Aucune pour les jambes')}{/if}
		</Reading>
		{#if strength.week !== null}<Reading label={t('Moyenne par semaine')} value={num(strength.week, 1)} unit={tn(strength.week, 'séance', 'séances')} />{/if}
	</div>
	{#if strength.rows.length}
		<table class={['effort', { tight: !roomy }]}>
			<thead><tr><th></th>{#each strength.columns as column, i (column.from)}<th class={{ now: strength.date >= column.from && strength.date <= column.to }} aria-label={bucketLabel(by, column)}><span>{ticks[i]}</span></th>{/each}</tr></thead>
			<tbody>
				{#each strength.rows as row (row.key)}
					<tr><th>{NAMES[row.key]}</th>{#each row.cells as cell, i (i)}
						{const mark = $derived(markOf(cell))}
						<td><span class={['mark', mark]} role="img" aria-label={said(cell)}>{#if yearly}{cell.done || ''}{:else if roomy && mark === 'done'}<Icon name="check" size={16} />{:else if roomy && mark === 'missed'}<Icon name="close" size={14} />{/if}</span></td>
					{/each}</tr>
				{/each}
			</tbody>
		</table>
		<Legend tone="effort" items={[{ shade: 0 as const, label: t('Fait') }, ...(marks.has('missed') ? [{ shade: 2 as const, label: t('Manqué') }] : []), ...(marks.has('planned') ? [{ shade: 3 as const, label: t('Prévu') }] : [])]} />
	{:else}<p class="muted">{t('Pas encore de renfo, ni fait ni prévu.')}</p>{/if}
</section>

{#if strength.muscles.length}
	<section class="card effort">
		<h2>{t('Ce que tu as travaillé')}</h2>
		{#each strength.muscles as m (m.key)}
			<div>
				<div class="head"><span>{t(MUSCLES[m.key])}</span><span>{tn(m.sessions, '{n} séance', '{n} séances')}</span></div>
				<div class="meter"><span style:width="{(100 * m.sessions) / most}%"></span></div>
			</div>
		{/each}
		<p class="small muted">{t('D’après les exercices de tes circuits. Les cuisses et les mollets encaissent les descentes.')}</p>
	</section>
{/if}

{#if strength.next.length}
	<section class="card">
		<h2>{t('La suite')}</h2>
		<div class="rows lines">
			{#each strength.next as s (s.id)}<LinkRow href="/seance/{s.id}" title={s.title} sub={[capitalize(longDate(s.date)), s.rounds ? tn(s.rounds, '{n} tour', '{n} tours') : ''].filter(Boolean).join(', ')} value={s.min ? duration(s.min * 60) : undefined} />{/each}
		</div>
	</section>
{/if}

<style>
	.figures { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
	table { table-layout: fixed; }
	th:first-child { width: 72px; }
	tbody th { font-weight: 600; }
	:is(th, td):not(:first-child) { padding: 4px 0; text-align: center; }
	td, tbody th { border: 0; }
	.now { color: var(--ink); font-weight: 650; }
	.mark { display: grid; place-items: center; width: min(28px, 90%); aspect-ratio: 1; margin: auto; border-radius: 9px; }
	.mark :global(svg) { stroke-width: 3; }
	.done { background: var(--c); color: var(--card); }
	.tight :is(th, td):not(:first-child) { padding: 3px 0; }
	.tight thead span { display: block; width: 0; white-space: nowrap; }
	.tight thead th { text-align: left; }
	.tight .mark { width: min(22px, 84%); border-radius: 30%; font-size: 13px; font-weight: 650; }
	.tight .none { width: 4px; }
	.missed { background: var(--cs); color: var(--c); }
	.planned { border: 1.5px dashed var(--field); }
	.none { width: 6px; border-radius: 50%; background: var(--line); }
	.meter { margin-top: 6px; }
</style>
