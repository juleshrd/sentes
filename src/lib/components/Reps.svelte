<script lang="ts">
	import { t } from '#lib/i18n/index.js';
	import { clock } from '#lib/format.js';
	import { blockFigures } from '#lib/labels-base.js';
	import type { Block, RepSet } from '#lib/types.js';
	/** Each repetition against the pace that was asked for: the higher the bar, the faster. */
	let { set, block }: { set: RepSet; block: Block } = $props();
	const paces = $derived([...set.reps.map((r) => r.pace_s), ...(set.target_s ? [set.target_s] : [])]);
	const slowest = $derived(Math.max(...paces));
	const fastest = $derived(Math.min(...paces));
	/** At least ten seconds from top to bottom, so that one second of difference looks like one. */
	const height = (pace: number) => 45 + ((slowest - pace) / Math.max(10, slowest - fastest)) * 50;
	const rates = $derived(set.reps.some((r) => r.hr !== null));
	/** Beyond this, a time no longer fits in a bar. */
	const dense = $derived(set.reps.length > 7);
	const what = $derived(blockFigures({ kind: block.kind, label: '', reps: set.reps.length, metres: block.metres, minutes: block.minutes }));
</script>

<section class="card effort">
	<div class="head"><h2>{t('Tes {reps}', { reps: what })}</h2>{#if set.target_s}<span>{t('prévu {pace} /km', { pace: clock(set.target_s) })}</span>{/if}</div>
	<p class="average"><strong>{clock(set.pace_s)}</strong> /km {t('en moyenne')}{set.hr ? `, ${set.hr} bpm` : ''}</p>
	<div class={['plot', dense && 'dense']}>
		<ol>
			{#each set.reps as r, i (i)}
				<li>
					<span class="room"><span class="bar" style:height="{height(r.pace_s)}%"><span class="time">{clock(r.pace_s)}</span></span></span>
					<span class="n">{i + 1}</span>
					{#if rates}<span class="hr">{r.hr ?? '–'}</span>{/if}
				</li>
			{/each}
		</ol>
		{#if set.target_s}<span class="target" aria-hidden="true"><span style:bottom="{height(set.target_s)}%"><b>{clock(set.target_s)}</b></span></span>{/if}
	</div>
	<p class="small muted">{rates ? t('Plus la barre monte, plus tu vas vite. Dessous, ta fréquence cardiaque.') : t('Plus la barre monte, plus tu vas vite.')}</p>
</section>

<style>
	.average { color: var(--muted); }
	.average strong { font-size: 22px; font-weight: 650; letter-spacing: -0.035em; color: var(--ink); }
	.plot { position: relative; padding-right: 44px; }
	ol { list-style: none; padding: 0; display: flex; gap: 8px; }
	li { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; font-variant-numeric: tabular-nums; }
	.room { width: 100%; height: 170px; display: flex; align-items: flex-end; }
	.bar { display: flex; align-items: flex-end; justify-content: center; width: 100%; border-radius: 9px 9px 3px 3px; background: var(--c); }
	.time { padding-bottom: 9px; font-size: 13px; font-weight: 650; color: var(--card); }
	.n { margin-top: 7px; font-size: 13px; font-weight: 650; }
	.hr { font-size: 13px; color: var(--muted); }
	.dense ol { gap: 4px; }
	.dense .time { writing-mode: vertical-rl; rotate: 180deg; padding: 9px 0 0; }
	.dense .hr { letter-spacing: -0.04em; }
	/* Over the bars only: what stands below them has its own height. */
	.target { position: absolute; inset: 0 0 auto; height: 170px; pointer-events: none; }
	.target > span { position: absolute; left: 0; right: 44px; border-top: 2px dashed var(--ink); }
	.target b { position: absolute; left: calc(100% + 8px); top: -11px; font-size: 13px; font-weight: 650; }
</style>
