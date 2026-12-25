<script lang="ts">
	import { page } from '$app/state';
	import { locale, LOCALES, t } from '#lib/i18n/index.js';
	/** Keeps the step and the setup code of the page. */
	const query = $derived([...page.url.searchParams].filter(([key]) => !key.startsWith('/')).map(([k, v]) => `&${k}=${encodeURIComponent(v)}`).join(''));
</script>

<form method="post" action="?/language{query}" aria-label={t('Langue')}>
	{#each Object.entries(LOCALES) as [key, name] (key)}<button name="locale" value={key} lang={key} aria-pressed={locale() === key}>{name}</button>{/each}
</form>

<style>
	form { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
	button { min-height: 44px; border-radius: 13px; border: 1px solid var(--line); background: var(--card); color: var(--ink); font: inherit; font-weight: 600; cursor: pointer; }
	[aria-pressed='true'] { border: 2px solid var(--ink); }
</style>
