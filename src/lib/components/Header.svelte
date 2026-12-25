<script lang="ts">
	import { t } from '#lib/i18n/index.js';
	import { afterNavigate } from '$app/navigation';
	import Icon from './Icon.svelte';
	/** `gear` opens the settings from the main screens of a phone: a computer has them in its side navigation. */
	let { title, sub, back, gear = false }: { title: string; sub?: string; back?: string; gear?: boolean } = $props();
	/** Coming from a list, go back to it as it was: same filter, same week, same place on the page. */
	let list = $state<string | null>(null);
	afterNavigate(({ from }) => {
		list = back && from && /^\/((seances|plan|plan\/saison|course|nutrition|forme)?)$/.test(from.url.pathname) ? from.url.pathname + from.url.search : null;
	});
	function goBack(event: MouseEvent) {
		if (!list || event.button || event.metaKey || event.ctrlKey || event.shiftKey) return;
		event.preventDefault();
		history.back();
	}
</script>

<svelte:head><title>{title} · Sentes</title></svelte:head>
<header>
	<div>
		<h1>{title}</h1>
		{#if sub}<p class="muted">{sub}</p>{/if}
	</div>
	{#if back}<a class={['icon-btn', 'back', { top: back === '/' }]} href={list ?? back} onclick={goBack} aria-label={t('Retour')}><Icon name="back" size={20} /></a>{/if}
	{#if gear}<a class="icon-btn gear" href="/reglages" aria-label={t('Réglages')}><Icon name="settings" size={21} /></a>{/if}
</header>

<style>
	header { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 0 2px 5px; }
	p { margin-top: 4px; }
	.icon-btn { background: transparent; }
	.back { order: -1; margin-left: -12px; }
	.gear { margin-right: -10px; color: var(--muted); }
	div { flex: 1; min-width: 0; }
	@media (min-width: 760px) and (min-height: 500px) {
		header { padding-bottom: 4px; }
		/* The side navigation already leads there. */
		.top, .gear { display: none; }
	}
</style>
