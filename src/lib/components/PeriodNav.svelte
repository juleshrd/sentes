<script lang="ts">
	import { DAILY_VIEWS, VIEWS, spanLabel, type Span, type View } from '#lib/history.js';
	import { t } from '#lib/i18n/index.js';
	import Icon from './Icon.svelte';
	let { view, views = DAILY_VIEWS, span, older, newer }: { view: View; views?: readonly View[]; span: Span; older: string | null; newer: string | null } = $props();
	/** Another view keeps the period in sight, unless it is the current one. */
	const address = (to: View, date: string | null) => `?${new URLSearchParams({ vue: to, ...(date && { au: date }) })}`;
</script>

<div class="bar">
	<nav class="views" aria-label={t('Période')}>
		{#each views as key (key)}
			<a href={address(key, newer && span.to)} aria-current={key === view ? 'true' : undefined} data-sveltekit-noscroll data-sveltekit-replacestate data-sveltekit-keepfocus>{t(VIEWS[key].label)}</a>
		{/each}
	</nav>
	<div class="when">
		{#if older}<a class="step" href={address(view, older)} aria-label={t('Période précédente')} data-sveltekit-noscroll data-sveltekit-replacestate data-sveltekit-keepfocus><Icon name="back" size={20} /></a>{:else}<span class="step"></span>{/if}
		<strong aria-live="polite">{spanLabel(view, span)}</strong>
		{#if newer}<a class="step" href={address(view, newer)} aria-label={t('Période suivante')} data-sveltekit-noscroll data-sveltekit-replacestate data-sveltekit-keepfocus><Icon name="next" size={20} /></a>{:else}<span class="step"></span>{/if}
	</div>
</div>

<style>
	.bar { display: flex; flex-direction: column; gap: 6px; }
	.views { display: grid; grid-auto-flow: column; grid-auto-columns: auto; padding: 3px; border-radius: 13px; background: var(--soft); }
	.views a { display: flex; align-items: center; justify-content: center; min-height: 44px; padding: 0 4px; white-space: nowrap; border-radius: 10px; color: var(--muted); font-size: 15px; font-weight: 550; text-decoration: none; }
	.views [aria-current] { background: var(--card); color: var(--ink); box-shadow: var(--surface); }
	.when { display: flex; align-items: center; justify-content: space-between; font-weight: 600; }
	.step { width: 44px; height: 44px; display: flex; align-items: center; justify-content: center; border-radius: 11px; }
	@media (hover: hover) { a.step:hover { background: var(--soft); } .views a:hover { color: var(--ink); } }
	@media (min-width: 760px) and (min-height: 500px) {
		.bar { flex-direction: row; align-items: center; justify-content: space-between; }
		.views a { min-height: 38px; padding: 0 14px; }
		.when { gap: 6px; min-width: 290px; }
	}
</style>
