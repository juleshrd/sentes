<script lang="ts">
	import { t } from '#lib/i18n/index.js';
	import Header from '#lib/components/Header.svelte';
	import Welcome from '#lib/components/Welcome.svelte';
	let { data } = $props();
</script>

<Welcome>
	<div class="center">
		<Header title={t('Connecter {name} ?', { name: data.name })} sub={t('Tu reviendras ensuite sur {host}', { host: data.host })} />
		<p class="small muted url">{data.redirectUri}</p>
		<form class="card" method="post">
			<ul>
				{#if data.scopes.includes('read')}<li>{t('Il lira tes séances, ton sommeil, ta forme, tes courses et ta nutrition.')}</li>{/if}
				{#if data.scopes.includes('write')}
					<li>{t('Il notera ce que tu lui racontes.')}</li>
					<li>{t('Il proposera des changements de plan, que tu acceptes ou non.')}</li>
				{/if}
				{#if data.scopes.includes('delete')}<li>{t('Il pourra aussi appliquer des changements et supprimer des données.')}</li>{/if}
				<li>{t('Permissions demandées : {scopes}.', { scopes: data.scopes.join(', ') })}</li>
				<li>{t('Il ne verra ni l’accès à ta montre ni ton mot de passe.')}</li>
			</ul>
			<p class="small muted">{t('N’accepte que si tu viens de lancer cette connexion toi-même. Tu peux la couper dans les réglages.')}</p>
			<button class="btn" name="choice" value="yes">{t('Accepter')}</button>
			<button class="btn plain" name="choice" value="no">{t('Refuser')}</button>
		</form>
	</div>
</Welcome>

<style>
	.center { margin: auto 0; display: flex; flex-direction: column; gap: 12px; }
	.url { overflow-wrap: anywhere; }
	ul { padding-left: 20px; display: flex; flex-direction: column; gap: 8px; }
</style>
