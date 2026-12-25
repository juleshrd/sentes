<script lang="ts">
	import { t } from '#lib/i18n/index.js';
	import type { Exercise } from '#lib/exercises.js';
	let { exercise }: { exercise: Exercise } = $props();
	const d = $derived(exercise.drawing);
	const path = (points: [number, number][]) => points.map((p) => p.join(',')).join(' ');
</script>

<svg viewBox="0 -28 240 160" role="img" aria-label={t('Schéma : {name}', { name: t(exercise.name) })}>
	<defs><marker id="arrow" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 10 5 0 10Z" fill="var(--effort)" /></marker></defs>
	<path d="M0 126H240" stroke="var(--line)" stroke-width="3" />
	{#if d.props}<path d={d.props} fill="none" stroke="var(--muted)" stroke-width="2.5" />{/if}
	<g fill="none" stroke="var(--ink)" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">
		<g opacity="0.3">
			{#if d.legs[1]}<polyline points={path([d.hip, ...d.legs[1]])} />{/if}
			{#if d.arms[1]}<polyline points={path([d.shoulder, ...d.arms[1]])} />{/if}
		</g>
		{#each d.focus as f, i (i)}<polyline points={path(f)} stroke="var(--effort)" stroke-width="13" />{/each}
		<polyline points={path([d.shoulder, d.hip, ...d.legs[0]])} />
		<polyline points={path([d.shoulder, ...d.arms[0]])} />
	</g>
	<circle cx={d.head[0]} cy={d.head[1]} r="9" fill="var(--ink)" />
	{#each d.arrows ?? [] as a (a)}<path d={a} fill="none" stroke="var(--effort)" stroke-width="3" marker-end="url(#arrow)" />{/each}
</svg>

<style>
	svg { width: 100%; max-height: 240px; }
</style>
