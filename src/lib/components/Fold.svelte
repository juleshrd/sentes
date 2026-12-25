<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';
	import Icon from './Icon.svelte';
	/** A settings card, folded to its title. It opens by itself when a link names it or when it has something to say. */
	interface Props { id: string; title: string; note?: string; open?: boolean; order?: number; children: Snippet }
	let { id, title, note, open = false, order = 0, children }: Props = $props();
	let fold: HTMLDetailsElement;
	$effect(() => {
		if (open || page.url.hash === `#${id}`) fold.open = true;
	});
</script>

<details class="card" {id} style="--o: {order}" bind:this={fold}>
	<summary><h2>{title}</h2>{#if note}<span class="small muted">{note}</span>{/if}<span class="arrow"><Icon name="next" size={19} /></span></summary>
	<div class="inside">{@render children()}</div>
</details>

<style>
	.card { display: block; padding-block: 0; scroll-margin-top: 20px; }
	summary { display: flex; align-items: center; gap: 10px; min-height: 60px; list-style: none; cursor: pointer; }
	summary::-webkit-details-marker { display: none; }
	h2 { flex: 1; min-width: 0; }
	summary .small { overflow: hidden; max-width: 50%; text-align: right; }
	.arrow { flex: none; margin-right: -5px; color: var(--muted); transition: rotate 0.15s; }
	[open] .arrow { rotate: 90deg; }
	.inside { display: flex; flex-direction: column; gap: 14px; padding: 2px 0 20px; }
	@media (hover: hover) { summary:hover h2 { color: var(--effort); } }
	@media (prefers-reduced-motion: reduce) { .arrow { transition: none; } }
</style>
