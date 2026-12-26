<script lang="ts" generics="Key extends string">
	/** One choice among a few, all in sight. */
	let { value = $bindable(), options, label }: { value: Key; options: { key: Key; label: string }[]; label: string } = $props();
</script>

<div class="segmented" role="group" aria-label={label}>
	{#each options as o (o.key)}<button type="button" aria-pressed={value === o.key} onclick={() => (value = o.key)}>{o.label}</button>{/each}
</div>

<style>
	.segmented { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; padding: 3px; border-radius: 13px; background: var(--soft); }
	button { min-height: 44px; padding: 0 14px; border: 0; border-radius: 10px; background: none; color: var(--muted); font: inherit; font-weight: 550; letter-spacing: inherit; cursor: pointer; }
	[aria-pressed='true'] { background: var(--card); color: var(--ink); box-shadow: var(--surface); }
	@media (hover: hover) { button:hover { color: var(--ink); } }
	@media (min-width: 760px) and (min-height: 500px) { button { min-height: 38px; } }
</style>
