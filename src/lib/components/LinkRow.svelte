<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon, { type IconName } from './Icon.svelte';
	/** The one way to open a detail: a line, its figure, a chevron. */
	interface Props {
		title: string;
		sub?: string;
		href?: string;
		onclick?: () => void;
		icon?: IconName;
		tone?: 'rec' | 'sleep' | 'effort' | 'food';
		value?: string;
		current?: boolean;
		/** For a line that shows its detail just below. */
		open?: boolean;
		children?: Snippet;
	}
	let { title, sub, href, onclick, icon, tone, value, current, open, children }: Props = $props();
</script>

<svelte:element this={href ? 'a' : 'button'} class="line" {href} type={href ? undefined : 'button'} role={href ? 'link' : 'button'} {onclick} aria-current={current ? 'true' : undefined} aria-expanded={open}>
	{#if icon}<span class={['token', tone]}><Icon name={icon} size={19} /></span>{/if}
	<span class="text"><span class="title">{title}</span>{#if sub}<span class="small muted sub">{sub}</span>{/if}</span>
	{@render children?.()}
	{#if value}<span class="value">{value}</span>{/if}
	<span class="next"><Icon name="next" size={19} /></span>
</svelte:element>

<style>
	.line { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 58px; padding: 9px 0; border: 0; background: none; color: inherit; font: inherit; letter-spacing: inherit; text-align: left; text-decoration: none; cursor: pointer; }
	.token { flex: none; display: grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; background: var(--cs, var(--soft)); color: var(--c, var(--muted)); }
	.text { flex: 1; min-width: 0; }
	.title { display: block; font-weight: 600; line-height: 1.3; }
	.sub { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; }
	.value { font-size: 17px; font-weight: 620; letter-spacing: -0.025em; white-space: nowrap; }
	.next { flex: none; margin-right: -5px; color: var(--muted); }
	[aria-expanded='true'] .next { rotate: 90deg; }
	[aria-current] { position: relative; isolation: isolate; }
	[aria-current]::before { content: ''; position: absolute; inset: 2px -10px; z-index: -1; border-radius: 11px; background: var(--soft); }
	@media (max-width: 999.98px), (max-height: 499.98px) { [aria-current]::before { display: none; } }
	@media (hover: hover) { .line:hover .title { color: var(--effort); } }
</style>
