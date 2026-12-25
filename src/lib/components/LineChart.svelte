<script lang="ts">
	import { t } from '#lib/i18n/index.js';
	interface Props {
		values: (number | null)[];
		tone: 'rec' | 'sleep' | 'effort' | 'food';
		label: string;
		band?: [number, number] | null;
		height?: number;
		from?: string;
		to?: string;
	}
	let { values, tone, label, band = null, height = 100, from, to }: Props = $props();
	const W = 320;
	const known = $derived(values.filter((v) => v !== null));
	const low = $derived(Math.min(...known, ...(band ?? [])));
	const high = $derived(Math.max(...known, ...(band ?? [])));
	const pad = $derived((high - low || 1) * 0.08);
	const x = (i: number) => 6 + (i * (W - 12)) / Math.max(1, values.length - 1);
	const y = (v: number) => height - 6 - ((v - low + pad) / (high - low + 2 * pad)) * (height - 12);
	const points = $derived(values.flatMap((v, i) => (v === null ? [] : [[x(i), y(v)] as const])));
	const last = $derived(points.at(-1));
</script>

{#if points.length > 1 && last}
	<div class={tone}>
		<svg role="img" aria-label={label} width="100%" viewBox="0 0 {W} {height}" style="overflow: visible">
			{#if band}<rect x="0" y={y(band[1])} width={W} height={y(band[0]) - y(band[1])} rx="6" fill="var(--cs)" />{/if}
			<path d="M{points.map(([px, py]) => `${px.toFixed(1)} ${py.toFixed(1)}`).join('L')}" fill="none" stroke="var(--c)" stroke-width="2.4" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round" />
			<circle cx={last[0]} cy={last[1]} r="5" fill="var(--c)" stroke="var(--card)" stroke-width="2.5" />
		</svg>
		{#if from}<div class="ends small muted"><span>{from}</span><span>{to}</span></div>{/if}
	</div>
{:else}
	<p class="muted">{t('Pas encore assez de données.')}</p>
{/if}

<style>
	.ends { display: flex; justify-content: space-between; margin-top: 6px; }
</style>
