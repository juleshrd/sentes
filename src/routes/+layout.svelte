<script lang="ts">
	import '../app.css';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { region, t } from '#lib/i18n/index.js';
	let { children } = $props();

	/** Screens the service worker took from its copies, with their date: the network was too weak. */
	let copies = $state<Record<string, string | undefined>>({});
	const copied = $derived(copies[page.url.pathname + page.url.search]);
	onMount(() => {
		const { dataset } = document.documentElement;
		copies[location.pathname + location.search] = dataset.copy;
		delete dataset.copy;
		navigator.serviceWorker?.addEventListener('message', ({ data }) => (copies[data.page] = data.date));
	});
</script>

<div class="page">{@render children()}</div>
{#if copied}<p class="card dark" role="status">{t('Sans réseau : écran du {when}', { when: new Date(copied).toLocaleString(region(), { dateStyle: 'short', timeStyle: 'short' }) })}</p>{/if}

<style>
	[role] {
		position: fixed;
		z-index: 4;
		bottom: calc(76px + env(safe-area-inset-bottom));
		left: 50%;
		translate: -50%;
		width: max-content;
		padding: 8px 14px;
		font-size: 13px;
		pointer-events: none;
	}
</style>
