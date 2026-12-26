<script lang="ts">
	import Studio from '#lib/share/Studio.svelte';
	let { data } = $props();
</script>

<Studio explored={data} back={data.outing ? `/carte?sortie=${data.outing.id}` : data.habits ? '/carte?vue=habitudes' : '/carte'} />
