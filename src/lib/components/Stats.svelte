<script lang="ts">
	let { items }: { items: { value: string; unit?: string; label: string }[] } = $props();
</script>

<dl>
	{#each items as item (item.label)}
		<div>
			<dt class="small muted">{item.label}</dt>
			<dd>{item.value}{#if item.unit}<small>{' '}{item.unit}</small>{/if}</dd>
		</div>
	{/each}
</dl>

<style>
	dl { container-type: inline-size; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px 12px; }
	dl > div { display: flex; flex-direction: column-reverse; justify-content: flex-end; }
	dd { font-size: clamp(17px, 6cqi, 23px); font-weight: 650; letter-spacing: -0.03em; line-height: 1.25; }
	small { font-size: clamp(12px, 4cqi, 14px); font-weight: 550; color: var(--muted); }
</style>
