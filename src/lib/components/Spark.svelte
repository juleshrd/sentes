<script lang="ts">
	/** The shape of a measure in a line of a list. The figure beside it says the rest. */
	let { values, tone }: { values: (number | null)[]; tone: 'rec' | 'sleep' | 'effort' } = $props();
	const known = $derived(values.flatMap((v, i) => (v === null ? [] : [[i, v] as const])));
	const low = $derived(Math.min(...known.map(([, v]) => v)));
	const span = $derived(Math.max(...known.map(([, v]) => v)) - low || 1);
	const points = $derived(known.map(([i, v]) => [(i * 72) / Math.max(1, values.length - 1), 25 - (22 * (v - low)) / span] as const));
	const last = $derived(points.at(-1));
</script>

{#if points.length > 1 && last}
	<svg class={tone} viewBox="0 0 72 28" aria-hidden="true">
		<path d="M{points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}" />
		<circle cx={last[0]} cy={last[1]} r="3" />
	</svg>
{/if}

<style>
	svg { flex: none; width: 72px; height: 28px; overflow: visible; }
	path { fill: none; stroke: var(--c); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
	circle { fill: var(--c); }
	@media (max-width: 359px) { svg { display: none; } }
</style>
