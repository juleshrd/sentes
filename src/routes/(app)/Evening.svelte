<script lang="ts">
	/** Before bed: when to sleep, what comes tomorrow, what was done today. */
	import type { Snippet } from 'svelte';
	import { t, tn } from '#lib/i18n/index.js';
	import { duration, exact, num } from '#lib/format.js';
	import { NIGHT_HOURS } from '#lib/moment.js';
	import LinkRow from '#lib/components/LinkRow.svelte';
	import Planned from './Planned.svelte';
	import type { PageData } from './$types.js';
	let { data, tell, attention }: { data: PageData; tell: Snippet; attention: Snippet } = $props();
	const training = $derived(data.sessions.filter((s) => s.type !== 'Repos'));
	const planned = $derived(data.tomorrow.filter((s) => s.type !== 'Repos'));
	const tomorrow = $derived(planned.length ? planned : data.tomorrow.slice(0, 1));
	const { count, streak } = $derived(data);
</script>

<div class="cols">
	<div class="col">
		<section class="hero landscape dusk">
			{#if data.tonight && data.tonight.left_min !== null}
				<p>{t('Si tu t’endors maintenant')}</p>
				<p class="huge">{duration(data.tonight.left_min * 60)}</p>
				<p>{t('de sommeil avant ton lever de {time}.', { time: data.tonight.wake })}</p>
			{:else if data.tonight}
				<p>{t('Extinction des feux')}</p>
				<p class="huge">{data.tonight.bed}</p>
				<p>{t('Pour dormir {n} h avant ton lever de {time}.', { n: NIGHT_HOURS, time: data.tonight.wake })}</p>
			{:else}
				<h2>{t('Bonne nuit')}</h2>
			{/if}
		</section>
		{#each tomorrow as session (session.id)}<Planned label={data.pastMidnight ? t('Au réveil') : t('Demain')} {session} quiet stake={data.stakes[session.id]} />{/each}
	</div>
	<div class="col">
		{#if training.length || data.extra.length || streak || data.steps}
			<section class="card" style="--o: 1">
				<h2>{t('Ta journée')}</h2>
				<div class="rows lines">
					{#each training as s (s.id)}
						<LinkRow href="/seance/{s.id}" icon={s.done ? 'check' : 'day'} tone={s.done ? 'rec' : undefined} title={s.title}
							sub={s.done ? [s.km && `${num(s.km, 1)} km`, s.actual_min && duration(s.actual_min * 60), s.rating !== null && t('ressenti {n}/10', { n: exact(s.rating) })].filter(Boolean).join(' · ') : t('Pas encore faite')} />
					{/each}
					{#each data.extra as a (a.id)}<LinkRow href="/activite/{a.id}" icon="check" tone="rec" title={a.name} sub="{duration(a.duration_s)} · {t('hors plan')}" />{/each}
					{#if streak}<LinkRow href="/course#paliers" icon="layers" tone="effort" title={tn(streak.count, '{n} jour de série', '{n} jours de série')} sub={count.target ? t('{done} sur {total} séances cette semaine.', { done: count.done, total: count.target }) : undefined} />{/if}
					{#if data.steps}<LinkRow href="/forme/pas" icon="run" tone="food" title={t('{n} pas', { n: num(data.steps) })} />{/if}
				</div>
			</section>
		{/if}
		<div class="tell" style="--o: 1">{@render tell()}</div>
		{@render attention()}
	</div>
</div>

<style>
	.tell:empty { display: none; }
</style>
