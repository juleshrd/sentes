<script lang="ts">
	import { enhance } from '$app/forms';
	import { untrack } from 'svelte';
	import { t } from '#lib/i18n/index.js';

	/** The choice of a watch, then the way to connect it. */
	interface Props { brand?: string; message?: string; submit: string; connected?: boolean }
	let { brand, message, submit, connected = false }: Props = $props();
	let chosen = $state(untrack(() => (brand === 'coros' ? 'coros' : 'garmin')));
	// A message is about the watch chosen when it came.
	const first = untrack(() => chosen);
</script>

<h2 id="brand">{t('Tu as une Garmin ou une COROS ?')}</h2>
<div class="brands" role="group" aria-labelledby="brand">
	<button type="button" aria-pressed={chosen === 'garmin'} onclick={() => (chosen = 'garmin')}>Garmin</button>
	<button type="button" aria-pressed={chosen === 'coros'} onclick={() => (chosen = 'coros')}>COROS <span class="small muted">{t('bêta')}</span></button>
</div>

{#if chosen === 'garmin'}
	<form method="post" action="?/key" {@attach enhance()}>
		<ol>
			<li><a href="https://connect.garmin.com/app/settings/personalApiToken" target="_blank" rel="noreferrer">{t('Ouvre Garmin Connect sur le web, page « Personal API Key ».')}</a></li>
			<li>{t('Crée une clé. Un an évite d’y revenir trop vite.')}</li>
			<li>{t('Colle-la ici. Elle est chiffrée sur ton serveur.')}</li>
		</ol>
		<label for="key">{connected && brand === 'garmin' ? t('Nouvelle clé') : t('Clé Garmin')}</label>
		<input id="key" name="key" type="password" autocomplete="off" required />
		{#if message && first === 'garmin'}<p class="error" role="alert">{message}</p>{/if}
		<button class="btn">{submit}</button>
	</form>
{:else}
	<!-- Not enhanced: it leads to COROS's own site. -->
	<form method="post" action="?/coros">
		<p>{t('Connecte-toi sur le site de COROS et accepte. Sentes ne voit pas ton mot de passe.')}</p>
		<p class="small muted">{t('Nouveau, et pas encore essayé avec une vraie montre. Un chiffre manque ou semble faux ? Signale-le sur GitHub.')}</p>
		<details class="small muted">
			<summary>{t('COROS ne reconnaît pas ton compte ?')}</summary>
			<label for="region">{t('Région du compte')}</label>
			<select id="region" name="region">
				<option value="auto">{t('Automatique')}</option>
				<option value="eu">{t('Europe')}</option>
				<option value="us">{t('États-Unis et autres pays')}</option>
				<option value="cn">{t('Chine continentale')}</option>
			</select>
		</details>
		{#if message && first === 'coros'}<p class="error" role="alert">{message}</p>{/if}
		<button class="btn">{connected && brand === 'coros' ? t('Se reconnecter à COROS') : t('Continuer avec COROS')}</button>
	</form>
{/if}

<style>
	.brands { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
	.brands button { min-height: 54px; padding: 8px 12px; border-radius: 15px; border: 1px solid var(--line); background: var(--card); color: var(--ink); font: inherit; font-weight: 600; }
	.brands [aria-pressed='true'] { border: 2px solid var(--ink); }
	form { display: flex; flex-direction: column; gap: 14px; }
	ol { padding-left: 22px; display: flex; flex-direction: column; gap: 8px; }
	summary { min-height: 44px; padding-block: 11px; cursor: pointer; }
	select { width: 100%; min-height: 50px; margin-top: 8px; padding: 0 14px; border: 1px solid var(--field); border-radius: 10px; background: var(--card); color: var(--ink); font: inherit; font-size: 17px; }
</style>
