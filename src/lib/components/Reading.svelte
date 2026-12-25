<script lang="ts">
	import type { Snippet } from 'svelte';
	/** What a chart says now: the average, or the bar under the finger. The height never moves. */
	let { label, value, unit, children }: { label: string; value: string; unit?: string; children?: Snippet } = $props();
</script>

<div>
	<p class="small muted">{label}</p>
	<p class="value">{value}{#if unit}<small>{' '}{unit}</small>{/if}</p>
	<p class="small muted sub">{@render children?.()}</p>
</div>

<style>
	.value { font-size: 30px; font-weight: 670; letter-spacing: -0.045em; line-height: 1.25; }
	small { font-size: 17px; font-weight: 550; letter-spacing: -0.02em; color: var(--muted); }
	.sub { min-height: 39px; }
</style>
