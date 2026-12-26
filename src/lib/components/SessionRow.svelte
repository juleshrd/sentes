<script lang="ts">
	import { t } from '#lib/i18n/index.js';
	import { typeLabel, typeTone } from '#lib/labels-base.js';
	import { capitalize, weekdayDay } from '#lib/dates.js';
	import { duration, exact, num } from '#lib/format.js';
	import type { SessionView } from '#lib/server/overview.js';
	/** `instead`: done on a day planned as rest. */
	let { session: s, today, instead = false }: { session: SessionView; today: string; instead?: boolean } = $props();
	const tone = $derived(typeTone(s.type));
	const figure = $derived(
		s.done
			? s.km ? `${num(s.km, 1)} km` : s.actual_min ? duration(s.actual_min * 60) : ''
			: s.planned_min ? duration(s.planned_min * 60) : ''
	);
</script>

<a class="line" href="/seance/{s.id}" aria-current={s.date === today ? 'date' : undefined}>
	<span class="date">{capitalize(weekdayDay(s.date))}</span>
	<span>
		<span class="title">{s.title}</span>
		<span class="small {tone}" style:color={tone ? 'var(--c)' : 'var(--muted)'}>
			{[s.title.startsWith(typeLabel(s.type)) ? '' : typeLabel(s.type), figure, s.planned_gh ? `${s.planned_gh} g/h` : '', s.original ? t('adaptée') : '', instead ? t('repos prévu') : ''].filter(Boolean).join(' · ')}
		</span>
	</span>
	{#if s.rating !== null}<span class="mark strong" aria-label={t('Ressenti {score} sur 10', { score: exact(s.rating) })}>{exact(s.rating)}<small>/10</small></span>
	{:else if s.done}<span class="mark" aria-label={t('Faite, sans ressenti')}>✓</span>
	{:else if s.type !== 'Repos' && s.date < today}<span class="small muted">{t('pas faite')}</span>
	{:else}<span></span>{/if}
</a>

<style>
	.line { display: grid; grid-template-columns: 62px minmax(0, 1fr) auto; gap: 12px; align-items: center; min-height: 58px; padding: 8px 0; text-decoration: none; }
	.date { font-size: 15px; white-space: nowrap; color: var(--muted); }
	[aria-current] .date { color: var(--ink); font-weight: 650; }
	.line:hover .title { color: var(--rec); }
	.title { display: block; font-weight: 580; }
	small { font-size: 13px; font-weight: 500; }
	.mark { min-width: 38px; text-align: center; padding: 6px 8px; border-radius: 8px; background: var(--rec-soft); color: var(--rec); }
</style>
