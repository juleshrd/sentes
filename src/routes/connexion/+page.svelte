<script lang="ts">
	import { onMount } from 'svelte';
	import { t } from '#lib/i18n/index.js';
	import Header from '#lib/components/Header.svelte';
	import Welcome from '#lib/components/Welcome.svelte';
	let { form } = $props();
	// Signed out: the copies of the screens kept on this device go too.
	onMount(() => { void globalThis.caches?.delete('pages'); });
</script>

<svelte:head><meta name="description" content={t('Ton entraînement, sur ton serveur')} /></svelte:head>

<Welcome>
	<div class="center">
		<Header title={t('Content de te revoir')} sub="Sentes" />
		<form class="card" method="post">
			<label for="password">{t('Mot de passe')}</label>
			<input id="password" name="password" type="password" autocomplete="current-password" required />
			{#if form?.message}<p class="error" role="alert">{form.message}</p>{/if}
			<button class="btn">{t('Entrer')}</button>
		</form>
	</div>
</Welcome>

<style>
	.center { margin: auto 0; display: flex; flex-direction: column; gap: 12px; }
</style>
