<script lang="ts">
	import { page, navigating } from '$app/state';
	import { t } from '#lib/i18n/index.js';
	import Icon, { type IconName } from '#lib/components/Icon.svelte';
	import { tabState } from '#lib/nav.js';

	let { children } = $props();
	/** `also`: the screens that belong to a tab without being its own address. */
	const TABS: { href: string; label: string; icon: IconName; also?: RegExp }[] = [
		{ href: '/', label: t('Aujourd’hui'), icon: 'day' },
		{ href: '/plan', label: t('Calendrier'), icon: 'plan', also: /^\/(plan|seances|seance|activite)\b/ },
		{ href: '/forme', label: t('Forme'), icon: 'form', also: /^\/forme\b/ },
		{ href: '/course', label: t('Course'), icon: 'race', also: /^\/(course|nutrition|paliers)\b/ }
	];
	const SETTINGS = { href: '/reglages', label: t('Réglages'), icon: 'settings' as IconName, also: undefined };
	const path = $derived(page.url.pathname);
	const to = $derived(navigating?.to?.url.pathname ?? path);
</script>

{#snippet link(item: (typeof TABS)[number], state: ReturnType<typeof tabState>)}
	<a href={item.href} aria-current={state.current} class={{ lit: state.lit, pending: state.pending }}>
		<Icon name={item.icon} size={21} />{item.label}
	</a>
{/snippet}

<div class="app">
	<main>{@render children()}</main>
	<nav aria-label={t('Navigation principale')}>
		<a class="brand" href="/" aria-label={t('Sentes, accueil')}><img src="/icon.svg" alt="" width="31" height="31" /><span>Sentes</span></a>
		{#each TABS as item (item.href)}{@render link(item, tabState(path, to, item.href, item.also))}{/each}
		<div class="low">{@render link(SETTINGS, tabState(path, to, SETTINGS.href, SETTINGS.also))}</div>
	</nav>
</div>

<style>
	:global(.page:has(.app)) { max-width: none; }
	.app { flex: 1; display: flex; flex-direction: column; }
	main { width: 100%; max-width: 600px; margin: 0 auto; }
	nav {
		position: sticky;
		bottom: 0;
		z-index: 3;
		display: flex;
		justify-content: center;
		padding: 4px 6px max(6px, env(safe-area-inset-bottom));
		background: var(--tab);
		border-top: 1px solid var(--line);
	}
	a {
		display: flex;
		align-items: center;
		justify-content: center;
		color: var(--muted);
		font-weight: 500;
		text-decoration: none;
		border-radius: 9px;
	}
	nav a { flex: 1; flex-direction: column; max-width: 130px; min-height: 54px; gap: 4px; font-size: 13px; }
	@media (max-width: 359px) { nav a { font-size: 12px; } }
	.lit { color: var(--ink); font-weight: 650; }
	.lit :global(svg) { color: var(--effort); stroke-width: 2.2; }
	/* The wait sign only shows when the network is slow: the delay skips quick navigations. */
	@media (prefers-reduced-motion: no-preference) { .pending :global(svg) { animation: tab-wait 1s 0.4s infinite; } }
	@keyframes tab-wait { 50% { opacity: 0.35; } }
	.brand, .low { display: none; }
	@media (min-width: 760px) and (min-height: 500px) {
		.app { flex-direction: row-reverse; }
		main { min-width: 0; max-width: 720px; padding: 32px; gap: 18px; }
		main:has(:global(.cols), :global(.full-width)) { max-width: 1220px; }
		nav { top: 0; bottom: auto; flex: none; justify-content: flex-start; flex-direction: column; gap: 3px; width: 92px; height: 100dvh; padding: 20px 6px 12px; overflow-y: auto; border: 0; border-right: 1px solid var(--line); }
		nav a, .brand { display: flex; flex: none; max-width: none; }
		.brand span { display: none; }
		.brand { margin-bottom: 12px; }
		.brand img { border-radius: 9px; }
		.low { display: block; margin-top: auto; }
		nav .lit { background: var(--soft); }
	}
	@media (min-width: 1180px) and (min-height: 500px) {
		main { padding: 36px clamp(32px, 3.5vw, 56px); }
		nav { width: 218px; padding: 26px 14px 18px; }
		nav a, .brand { flex-direction: row; justify-content: flex-start; gap: 12px; min-height: 44px; padding: 0 13px; font-size: 15px; }
		.brand { margin-bottom: 24px; padding-left: 10px; font-size: 22px; font-weight: 680; letter-spacing: -0.05em; color: var(--ink); }
		.brand span { display: inline; }
	}
	@media (hover: hover) {
		a:not(.brand):hover { color: var(--ink); background: var(--soft); }
	}
</style>
