<script lang="ts">
	import { page } from '$app/state';
	import { t } from '#lib/i18n/index.js';
	/** The calendar holds what is planned and what is done. */
	const TABS = [['/plan', 'Semaine'], ['/plan/saison', 'Saison'], ['/seances', 'Fait']] as const;
</script>

<nav aria-label={t('Calendrier')}>
	{#each TABS as [href, label] (href)}<a {href} aria-current={page.url.pathname === href ? 'page' : undefined} data-sveltekit-replacestate>{t(label)}</a>{/each}
</nav>

<style>
	nav { display: grid; grid-template-columns: repeat(3, 1fr); padding: 3px; border-radius: 13px; background: var(--soft); }
	a { display: flex; align-items: center; justify-content: center; min-height: 44px; border-radius: 10px; color: var(--muted); font-weight: 560; text-decoration: none; }
	[aria-current] { background: var(--card); color: var(--ink); box-shadow: var(--surface); }
	@media (hover: hover) { a:hover { color: var(--ink); } }
	@media (min-width: 760px) and (min-height: 500px) { nav { align-self: flex-start; width: 360px; } a { min-height: 40px; } }
</style>
