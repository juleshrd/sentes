<script lang="ts">
	import { t } from '#lib/i18n/index.js';
	interface Props { value: number | null; label: string; sub: string; tone: 'rec' | 'sleep' | 'effort'; unit?: string }
	let { value, label, sub, tone, unit = '' }: Props = $props();
	const LENGTH = 2 * Math.PI * 42;
	const filled = $derived((LENGTH * Math.min(100, value ?? 0)) / 100);
</script>

<div class="ring {tone}">
	<svg aria-hidden="true" viewBox="0 0 96 96">
		<circle cx="48" cy="48" r="42" fill="none" stroke="var(--cs)" stroke-width="7" />
		{#if value}
			<circle cx="48" cy="48" r="42" fill="none" stroke="var(--c)" stroke-width="7" stroke-linecap="round" stroke-dasharray="{filled} {LENGTH}" transform="rotate(-90 48 48)" />
		{/if}
		<text x="48" y="57" text-anchor="middle" font-size="27" font-weight="700" fill="var(--ink)" letter-spacing="-1">{value ?? '–'}{#if value !== null && unit}<tspan font-size="14">{unit}</tspan>{/if}</text>
	</svg>
	<div>
		<div class="strong">{label}<span class="sr"> {value ?? t('indisponible')}{value !== null ? unit : ''}</span></div>
		<div class="small muted">{sub}</div>
	</div>
</div>

<style>
	.ring { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 8px; text-align: center; }
	svg { width: 100%; max-width: 82px; }
	.sr { position: absolute; clip-path: inset(50%); }
	.strong { font-size: 15px; font-weight: 580; }
	.small { font-size: 13px; }
</style>
