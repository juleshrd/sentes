<script lang="ts">
	import Fitness from '#lib/components/Fitness.svelte';
	let { data } = $props();
</script>

<Fitness {data} home />
