<script lang="ts">
	interface Bar { label: string; value: number | null; text: string; strong?: boolean }
	let { bars, tone, max }: { bars: Bar[]; tone: 'rec' | 'effort' | 'food' | 'sleep'; max?: number } = $props();
	const top = $derived(max ?? Math.max(1, ...bars.map((b) => b.value ?? 0)));
</script>

<div class="bars {tone}">
	{#each bars as bar (bar.label)}
		<div>
			<span class="strong ink">{bar.text}</span>
			<span class={['bar', bar.strong && 'on']} style:height="{Math.max(3, ((bar.value ?? 0) / top) * 96)}px"></span>
			<span>{bar.label}</span>
		</div>
	{/each}
</div>

<style>
	.bars { display: flex; gap: 8px; align-items: flex-end; min-height: 145px; }
	.bars > div { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 6px; font-size: 13px; color: var(--muted); text-align: center; line-height: 1.25; }
	.ink { color: var(--ink); }
	@media (max-width: 380px) { .bars { gap: 5px; } .bars > div { font-size: 13px; } }
	.bar { width: 100%; max-width: 64px; border-radius: 10px; background: var(--cs); }
	.bar.on { background: var(--c); }
</style>
