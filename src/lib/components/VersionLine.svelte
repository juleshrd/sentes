<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { t } from '#lib/i18n/index.js';
	let { news }: { news: { kind: 'available' | 'installed'; version: string } } = $props();
</script>

<a href="/reglages#version">
	<span>{news.kind === 'available' ? t('Sentes {version} est disponible', { version: news.version }) : t('Quoi de neuf dans Sentes {version}', { version: news.version })}</span>
	<Icon name="next" size={18} />
</a>

<style>
	a { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 44px; padding: 0 16px; border-radius: 14px; background: var(--soft); color: var(--ink); font-weight: 550; text-decoration: none; }
	@media (hover: hover) { a:hover span { text-decoration: underline; text-underline-offset: 3px; } }
</style>
