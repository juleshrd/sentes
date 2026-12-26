<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import Fold from '#lib/components/Fold.svelte';
	import Copy from '#lib/components/Copy.svelte';
	import { num } from '#lib/format.js';
	import type { Launch } from '#lib/launch.js';
	import { t } from '#lib/i18n/index.js';
	import type { VersionStatus } from '#lib/server/version.js';
	let { status }: { status: VersionStatus } = $props();
	const COMMAND = 'docker compose pull && docker compose up -d';
	let launch = $state<Launch | null>(null);
	onMount(() => {
		try { launch = JSON.parse(localStorage.getItem('launch') ?? 'null'); } catch {}
		if (status.unseen) void fetch('/nouveautes', { method: 'POST' }).catch(() => undefined);
	});
</script>

{#snippet list(notes: string[])}
	{#if notes.length}<ul>{#each notes as note (note)}<li>{note}</li>{/each}</ul>{/if}
{/snippet}

<Fold id="version" order={1} title={t('Version')} open={!!status.update} note="{status.version}{status.channel === 'experimental' ? ` · ${t('expérimentale')}${status.commit ? ` · ${status.commit}` : ''}` : ''}">
	{#if status.update}
		<p class="strong">{t('Sentes {version} est disponible', { version: status.update.version })}</p>
		{@render list(status.update.notes)}
		<p class="muted">{t('Lance cette commande sur ton serveur, ou redéploie depuis ta plateforme. Tes données sont copiées avant la mise à jour.')}</p>
		<p class="code">{COMMAND}</p>
		<Copy text={COMMAND} label={t('Copier la commande')} />
		<a class="btn plain" href={status.update.url} target="_blank" rel="noreferrer">{t('Voir sur GitHub')}</a>
	{:else if status.notes.length}
		<p class="strong">{t('Quoi de neuf dans Sentes {version}', { version: status.version })}</p>
		{@render list(status.notes)}
	{/if}
	{#if launch}<p>{t('Dernière ouverture sur cet appareil : affichée en {shown} s, à jour en {ready} s.', { shown: num(launch.shown, 2), ready: num(launch.ready, 2) })}
		{#if launch.server !== undefined}{launch.saved ? t('Ouverte depuis la copie gardée ici, puis réponse du serveur en {n} s.', { n: num(launch.server, 2) }) : t('Ouverte depuis le serveur, qui a répondu en {n} s.', { n: num(launch.server, 2) })}{/if}</p>{/if}
	{#if status.channel === 'experimental'}
		<p class="muted">{t('Version expérimentale : cette app reçoit chaque changement avant les versions publiées.')}</p>
	{:else}
		<p class="small muted">{status.checking ? t('Une fois par jour, l’app demande à GitHub s’il existe une version plus récente. Rien sur toi n’est envoyé.') : t('L’app ne cherche plus les nouvelles versions.')}</p>
		<form method="post" action="?/version_check" {@attach enhance()}>
			<input type="hidden" name="on" value={status.checking ? '' : '1'} />
			<button class="btn plain">{status.checking ? t('Ne plus chercher les nouvelles versions') : t('Chercher les nouvelles versions')}</button>
		</form>
	{/if}
</Fold>

<style>
	ul { margin: 0; padding-left: 20px; display: grid; gap: 6px; }
</style>
