<script lang="ts">
	let { tone, items }: { tone: 'rec' | 'effort' | 'sleep'; items: { shade: 0 | 1 | 2 | 3 | 'mark'; label: string }[] } = $props();
</script>

<ul class="{tone} small muted">
	{#each items as { shade, label } (label)}<li><span class="s{shade}"></span>{label}</li>{/each}
</ul>

<style>
	ul { display: flex; flex-wrap: wrap; gap: 4px 16px; padding: 0; list-style: none; }
	li { display: flex; align-items: center; gap: 7px; }
	span { width: 10px; height: 10px; border-radius: 3px; background: var(--c); }
	.s1 { background: color-mix(in oklab, var(--c) 58%, var(--card)); }
	.s2 { background: color-mix(in oklab, var(--c) 30%, var(--card)); }
	.s3 { background: none; border: 1.5px dashed var(--c); }
	.smark { width: 14px; height: 2px; border-radius: 1px; background: var(--ink); }
</style>
