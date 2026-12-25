<script lang="ts">
	import { t } from '#lib/i18n/index.js';
	import { capitalize, longDate } from '#lib/dates.js';
	import Header from '#lib/components/Header.svelte';
	import Recording from '#lib/components/Recording.svelte';
	import Zones from '#lib/components/Zones.svelte';
	let { data } = $props();
</script>

<Header title={data.activity.place ?? data.activity.name} sub="{capitalize(longDate(data.activity.date))}{data.extra ? `, ${t('hors plan')}` : ''}" back="/seances" />
<div class="cols">
	<div class="col"><Recording activity={data.activity} track={data.track} line={data.line} /></div>
	<div class="col">{#if data.zones}<Zones zones={data.zones} bounds={data.bounds} />{/if}</div>
</div>
