<script lang="ts">
	import { t } from '#lib/i18n/index.js';
	import { page } from '$app/state';
	import Header from '#lib/components/Header.svelte';
</script>

<main style="justify-content: center">
	<Header title={page.status === 404 ? t('Introuvable') : t('Petit faux pas')} />
	<section class="card">
		<p>{page.status === 404 ? (page.error && page.error.message !== 'Not Found' ? page.error.message : t('Cette page n’existe pas.')) : t('L’app n’a pas pu répondre. Réessaie dans un instant.')}</p>
		<a class="btn" href="/">{t('Revenir au jour')}</a>
	</section>
</main>
