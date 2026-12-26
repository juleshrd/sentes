<script lang="ts">
	/** A week looked back on: the figures next to the usual ones, then what the assistant makes of them. */
	import { t, tn } from '#lib/i18n/index.js';
	import { shortDate } from '#lib/dates.js';
	import { duration, num } from '#lib/format.js';
	import Ask from '#lib/components/Ask.svelte';
	import type { PageData } from './$types.js';
	let { report }: { report: NonNullable<PageData['report']> } = $props();
	const usual = $derived(report.usual);
	const review = $derived(report.review);
	const compared = (value: string | 0 | null) => (value ? t('{value} d’habitude', { value }) : '');
	const figures = $derived([
		{
			label: t('Séances'), tone: '', value: report.total ? t('{done} sur {total}', { done: report.done, total: report.total }) : null,
			sub: report.missed.length ? tn(report.missed.length, '{n} manquée', '{n} manquées') : report.done === report.total ? t('Tout est fait') : ''
		},
		{ label: t('Durée'), tone: '', value: report.done_min ? duration(report.done_min * 60) : null, sub: compared(usual.done_min && duration(usual.done_min * 60)) },
		{ label: t('Ressenti'), tone: 'rec', value: report.rating === null ? null : `${num(report.rating, 1)}/10`, sub: compared(usual.rating && num(usual.rating, 1)) },
		{ label: t('Sommeil'), tone: 'sleep', value: report.sleep_s && duration(report.sleep_s), sub: compared(usual.sleep_s && duration(usual.sleep_s)) }
	].filter((f) => f.value));
	const from = $derived(shortDate(report.start));
</script>

<section class="card" id="bilan">
	<h2>{t('Bilan de la semaine')}</h2>
	<div class="body">
		<dl>
			{#each figures as f (f.label)}
				<div class={f.tone}><dt class="small">{f.label}</dt><dd><strong>{f.value}</strong>{#if f.sub}<span class="small muted">{f.sub}</span>{/if}</dd></div>
			{/each}
		</dl>
		{#if review}
			<div class="words">
				<p class="text">{review.text}</p>
				{#if review.adjust}<p class="adjust"><strong>{t('Pour la suite.')}</strong> {review.adjust}</p>{/if}
				{#if report.awaits}<Ask label={t('Préparer cet ajustement')} text={t('Prépare l’ajustement que tu suggères dans mon bilan de la semaine du {date}, et propose-le-moi dans Sentes.', { date: from })} />{/if}
				{#if review.author}<p class="small muted">{t('Écrit par {name}', { name: review.author })}</p>{/if}
			</div>
		{:else if report.latest}
			<div class="words"><Ask label={t('Demander mon bilan')} text={t('Fais le bilan de ma semaine du {date}, enregistre-le dans Sentes et dis-moi si le plan doit changer.', { date: from })} /></div>
		{/if}
	</div>
</section>

<style>
	.body { display: flex; flex-direction: column; gap: 18px; }
	dl { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px 12px; }
	dt { color: var(--c, var(--muted)); font-weight: 550; }
	dd > * { display: block; }
	dd strong { font-size: 22px; font-weight: 650; letter-spacing: -0.035em; line-height: 1.25; }
	.words { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
	.text { white-space: pre-line; }
	.adjust { padding: 10px 12px; border-radius: 12px; background: var(--soft); }
	@media (min-width: 1000px) and (min-height: 500px) {
		.body { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); align-items: start; gap: 18px 40px; }
		.body:not(:has(.words)) { grid-template-columns: minmax(0, 1fr); }
		.body:not(:has(.words)) dl { grid-template-columns: repeat(4, minmax(0, 1fr)); }
	}
</style>
