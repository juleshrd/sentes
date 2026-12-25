<script lang="ts">
	import { enhance } from '$app/forms';
	import { FACT_LABELS } from '#lib/labels.js';
	import ConnectWatch from '#lib/components/ConnectWatch.svelte';
	import Copy from '#lib/components/Copy.svelte';
	import Language from '#lib/components/Language.svelte';
	import { t, region, tn } from '#lib/i18n/index.js';
	import Notifications from '#lib/components/Notifications.svelte';
	import Fold from '#lib/components/Fold.svelte';
	import Header from '#lib/components/Header.svelte';
	import Version from '#lib/components/Version.svelte';
	let { data, form } = $props();
	const when = (ms: number) => new Date(ms).toLocaleString(region(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
</script>

{#snippet message(section: string)}
	{#if form && 'section' in form && form.section === section}<p class={'ok' in form ? 'strong' : 'error'} role="status">{form.message}</p>{/if}
{/snippet}

{#snippet connect()}
	<div class="connect">
		<ConnectWatch brand={form && 'brand' in form ? form.brand : data.corosFailed ? 'coros' : data.sync.brand} connected={data.sync.connected} submit={t('Enregistrer la clé')}
			message={data.corosFailed && !form ? t('La connexion à COROS n’a pas abouti. Recommence.') : undefined} />
	</div>
{/snippet}

<Header title={t('Réglages')} back="/" />

<div class="cols even">
	<div class="col">
		<Fold id="garmin" title={t('Montre')} note={data.sync.name ?? t('à connecter')} open={!!data.sync.error || !data.sync.connected || data.corosFailed || form?.section === 'key'}>
			{#if data.sync.connected}
				<p class="muted">
					{#if data.sync.syncing}{t('Synchronisation en cours.')}
					{:else if data.sync.error === 'key'}<span class="error">{data.sync.brand === 'coros' ? t('COROS refuse l’accès. Reconnecte-toi ci-dessous.') : t('Garmin refuse ta clé, elle a sans doute expiré. Colle-en une nouvelle.')}</span>
					{:else if data.sync.error}<span class="error">{t('La dernière synchronisation a échoué. L’app réessaie seule.')}</span>
					{:else if data.sync.at}{t('Dernière synchronisation le {date}.', { date: when(data.sync.at) })}{/if}
					{tn(data.sync.activities, '{n} activité.', '{n} activités.')}
				</p>
				{#if data.sync.format_error}<p class="error">{t('{name} a changé la forme de ses réponses : il manque des chiffres. Mets Sentes à jour, ou signale-le sur GitHub.', { name: data.sync.name! })}</p>{/if}
				<form method="post" action="?/sync" {@attach enhance()}><button class="btn plain">{t('Synchroniser maintenant')}</button></form>
				<form method="post" action="?/watch_forget" {@attach enhance()}><button class="btn plain">{t('Déconnecter la montre')}</button></form>
				{@render message('key')}
				<details open={data.sync.error === 'key' || data.corosFailed || (form?.section === 'key' && !('ok' in form))}>
					<summary class="strong">{t('Renouveler l’accès ou changer de montre')}</summary>
					{@render connect()}
				</details>
			{:else}
				{@render message('key')}
				{@render connect()}
			{/if}
		</Fold>
		<Notifications publicKey={data.pushKey} />
		<Fold id="assistants" title={t('Assistants')} note={String(data.assistants.length || t('aucun'))}>
			<div class="rows">
				{#each data.assistants as a (a.id)}
					<div class="row">
						<span><span class="strong">{a.name}</span><span class="small muted">{t('vu le {date}', { date: when(a.used_at) })}</span><span class="small muted">{t('Accès actuel : {scopes}', { scopes: a.effectiveScopes.join(', ') || t('aucun') })}</span></span>
						<form method="post" action="?/assistant_scope" {@attach enhance()}>
							<input type="hidden" name="id" value={a.id} />
							<select name="scope" value={a.scopes.join(' ')} aria-label={t('Permissions de {name}', { name: a.name })}>
								<option value="read">{t('Lecture seule')}</option>
								<option value="read write">{t('Lecture et écriture')}</option>
								<option value="read write delete">{t('Accès complet')}</option>
							</select>
							<button class="btn plain">{t('Enregistrer')}</button>
						</form>
						<form method="post" action="?/disconnect" {@attach enhance()}><input type="hidden" name="id" value={a.id} /><button class="btn plain">{t('Déconnecter')}</button></form>
					</div>
				{/each}
			</div>
			{@render message('assistants')}
			<p class="small muted">{t('La lecture seule masque les outils qui modifient ou suppriment tes données.')}</p>
			<p class="small muted">{t('Pour élargir les droits d’un jeton, reconnecte l’assistant.')}</p>
			<p class="code">{data.mcp}</p>
			<Copy text={data.mcp} label={t('Copier l’adresse MCP')} />
			<a class="btn plain" href="/accueil?etape=2">{t('Revoir l’installation et le message')}</a>
			<a class="btn plain" href="/accueil?etape=4">{t('Recevoir mon point du matin')}</a>
		</Fold>
		<Fold id="langue" title={t('Langue')}>
			<Language />
			<p class="small muted">{t('Les séances et les mots déjà écrits ne sont pas traduits.')}</p>
		</Fold>
		<Fold id="acces" title={t('Accès')} open={form?.section === 'password'}>
			<form method="post" action="?/password" {@attach enhance()}>
				<label for="current">{t('Mot de passe actuel')}</label>
				<input id="current" name="current" type="password" autocomplete="current-password" required />
				<label for="next">{t('Nouveau mot de passe')}</label>
				<input id="next" name="next" type="password" autocomplete="new-password" minlength="10" maxlength="256" required />
				<button class="btn plain">{t('Changer le mot de passe')}</button>
				{@render message('password')}
			</form>
			<form method="post" action="?/logout"><button class="btn plain">{t('Se déconnecter')}</button></form>
		</Fold>
	</div>
	<div class="col">
		<Fold id="profil" title={t('Ce que Sentes sait de toi')} note={String(data.facts.length || '')}>
			{#if data.facts.length}
				<div class="rows">
					{#each data.facts as fact (fact.id)}
						<div class="row">
							<span><span>{fact.text}</span><span class="small muted">{t(FACT_LABELS[fact.kind])}{fact.since ? `, ${fact.since}` : ''}</span></span>
							<form method="post" action="?/fact" {@attach enhance()}><input type="hidden" name="id" value={fact.id} /><button class="btn plain" aria-label={t('Oublier : {text}', { text: fact.text })}>{t('Oublier')}</button></form>
						</div>
					{/each}
				</div>
			{/if}
			<p class="muted">{t('Blessures passées, matériel, jours libres, goûts : dis-les à ton assistant, il en tient compte dans le plan et le renfo.')}</p>
		</Fold>
		<Fold id="sauvegarde" title={t('Plan et sauvegarde')} open={form?.section === 'import'}>
			<p class="muted">{t('Le fichier contient ton plan, tes courses, tes ressentis et ta nutrition. Les données de la montre se resynchronisent seules.')}</p>
			<a class="btn plain" href="/reglages/export" download>{t('Télécharger une sauvegarde')}</a>
			<form method="post" action="?/import" enctype="multipart/form-data" {@attach enhance()}>
				<label for="file">{t('Importer un fichier Sentes')}</label>
				<input id="file" name="file" type="file" accept="application/json,.json" required />
				{#if !data.empty}<label class="check"><input type="checkbox" name="replace" /> {t('Remplacer mon plan actuel')}</label>{/if}
				<button class="btn">{t('Importer')}</button>
				{@render message('import')}
			</form>
		</Fold>
		<Version status={data.version} />
	</div>
</div>

<style>
	.connect { display: flex; flex-direction: column; gap: 14px; }
	summary { padding: 10px 0; margin-bottom: 8px; cursor: pointer; }
	.check { display: flex; align-items: center; gap: 10px; min-height: 44px; font-weight: 500; }
	.check input { width: 20px; min-height: 20px; }
</style>
