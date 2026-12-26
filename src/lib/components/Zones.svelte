<script lang="ts">
	import { t } from '#lib/i18n/index.js';
	import { clock } from '#lib/format.js';
	import type { Ease } from '#lib/server/effort.js';
	/** `bounds` are the limits of each zone in bpm, once the watch has given them. */
	let { zones, easy = null, bounds = null }: { zones: number[]; easy?: Ease | null; bounds?: { from: number; to: number | null }[] | null } = $props();
	const total = $derived(zones.reduce((a, b) => a + b, 0));
	const COLORS = ['var(--field)', 'color-mix(in srgb, var(--rec) 55%, var(--card))', 'var(--rec)', 'var(--effort)', 'color-mix(in srgb, var(--effort) 75%, #900)'];
</script>

<section class="card">
	<div class="head"><h2>{t('Zones cardiaques')}</h2><span>{[bounds ? t('en bpm') : '', easy ? t('{n} de moyenne', { n: easy.hr }) : ''].filter(Boolean).join(', ')}</span></div>
	<div class={['zones', { bpm: bounds }]}>
		{#each zones as seconds, i (i)}
			<div>
				<span class="muted">Z{i + 1}{#if bounds?.[i]}<span class="small range">{bounds[i].to ? t('{from} à {to}', { from: bounds[i].from, to: bounds[i].to! }) : t('dès {from}', { from: bounds[i].from })}</span>{/if}</span>
				<span class="track"><span style:width="{(100 * seconds) / total}%" style:background={COLORS[i]}></span></span>
				<span class="strong">{clock(seconds)}</span>
			</div>
		{/each}
	</div>
	{#if easy}
		<p class="small muted">
			{#if !easy.over}{t('{hr} bpm de moyenne, sous ton repère facile à {cap}.', { hr: easy.hr, cap: easy.cap })}
			{:else if easy.agreed}{t('{hr} bpm de moyenne, pour un plafond facile à {cap}. La prochaine, ralentis.', { hr: easy.hr, cap: easy.cap })}
			{:else}{t('{hr} bpm de moyenne, au-dessus de la zone 2 de ta montre ({cap}). Tu parlais sans effort ? Garde ton allure et choisis ton plafond avec ton assistant.', { hr: easy.hr, cap: easy.cap })}{/if}
		</p>
	{/if}
</section>

<style>
	.zones { display: flex; flex-direction: column; gap: 10px; }
	.zones > div { display: grid; grid-template-columns: 26px minmax(0, 1fr) 58px; gap: 10px; align-items: center; font-size: 15px; }
	.zones.bpm > div { grid-template-columns: 96px minmax(0, 1fr) 58px; }
	.range { margin-left: 8px; white-space: nowrap; }
	.zones > div > :last-child { text-align: right; }
	.track { height: 10px; border-radius: 5px; background: var(--soft); overflow: hidden; }
	.track span { display: block; height: 100%; border-radius: 5px; }
</style>
