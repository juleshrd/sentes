<script lang="ts">
	import Studio from '#lib/share/Studio.svelte';
	let { data } = $props();
</script>

<Studio week={data.week} back="/course#paliers" />
