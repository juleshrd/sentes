<script lang="ts">
	import { t, tn } from '#lib/i18n/index.js';
	import { onMount } from 'svelte';
	import { refreshAll } from '$app/navigation';
	import { capitalize, monthYear } from '#lib/dates.js';
	import { duration, num } from '#lib/format.js';
	import { FILTERS, type Filter, type JournalMonth } from '#lib/journal.js';
	import { TAG_LABELS } from '#lib/labels.js';
	import CalendarTabs from '#lib/components/CalendarTabs.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Header from '#lib/components/Header.svelte';
	import PastImport from '#lib/components/PastImport.svelte';
	import JournalCard from '#lib/components/JournalCard.svelte';
	let { data } = $props();
	const waiting = $derived(data.months.some((m) => m.entries.some((e) => e.waiting)));
	const address = (filter: Filter | null, pages?: number, companion?: string | null, note?: string | null) => {
		const query = new URLSearchParams({ ...(filter && { type: filter }), ...(companion && { avec: companion }), ...(note && { note }), ...(pages && { pages: String(pages) }) }).toString();
		return `/seances${query && `?${query}`}`;
	};
	const summary = ({ sessions, seconds, run_m, other_m }: JournalMonth['total']) => [
		tn(sessions, '{n} séance', '{n} séances'), seconds ? duration(seconds) : '',
		run_m ? t('{n} km courus', { n: num(run_m / 1000) }) : other_m ? `${num(other_m / 1000, 1)} km` : ''
	].filter(Boolean).join(' · ');

	/** On a phone the row scrolls: keep the chosen filter in sight. */
	const reveal = (chosen: boolean) => (link: HTMLElement) => {
		const row = link.parentElement!;
		if (chosen) row.scrollLeft = link.offsetLeft - (row.clientWidth - link.offsetWidth) / 2;
	};

	onMount(() => {
		// Sessions and routes come little by little: show them as they land, less often for the older ones.
		let left = 40;
		const timer = setInterval(async () => {
			if (left-- <= 0 || (!data.sync.syncing && !data.past)) return clearInterval(timer);
			if (!data.sync.syncing && left % 5) return;
			await refreshAll();
		}, 3000);
		return () => clearInterval(timer);
	});
</script>

{#snippet chip(filter: Filter | null, label: string, count: number, companion: string | null = null, note: string | null = null)}
	{const chosen = $derived(data.filter === filter && data.companion === companion && data.note === note)}
	<a href={address(filter, undefined, companion, note)} aria-current={chosen ? 'true' : undefined} data-sveltekit-noscroll data-sveltekit-replacestate data-sveltekit-keepfocus {@attach reveal(chosen)}>
		{label}<span>{num(count)}</span>
	</a>
{/snippet}

<Header title={t('Calendrier')} gear />
<CalendarTabs />
{#if data.map}
	<a class="card atlas" href="/carte">
		<svg viewBox="0 0 88 60" aria-hidden="true"><path class="mist" d={data.map.path} /><path d={data.map.path} /></svg>
		<span><span class="strong">{t('Ma carte')}</span><span class="small muted">{t('{n} km de chemins découverts', { n: num(data.map.total_m / 1000) })}</span></span>
		<Icon name="next" size={19} />
	</a>
{/if}

{#if data.total}
	<a class="card wrap" href="/wrapped">
		<span><span class="strong">{t('Mon année en images')}</span><span class="small muted">{t('Kilomètres, records, chemins fétiches : à revivre et à partager.')}</span></span>
		<Icon name="next" size={19} />
	</a>
	<nav class="filters" aria-label={t('Filtrer les séances')}>
		{@render chip(null, t('Toutes'), data.total)}
		{#if data.companion}{@render chip(null, t('Avec {names}', { names: data.companion }), data.matching, data.companion)}{/if}
		{#if data.note}{@render chip(null, t(TAG_LABELS[data.note]), data.matching, null, data.note)}{/if}
		{#each data.counts as { id, count } (id)}{@render chip(id, t(FILTERS[id]), count)}{/each}
	</nav>
{/if}
{#if data.past}<PastImport past={data.past} />{/if}
{#if waiting && !data.past && data.sync.name && data.sync.track_error && !data.sync.syncing}
	<p class="card effort note" role="status">{t('{name} n’a pas donné toutes les traces. L’app réessaie seule à la prochaine synchronisation.', { name: data.sync.name! })}</p>
{/if}
<div class="months full-width">
	{#each data.months as { month, total, entries } (month)}
		<section>
			<div class="month"><h2>{capitalize(monthYear(`${month}-01`))}</h2><p class="small muted">{summary(total)}</p></div>
			<div class="grid">{#each entries as entry (entry.key)}<JournalCard {entry} />{/each}</div>
		</section>
	{:else}
		<div class="card">
			{#if !data.total}
				<h2>{t('Aucune séance pour l’instant')}</h2>
				<p class="muted">{data.sync.connected ? t('Elles arrivent avec la prochaine synchronisation de ta montre.') : t('Connecte ta montre, et toutes tes séances arrivent avec leur tracé, depuis la première.')}</p>
				{#if !data.sync.connected}<a class="btn" href="/reglages#garmin">{t('Connecter ma montre')}</a>{/if}
			{:else if data.filter === 'competitions'}
				<h2>{t('Pas encore de compétition')}</h2>
				<p class="muted">{t('Tes courses avec dossard se rangeront ici une fois courues. S’il en manque une ancienne, donne son nom et sa date à ton assistant.')}</p>
				<a class="btn plain" href="/course">{t('Voir mes objectifs')}</a>
			{:else}
				<h2>{t('Rien dans cette catégorie')}</h2>
				<p class="muted">{t('Tes prochaines séances de ce type se rangeront ici.')}</p>
				<a class="btn plain" href="/seances">{t('Voir toutes les séances')}</a>
			{/if}
		</div>
	{/each}
</div>
{#if data.next}<a class="btn plain" href={address(data.filter, data.next, data.companion, data.note)} data-sveltekit-noscroll data-sveltekit-replacestate>{t('Voir plus')}</a>{/if}

<style>
	.wrap { flex-direction: row; align-items: center; gap: 14px; padding: 12px 14px; text-decoration: none; }
	.wrap > span { flex: 1; min-width: 0; }
	.wrap span span { display: block; }
	.atlas { flex-direction: row; align-items: center; gap: 14px; padding: 8px 14px 8px 8px; text-decoration: none; }
	.atlas > span { flex: 1; min-width: 0; }
	.atlas span span { display: block; }
	.atlas svg:first-child { flex: none; width: 88px; border-radius: 10px; background: light-dark(#dde5ed, #12151a); }
	.atlas path { fill: none; stroke: var(--ink); stroke-width: 1; stroke-linejoin: round; stroke-linecap: round; }
	.atlas .mist { stroke: light-dark(#d9e4d0, #1d2f26); stroke-width: 9; }
	.note { background: var(--cs); }
	.filters { position: relative; display: flex; gap: 8px; margin: 0 -16px; padding: 3px 16px; overflow-x: auto; scrollbar-width: none; }
	.filters::-webkit-scrollbar { display: none; }
	.filters a { flex: none; display: flex; align-items: center; gap: 7px; min-height: 44px; padding: 0 14px; border-radius: 12px; background: var(--card); box-shadow: var(--surface); font-size: 15px; font-weight: 550; text-decoration: none; white-space: nowrap; }
	.filters span { color: var(--muted); font-size: 13px; font-weight: 500; }
	.filters [aria-current] { background: var(--ink); color: var(--card); }
	.filters [aria-current] span { color: inherit; opacity: 0.7; }
	@media (hover: hover) { .filters a:not([aria-current]):hover { box-shadow: 0 0 0 1.5px var(--field); } }
	.months { display: flex; flex-direction: column; gap: 26px; }
	section { display: flex; flex-direction: column; gap: 12px; }
	.month { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 2px 12px; padding: 4px 2px 0; }
	.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 138px), 1fr)); gap: 12px; }
	.card { max-width: 760px; }
	@media (min-width: 760px) and (min-height: 500px) {
		.filters { flex-wrap: wrap; margin: 0; padding: 0; overflow: visible; }
		.filters a { min-height: 40px; }
		.months { gap: 34px; }
	}
	@media (min-width: 860px) { .grid { grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 16px; } }
</style>
