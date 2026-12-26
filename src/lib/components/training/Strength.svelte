<script lang="ts">
	import { capitalize, longDate, shortDate } from '#lib/dates.js';
	import { MUSCLES } from '#lib/exercises.js';
	import { duration } from '#lib/format.js';
	import { t, tn } from '#lib/i18n/index.js';
	import type { fitness } from '#lib/server/fitness.js';
	import type { StrengthMark } from '#lib/server/training.js';
	import Icon from '../Icon.svelte';
	import Legend from '../Legend.svelte';
	import LinkRow from '../LinkRow.svelte';
	import Reading from '../Reading.svelte';

	/** Which kind of strength was done each week, and the muscles it reached. */
	let { strength }: { strength: ReturnType<typeof fitness>['strength'] } = $props();
	const NAMES = { core: t('Gainage'), legs: t('Jambes'), other: t('Autre') };
	const SAID: Record<Exclude<StrengthMark, null>, string> = { done: t('fait'), missed: t('manqué'), planned: t('prévu') };
	const most = $derived(Math.max(1, ...strength.muscles.map((m) => m.sessions)));
	const marks = $derived(new Set(strength.rows.flatMap((r) => r.marks)));
</script>

<section class="card">
	<h2 class="wide-only">{t('Renfo')}</h2>
	<Reading label={t('4 dernières semaines')} value={String(strength.sessions)} unit="{tn(strength.sessions, 'séance', 'séances')}{strength.min ? `, ${duration(strength.min * 60)}` : ''}">
		{#if strength.legs !== null}{strength.legs ? tn(strength.legs, 'Dont {n} pour les jambes', 'Dont {n} pour les jambes') : t('Aucune pour les jambes')}{/if}
	</Reading>
	{#if strength.rows.length}
		<table class="effort">
			<thead><tr><th></th>{#each strength.weeks as week (week)}<th class={{ now: week === strength.current }} aria-label={t('Semaine du {date}', { date: shortDate(week) })}>{Number(week.slice(8))}</th>{/each}</tr></thead>
			<tbody>
				{#each strength.rows as row (row.key)}
					<tr><th>{NAMES[row.key]}</th>{#each row.marks as mark, i (i)}<td><span class={['mark', mark ?? 'none']} role="img" aria-label={mark ? SAID[mark] : t('rien')}>{#if mark === 'done'}<Icon name="check" size={16} />{:else if mark === 'missed'}<Icon name="close" size={14} />{/if}</span></td>{/each}</tr>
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
		<p class="small muted">{t('En 4 semaines, d’après les exercices de tes circuits. Les cuisses et les mollets encaissent les descentes.')}</p>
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
	table { table-layout: fixed; }
	th:first-child { width: 72px; }
	tbody th { font-weight: 600; }
	:is(th, td):not(:first-child) { padding: 4px 0; text-align: center; }
	td, tbody th { border: 0; }
	.now { color: var(--ink); font-weight: 650; }
	.mark { display: grid; place-items: center; width: min(28px, 90%); aspect-ratio: 1; margin: auto; border-radius: 9px; }
	.mark :global(svg) { stroke-width: 3; }
	.done { background: var(--c); color: var(--card); }
	.missed { background: var(--cs); color: var(--c); }
	.planned { border: 1.5px dashed var(--field); }
	.none { width: 6px; border-radius: 50%; background: var(--line); }
	.meter { margin-top: 6px; }
</style>
