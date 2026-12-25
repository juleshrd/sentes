<script lang="ts">
	import { t, tn } from '#lib/i18n/index.js';
	import { shortDate, weekStart } from '#lib/dates.js';
	import { duration } from '#lib/format.js';
	interface Props { weeks: { start: string; planned: number; done: number }[]; races: { date: string }[]; today: string; shown?: string }
	let { weeks, races, today, shown }: Props = $props();
	const current = $derived(weekStart(today));
	const peak = $derived(Math.max(1, ...weeks.map((w) => Math.max(w.planned, w.done))));
	const raceWeeks = $derived(new Set(races.map((r) => weekStart(r.date))));
</script>

<section class="card">
	<div class="head"><h2>{t('La saison')}</h2><span>{tn(weeks.length, '{n} semaine', '{n} semaines')}</span></div>
	<div>
		<div class="season" role="img" aria-label={t('Volume prévu par semaine, {time} au plus fort', { time: duration(peak * 60) })}>
			{#each weeks as w (w.start)}
				{const past = $derived(w.start < current)}
				{const minutes = $derived(past ? w.done : w.planned)}
				<a href="/plan?semaine={w.start}" tabindex="-1" aria-hidden="true" title={t(past ? 'Semaine du {date}, {time} faites' : 'Semaine du {date}, {time} prévues', { date: shortDate(w.start), time: duration(minutes * 60) })}>
					<span class={{ past, now: w.start === current, shown: w.start === shown && shown !== current }} style:height="calc((100% - 11px) * {Math.max(0.03, minutes / peak)})"></span>
					<i class={{ race: raceWeeks.has(w.start) }}></i>
				</a>
			{/each}
		</div>
		<div class="ends small muted"><span>{shortDate(weeks[0].start)}</span><span>{shortDate(weeks.at(-1)!.start)}</span></div>
	</div>
	<ul class="small muted">
		<li><i class="key past"></i>{t('Fait')}</li>
		<li><i class="key now"></i>{t('Cette semaine')}</li>
		<li><i class="key"></i>{t('Prévu')}</li>
		{#if raceWeeks.size}<li><i class="race"></i>{t('Course')}</li>{/if}
	</ul>
</section>

<style>
	.season { display: flex; height: 132px; }
	a { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; }
	/* The bar takes its share of the height left above the row of race marks. */
	a span { flex: none; width: 74%; max-width: 40px; border-radius: min(6px, 30%); }
	a i { flex: none; margin-top: 5px; }
	i { width: 6px; height: 6px; border-radius: 50%; }
	.race { background: var(--ink); }
	:is(a span, .key) { background: color-mix(in srgb, var(--muted) 32%, var(--card)); }
	:is(a span, .key).past { background: var(--rec); }
	:is(a span, .key).now { background: var(--accent); }
	a span.shown { background: var(--ink); }
	a:hover span { filter: brightness(0.88); }
	ul { display: flex; flex-wrap: wrap; gap: 4px 16px; padding: 0; list-style: none; }
	li { display: flex; align-items: center; gap: 6px; }
	.key { width: 10px; height: 10px; border-radius: 3px; }
	.ends { display: flex; justify-content: space-between; margin-top: 6px; }
	.ends span { all: unset; }
	.head span { all: unset; font-size: 13px; color: var(--muted); }
	@media (min-width: 1000px) and (min-height: 500px) { .season { height: 172px; } }
</style>
