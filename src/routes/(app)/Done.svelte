<script lang="ts">
	/** After training: enjoy it, tell it, then see what is next. */
	import type { Snippet } from 'svelte';
	import { t, tn } from '#lib/i18n/index.js';
	import { duration, list, num } from '#lib/format.js';
	import { typeLabel } from '#lib/labels-base.js';
	import type { Reward } from '#lib/rewards.js';
	import Icon from '#lib/components/Icon.svelte';
	import LinkRow from '#lib/components/LinkRow.svelte';
	import Stats from '#lib/components/Stats.svelte';
	import Planned from './Planned.svelte';
	import type { PageData } from './$types.js';
	interface Props {
		data: PageData;
		latest: NonNullable<PageData['latest']>;
		/** Not opened yet. */
		reward: Reward | null;
		open: (reward: Reward) => void;
		tell: Snippet; weekCard: Snippet; attention: Snippet;
	}
	let { data, latest, reward, open, tell, weekCard, attention }: Props = $props();
	const left = $derived(data.sessions.filter((s) => !s.done && s.type !== 'Repos'));
	const others = $derived(data.sessions.filter((s) => s.done && s.id !== latest.sessionId));
	const extra = $derived(data.extra.filter((a) => latest.sessionId || a.id !== latest.activityId));
	const next = $derived(data.tomorrow.find((s) => s.type !== 'Repos') ?? data.tomorrow[0]);
	const coach = $derived(data.coach?.date === data.date ? data.coach : null);
	const figures = $derived([
		...(latest.km ? [{ value: num(latest.km, 1), unit: 'km', label: t('distance') }] : []),
		...(latest.minutes ? [{ value: duration(latest.minutes * 60), label: t('temps') }] : []),
		...(latest.pace ? [{ value: latest.pace, unit: '/km', label: t('allure') }] : latest.gain_m ? [{ value: num(latest.gain_m), unit: 'm', label: 'D+' }] : latest.hr ? [{ value: num(latest.hr), unit: 'bpm', label: t('FC moyenne') }] : [])
	]);
</script>

<div class="cols">
	<div class="col">
		<section class="hero landscape">
			<p>{t('Séance terminée')} · {latest.type ? typeLabel(latest.type) : t('hors plan')}</p>
			<div class="top">
				<h2>{latest.title}</h2>
				{#if latest.path}<svg viewBox="0 0 160 110" aria-hidden="true"><path d={latest.path} /></svg>{/if}
			</div>
			{#if latest.companions.length}<p>{t('Avec {names}', { names: list(latest.companions) })}</p>{/if}
			{#if figures.length}<div class="figures"><Stats items={figures} /></div>{/if}
			{#if reward}<button type="button" class="btn" onclick={() => open(reward)}>{reward.raceReplay ? t('Revivre ma course') : reward.skills.some((s) => s.levels.some((l) => l.fresh)) ? t('Découvrir mes paliers') : t('Découvrir mon bilan')}</button>
			{:else}<a class="btn" href={latest.sessionId ? `/seance/${latest.sessionId}` : `/activite/${latest.activityId}`}>{t('Voir la séance')}</a>{/if}
		</section>
		{#if latest.discovery}
			{const d = $derived(latest.discovery)}
			<a class="card found" href="/carte?sortie={encodeURIComponent(d.id)}">
				<svg viewBox="0 0 104 84" aria-hidden="true"><path class="mist" d={d.path} /><path class="old" d={d.path} /><path d={d.fresh} /></svg>
				<span><span class="strong">{t('{n} km de chemins nouveaux', { n: num(d.fresh_m / 1000, 1) })}</span><span class="small muted">{!d.place ? t('Ta carte s’agrandit') : d.others ? tn(d.others, '{place} et {n} autre lieu', '{place} et {n} autres lieux', { place: d.place }) : d.place}</span></span>
				<Icon name="next" size={19} />
			</a>
		{/if}
		{@render tell()}
		{#if coach}<a class="card coach" href="/seance/{coach.id}"><h2>{t('Le mot du coach')}</h2><p>{coach.coach}</p></a>{/if}
		{#each left as session (session.id)}<Planned label={t('Encore au programme')} {session} quiet={reward !== null} stake={data.stakes[session.id]} />{/each}
		{#if others.length || extra.length}
			<section class="card" style="--o: 3">
				<h2>{t('Aussi aujourd’hui')}</h2>
				<div class="rows lines">
					{#each others as s (s.id)}<LinkRow href="/seance/{s.id}" title={s.title} sub="{typeLabel(s.type)} · {t('terminé')}" value={s.km ? `${num(s.km, 1)} km` : s.actual_min ? duration(s.actual_min * 60) : undefined} />{/each}
					{#each extra as a (a.id)}<LinkRow href="/activite/{a.id}" title={a.name} sub={t('hors plan')} value={duration(a.duration_s)} />{/each}
				</div>
			</section>
		{/if}
	</div>
	<div class="col">
		{@render weekCard()}
		{@render attention()}
		{#if next}
			<section class="card" style="--o: 3">
				<h2>{data.pastMidnight ? t('Au réveil') : t('Demain')}</h2>
				<div class="rows lines"><LinkRow href="/seance/{next.id}" title={next.title} sub={next.type === 'Repos' ? undefined : typeLabel(next.type)} value={next.planned_min ? duration(next.planned_min * 60) : undefined} /></div>
			</section>
		{/if}
	</div>
</div>

<style>
	.found { flex-direction: row; align-items: center; gap: 14px; padding: 10px 14px 10px 10px; text-decoration: none; }
	.found > span { flex: 1; min-width: 0; }
	.found span span { display: block; }
	.found svg:first-child { width: 104px; border-radius: 11px; background: light-dark(#dde5ed, #12151a); }
	.found .mist { stroke: light-dark(#d9e4d0, #17241d); stroke-width: 15; }
	.found .old { stroke: var(--muted); stroke-width: 1.5; }
	.coach { text-decoration: none; }
	.top { display: flex; align-items: center; gap: 12px; }
	.top h2 { flex: 1; min-width: 0; }
	.top svg { flex: none; width: 112px; }
	path { fill: none; stroke: var(--accent); stroke-width: 3; stroke-linejoin: round; stroke-linecap: round; }
	.figures { --muted: color-mix(in srgb, currentColor 80%, transparent); }
	@media (min-width: 760px) and (min-height: 500px) {
		/* Clear of the ridges. */
		.hero > * { max-width: 47%; }
		.top svg { width: 84px; }
	}
</style>
