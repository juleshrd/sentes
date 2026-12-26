<script lang="ts">
	import { t } from '#lib/i18n/index.js';
	import { clock, num } from '#lib/format.js';
	import { splitsOf } from '#lib/terrain.js';
	import type { Track } from '#lib/types.js';
	/** A flat run, kilometre by kilometre: the longer the bar, the faster. */
	let { track }: { track: Track } = $props();
	const splits = $derived(splitsOf(track));
	const byFive = $derived(splits.length > 1 && splits[0].to_km === 5);
	const slowest = $derived(Math.max(...splits.map((s) => s.pace_s)));
	const fastest = $derived(Math.min(...splits.map((s) => s.pace_s)));
	/** Never less than half a minute from one end to the other: a steady run must look steady. */
	const range = $derived(Math.max(30, slowest - fastest));
	const width = (pace: number) => 96 - ((pace - fastest) / range) * 60;
	const rates = $derived(splits.some((s) => s.hr !== null));
	const partial = $derived((splits.at(-1)?.to_km ?? 0) % 1 >= 0.05);
	const whole = (km: number) => num(km, km % 1 >= 0.05 ? 1 : 0);
</script>

{#if splits.length > 1}
	<section class="card">
		<div class="head"><h2>{byFive ? t('Tous les 5 km') : t('Au kilomètre')}</h2><span>{rates ? t('allure et bpm') : t('allure')}</span></div>
		<ol class="rec">
			{#each splits as s (s.from_km)}
				<li>
					<span class={['km muted', partial && 'partial']}>{whole(s.to_km)}</span>
					<span class="track" aria-hidden="true"><span style:width="{width(s.pace_s)}%"></span></span>
					<span class="strong">{clock(s.pace_s)}</span>
					{#if rates}<span class="hr small muted">{s.hr ?? ''}</span>{/if}
				</li>
			{/each}
		</ol>
	</section>
{/if}

<style>
	ol { list-style: none; padding: 0; display: flex; flex-direction: column; gap: 10px; }
	li { display: flex; align-items: center; gap: 12px; line-height: 1.3; font-variant-numeric: tabular-nums; }
	.km { flex: none; min-width: 20px; }
	.partial { min-width: 34px; }
	.track { flex: 1; height: 16px; border-radius: 5px; background: var(--soft); overflow: hidden; }
	.track span { display: block; height: 100%; border-radius: 5px; background: var(--c); }
	.strong { flex: none; min-width: 40px; text-align: right; }
	.hr { flex: none; min-width: 26px; text-align: right; }
</style>
