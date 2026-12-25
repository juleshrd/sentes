<script lang="ts">
	import { t } from '#lib/i18n/index.js';
	import { clock, percent } from '#lib/format.js';
	/** `bounds` are the limits of each zone in bpm, once the watch has given them. */
	let { zones, easy = null, bounds = null }: { zones: number[]; easy?: number | null; bounds?: { from: number; to: number | null }[] | null } = $props();
	const total = $derived(zones.reduce((a, b) => a + b, 0));
	const COLORS = ['var(--field)', 'color-mix(in srgb, var(--rec) 55%, var(--card))', 'var(--rec)', 'var(--effort)', 'color-mix(in srgb, var(--effort) 75%, #900)'];
</script>

<section class="card">
	<div class="head"><h2>{t('Zones cardiaques')}</h2><span>{[bounds ? t('en bpm') : '', easy !== null ? t('{share} en facile', { share: percent(easy) }) : ''].filter(Boolean).join(', ')}</span></div>
	<div class={['zones', { bpm: bounds }]}>
		{#each zones as seconds, i (i)}
			<div>
				<span class="muted">Z{i + 1}{#if bounds?.[i]}<span class="small range">{bounds[i].to ? t('{from} à {to}', { from: bounds[i].from, to: bounds[i].to! }) : t('dès {from}', { from: bounds[i].from })}</span>{/if}</span>
				<span class="track"><span style:width="{(100 * seconds) / total}%" style:background={COLORS[i]}></span></span>
				<span class="strong">{clock(seconds)}</span>
			</div>
		{/each}
	</div>
	{#if easy !== null}
		<p class="small muted">
			{#if easy >= 80}{t('Endurance bien tenue : l’essentiel du temps en zones 1 et 2.')}
			{:else}{t('Pour de l’endurance, vise environ 80 % du temps en zones 1 et 2. Si tu parlais sans effort à cette fréquence, tes zones sont peut-être à recaler dans ta montre.')}{/if}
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
