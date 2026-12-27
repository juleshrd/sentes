<script lang="ts">
	import { enhance } from '$app/forms';
	import { t } from '#lib/i18n/index.js';
	import { untrack } from 'svelte';
	import { ASSISTANTS, firstMessage, HABITS, MORNING_ASK, morningMessage, RUNS, SITUATIONS, type AssistantKey, type SituationKey } from '#lib/assistants.js';
	import { longDate } from '#lib/dates.js';
	import Language from '#lib/components/Language.svelte';
	import ConnectWatch from '#lib/components/ConnectWatch.svelte';
	import PastImport from '#lib/components/PastImport.svelte';
	import Copy from '#lib/components/Copy.svelte';
	import Welcome from '#lib/components/Welcome.svelte';

	let { data, form } = $props();
	const known = Object.keys(ASSISTANTS) as AssistantKey[];
	// The one already connected, when there is one.
	let assistant = $state<AssistantKey>(untrack(() => known.find((key) => data.assistants?.some((name) => name.toLowerCase().includes(key)))) ?? 'claude');
	let time = $state(untrack(() => data.morning?.time ?? '08:00'));
	let situation = $state<SituationKey>('race');
	const chosen = $derived(ASSISTANTS[assistant]);
	const text = $derived(firstMessage(situation, data.surface ?? null));
	const morning = $derived(morningMessage(time || '08:00'));
</script>

<svelte:head>
	<title>{t('Bienvenue')} · Sentes</title>
	<meta name="description" content={t('Ton entraînement, sur ton serveur')} />
</svelte:head>

{#snippet title(heading: string, sub: string)}
	<header><h1>{heading}</h1><p class="muted">{sub}</p></header>
{/snippet}

{#snippet assistants()}
	<div class="choices three" role="group" aria-label={t('Assistant')}>
		{#each known as key (key)}<button type="button" aria-pressed={assistant === key} onclick={() => (assistant = key)}>{ASSISTANTS[key].name}</button>{/each}
	</div>
{/snippet}

<Welcome progress={data.step - 1}>
	{#if data.step <= 1}
		<section class="hero">
			<p>Sentes</p>
			<svg aria-hidden="true" viewBox="0 0 390 170" width="100%"><circle cx="306" cy="34" r="17" fill="#FFF6E4" /><path d="M0 92 52 58 88 80 146 24 196 74 240 50 300 96 346 72 390 94V170H0Z" fill="#A5CDBA" /><path d="M0 118C50 88 92 96 138 112 196 132 232 84 292 98 332 106 362 118 390 110V170H0Z" fill="#4E9E7E" /><path d="M0 150C70 116 140 140 200 134 270 126 320 136 390 142V170H0Z" fill="#12805A" /><path d="M186 170C214 156 150 150 186 141 214 134 236 130 222 121 212 114 240 108 254 99" fill="none" stroke="#FFF6E4" stroke-width="4.5" stroke-linecap="round" /></svg>
		</section>
	{/if}
	{#if data.step <= 1}<Language />{/if}
	{#if data.step > 0}
		<div class="dots" role="img" aria-label={t('Étape {n} sur 5', { n: data.step })}>{#each [1, 2, 3, 4, 5] as i (i)}<span class={i <= (data.step ?? 0) ? 'on' : ''}></span>{/each}</div>
	{/if}

	{#if data.step === 0}
		{@render title(t('Prends possession de ton app'), t('Une instance, une personne. Choisis le mot de passe qui la protège.'))}
		<form class="card" method="post" action="?/password">
			{#if data.codeOk}<input type="hidden" name="code" value={data.code} />
			{:else}
				<label for="code">{t('Code d’installation')}</label>
				<input id="code" name="code" autocomplete="off" required />
				<details class="small muted">
					<summary>{t('Où trouver ce code ?')}</summary>
					<p>{t('Il prouve que cette app est bien à toi. C’est la valeur de SETUP_CODE, dans les variables d’environnement de ton hébergeur.')}</p>
					<p>{t('Tu ne l’as pas remplie ? Les journaux du serveur affichent un lien de première ouverture, qui contient le code.')}</p>
				</details>
			{/if}
			<label for="password">{t('Mot de passe, 10 caractères au moins')}</label>
			<input id="password" name="password" type="password" autocomplete="new-password" minlength="10" required />
			{#if form?.message}<p class="error" role="alert">{form.message}</p>{/if}
			<button class="btn">{t('Continuer')}</button>
		</form>
	{:else if data.step === 1}
		{@render title(t('Connecte ta montre'), t('Tes données restent sur ton serveur. L’app les lit, elle ne modifie rien.'))}
		<section class="card">
			<ConnectWatch
				brand={form && 'brand' in form ? String(form.brand) : data.corosFailed ? 'coros' : data.sync?.brand} connected={data.sync?.connected} submit={t('Importer tout mon historique')}
				message={form?.message ?? (data.corosFailed ? t('La connexion à COROS n’a pas abouti. Recommence.') : undefined)}
			/>
		</section>
		<a class="btn plain" href="?etape=2">{data.sync?.connected ? t('Garder ma montre actuelle') : t('Plus tard')}</a>
	{:else if data.step === 2 && data.mcp}
		{@render title(t('Choisis ton assistant'), t('C’est à lui que tu parles : il lit tes séances et remplit l’app pour toi.'))}
		{#if data.past}<PastImport past={data.past} />{/if}
		{@render assistants()}
		<section class="card">
			<ol>{#each chosen.steps as step (step)}<li>{t(step)}</li>{/each}</ol>
			<p class="code">{data.mcp}</p>
			<Copy text={data.mcp} label={t('Copier l’adresse')} />
			<a class="btn plain" href={chosen.connector} target="_blank" rel="noreferrer">{t('Ouvrir {name}', { name: chosen.name })}</a>
			<p class="small muted">{t(chosen.note)}</p>
			{#if data.assistants?.length}<p class="strong">{t('Déjà connecté : {names}.', { names: data.assistants.join(', ') })}</p>{/if}
		</section>
		<a class="btn" href="?etape=3">{t('C’est fait')}</a>
	{:else if data.step === 3}
		{@render title(t('Envoie ton premier message'), t('Il installe les méthodes de Sentes, puis fait connaissance avec toi.'))}
		<form method="post" action="?etape=3&/surface" {@attach enhance(() => ({ update }) => update({ reset: false }))}>
			<h2 id="surface">{t('Tu cours surtout')}</h2>
			<div class="choices three" role="group" aria-labelledby="surface">
				{#each Object.entries(RUNS) as [key, r] (key)}<button name="surface" value={key} aria-pressed={data.surface === key}>{t(r.label)}</button>{/each}
			</div>
		</form>
		<h2 class="ask" id="situation">{t('Ta situation')}</h2>
		<div class="choices" role="group" aria-labelledby="situation">
			{#each Object.entries(SITUATIONS) as [key, s] (key)}<button type="button" aria-pressed={situation === key} onclick={() => (situation = key as SituationKey)}>{t(s.label)}</button>{/each}
		</div>
		<section class="card">
			<p class="code">{text}</p>
			<Copy {text} label={t('Copier le message')} />
		</section>
		<details class="card">
			<summary class="strong">{t('Installer les méthodes à la main')}</summary>
			<p class="small muted">{t('Facultatif : l’assistant peut aussi les lire directement dans Sentes.')} {t(chosen.skills)}</p>
			<div class="rows">
				{#each data.skills ?? [] as name (name)}<div class="row"><span class="strong">{name}</span><span class="files"><a href="/skills/{name}.zip" download>.zip</a><a href="/skills/{name}.md" download>.md</a></span></div>{/each}
			</div>
		</details>
		<a class="btn" href="?etape=4">{t('Message envoyé')}</a>
	{:else if data.step === 4 && data.morning}
		{@render title(t('Reçois ton point du matin'), t('Ta nuit, ta séance du jour et un conseil, chaque matin, sans rien demander.'))}
		{#if data.morning.last}
			<p class="card" role="note">{data.morning.last.by
				? t('Dernier mot du matin reçu le {date}, de {name}.', { date: longDate(data.morning.last.date), name: data.morning.last.by })
				: t('Dernier mot du matin reçu le {date}.', { date: longDate(data.morning.last.date) })} {t('Si ta tâche tourne déjà, garde-la et passe cette étape.')}</p>
		{/if}
		{@render assistants()}
		<section class="card">
			<label for="time">{t('Heure d’envoi')}</label>
			<input id="time" type="time" bind:value={time} required />
			<p class="small muted">{t('Un peu après ton réveil, pour que ta montre ait envoyé la nuit.')}</p>
			<p class="code">{morning}</p>
			<Copy text={morning} label={t('Copier le message')} />
			<a class="btn plain" href={chosen.tasks} target="_blank" rel="noreferrer">{t('Ouvrir {name}', { name: chosen.name })}</a>
			<p class="small muted">{t(chosen.morning)}</p>
		</section>
		<p class="alone muted">{t('Pas de tâche planifiée dans ta formule ? Écris « {text} » au réveil, le résultat est le même.', { text: t(MORNING_ASK) })}</p>
		<a class="btn" href="?etape=5">{t('C’est fait')}</a>
		<a class="btn plain" href="?etape=5">{t('Plus tard')}</a>
	{:else if data.step === 5}
		{@render title(data.hasPlan ? t('Ton plan est prêt') : t('Ton plan arrive'), data.hasPlan ? t('Il vit ici. Pour le changer, il suffit d’en parler.') : t('Réponds à ton assistant : dès ton accord, le plan apparaît dans l’app.'))}
		{#if data.past}<PastImport past={data.past} />{/if}
		<section class="card">
			<h2>{t('À dire, tout simplement')}</h2>
			<div class="rows">{#each HABITS as habit (habit)}<p class="habit">{t('« {text} »', { text: t(habit) })}</p>{/each}</div>
		</section>
		<section class="card">
			<h2>{t('Sur ton écran d’accueil')}</h2>
			<p class="muted">{t('Sur iPhone : Partager, puis « Sur l’écran d’accueil ». Sur Android : menu du navigateur, puis « Installer l’application ».')}</p>
		</section>
		<a class="btn" href="/">{t('Ouvrir Sentes')}</a>
	{/if}
</Welcome>

<style>
	.hero { margin: calc(-20px - env(safe-area-inset-top)) -16px 0; padding-top: env(safe-area-inset-top); background: #cfe6da; }
	.hero p { padding: 26px 20px 0; font-size: 34px; line-height: 1; font-weight: 700; letter-spacing: -0.045em; color: #17171a; }
	.dots { display: flex; gap: 6px; padding: 0 4px; }
	.dots span { flex: 1; height: 5px; border-radius: 3px; background: var(--line); }
	.dots .on { background: var(--ink); }
	header { padding: 14px 4px 6px; }
	header h1 { font-size: 32px; text-wrap: balance; }
	header p { margin-top: 10px; font-size: 16px; text-wrap: pretty; }
	ol { padding-left: 22px; display: flex; flex-direction: column; gap: 8px; }
	.ask, form > h2 { padding: 4px 4px 0; font-size: 17px; }
	form > h2 { margin-bottom: 10px; }
	.choices { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
	.choices.three { grid-template-columns: repeat(3, minmax(0, 1fr)); }
	.choices button { min-height: 54px; padding: 8px 12px; border-radius: 15px; border: 1px solid var(--line); background: var(--card); color: var(--ink); font: inherit; font-weight: 600; }
	.choices [aria-pressed='true'] { border: 2px solid var(--ink); }
	.alone { padding: 4px; text-wrap: pretty; }
	.files { display: flex; gap: 4px; }
	.files a { padding: 12px 8px; }
	summary { cursor: pointer; min-height: 44px; padding-block: 11px; }
	details.small p { margin-bottom: 8px; }
	.habit { padding: 12px 0; }
	@media (min-width: 900px) and (min-height: 500px) {
		.hero { display: none; }
		header { padding-bottom: 14px; }
		header h1 { font-size: 38px; }
	}
</style>
