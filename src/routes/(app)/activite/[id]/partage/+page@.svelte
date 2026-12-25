<script lang="ts">
	import Studio from '#lib/share/Studio.svelte';
	let { data } = $props();
</script>

<Studio outing={data} week={data.week} back="/activite/{data.activity.id}" />
