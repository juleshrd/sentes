<script lang="ts">
	import { monthYear } from '#lib/dates.js';
	import { t } from '#lib/i18n/index.js';
	import type { pastImport } from '#lib/server/watch/sync.js';

	/** Someone who has just connected a watch sees a few months only: tell them that the rest is on its way. */
	let { past, bare = false }: { past: NonNullable<ReturnType<typeof pastImport>>; /** Inside another card. */ bare?: boolean } = $props();
</script>

<section class={{ card: !bare }} role="status">
	{#if !bare}<h2>{t('Ton historique arrive')}</h2>{:else}<p class="strong">{t('Ton historique arrive')}</p>{/if}
	<p class="muted">
		{#if past.routes !== null}{t('Toutes tes séances sont là. Il reste {n} tracés à recevoir.', { n: past.routes })}
		{:else if past.since}{t('Il remonte déjà à {month}, et continue jusqu’à ton premier jour avec {name}.', { month: monthYear(past.since), name: past.name })}
		{:else}{t('Les quatre derniers mois d’abord, puis tout le reste, jusqu’à ton premier jour avec {name}.', { name: past.name })}{/if}
		{past.paused ? t('{name} demande une pause : la suite reprendra dans quelques heures.', { name: past.name }) : t('Ça se fait tout seul, même app fermée.')}
	</p>
</section>

<style>
	section { max-width: 760px; }
	p { text-wrap: pretty; }
</style>
