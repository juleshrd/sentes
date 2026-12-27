<script lang="ts">
	import { navigating, page } from '$app/state';
	import { refreshAll } from '$app/navigation';
	import { t } from '#lib/i18n/index.js';
	import { shouldRefreshOnReturn } from '#lib/visibility.js';
	import Icon, { type IconName } from '#lib/components/Icon.svelte';
	import { tabState } from '#lib/nav.js';

	let { children } = $props();
	/** `also`: the screens that belong to a tab without being its own address. */
	type Tab = { href: string; label: string; icon: IconName; also?: RegExp };
	const TABS: Tab[] = [
		{ href: '/', label: t('Aujourd’hui'), icon: 'day' },
		{ href: '/plan', label: t('Calendrier'), icon: 'plan', also: /^\/(plan|seances|seance|activite)\b/ },
		{ href: '/forme', label: t('Forme'), icon: 'form', also: /^\/forme\b/ },
		{ href: '/course', label: t('Course'), icon: 'race', also: /^\/(course|nutrition|paliers)\b/ }
	];
	const path = $derived(page.url.pathname);
	const to = $derived(navigating.to?.url.pathname ?? path);

	let hiddenAt = 0;
	async function onVisibilityChange() {
		if (document.hidden) return void (hiddenAt = Date.now());
		// An open dialog, like the end of a session, keeps the screen as it is.
		if (!shouldRefreshOnReturn(hiddenAt, Date.now(), path === '/') || document.querySelector('dialog[open]')) return;
		// Without an answer, a refresh would replace the screen by an error, and lose what is being typed.
		if ((await fetch('/sante').catch(() => null))?.ok) await refreshAll();
	}
</script>

<svelte:document onvisibilitychange={onVisibilityChange} />

{#snippet link({ href, label, icon, also }: Tab)}
	{const { lit, current } = $derived(tabState(path, to, href, also))}
	<a {href} aria-current={current} class={{ lit }}>
		<Icon name={icon} size={21} />{label}
	</a>
{/snippet}

<div class="app">
	<main>{@render children()}</main>
	<nav aria-label={t('Navigation principale')} class={{ pending: navigating.to }}>
		<a class="brand" href="/" aria-label={t('Sentes, accueil')}><img src="/icon.svg" alt="" width="31" height="31" /><span>Sentes</span></a>
		{#each TABS as item (item.href)}{@render link(item)}{/each}
		<div class="low">{@render link({ href: '/reglages', label: t('Réglages'), icon: 'settings' })}</div>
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
		padding: 4px max(6px, env(safe-area-inset-right)) max(6px, env(safe-area-inset-bottom)) max(6px, env(safe-area-inset-left));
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
	/* A sign of waiting, only when it lasts. */
	.pending .lit :global(svg) { opacity: 0.4; transition: opacity 0.2s 0.4s; }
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
