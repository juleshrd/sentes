<script lang="ts" module>
	/** `shade` goes from the plain colour to its lightest tint. 3 is an outline: planned, not done yet. */
	export interface Part { from: number; to: number; shade?: 0 | 1 | 2 | 3 }
	export interface Bar { tick: string; parts: Part[]; mark?: number | null }
</script>

<script lang="ts">
	interface Props {
		bars: Bar[];
		/** The bar being read, by touch, mouse or keyboard. */
		selected: number | null;
		/** Bars after this one are in the future. */
		last: number;
		tone: 'rec' | 'effort' | 'sleep';
		label: string;
		describe: (index: number) => string;
		min?: number;
		max: number;
		lines: { at: number; label: string; strong?: boolean }[];
		/** Time runs down the page. */
		down?: boolean;
		height?: number;
	}
	let { bars, selected = $bindable(), last, tone, label, describe, min = 0, max, lines, down = false, height = 190 }: Props = $props();

	const place = (value: number) => (Math.min(1, Math.max(0, (value - min) / (max - min))) * 100);
	const side = $derived(down ? 'top' : 'bottom');
	let plot: HTMLElement;
	let before: number | null = null;

	function barAt(event: PointerEvent) {
		const { left, width } = plot.getBoundingClientRect();
		return Math.max(0, Math.min(last, Math.floor(((event.clientX - left) / width) * bars.length)));
	}
	function press(event: PointerEvent) {
		before = selected;
		selected = barAt(event);
	}
	function move(event: PointerEvent) {
		if (event.pointerType !== 'mouse' && !event.buttons) return;
		const index = barAt(event);
		if (index !== selected) before = null;
		selected = index;
	}
	/** A second tap on the same bar goes back to the average. */
	function release(event: PointerEvent) {
		if (event.pointerType !== 'mouse' && before === selected) selected = null;
		before = null;
	}
	function key(event: KeyboardEvent) {
		const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
		if (event.key === 'Escape') selected = null;
		else if (event.key === 'Home') selected = 0;
		else if (event.key === 'End') selected = last;
		else if (step) selected = Math.max(0, Math.min(last, (selected ?? last + (step < 0 ? 1 : 0)) + step));
		else return;
		event.preventDefault();
	}
</script>

<div class="chart {tone}" style:--n={bars.length}>
	<div class="field" style:height="{height}px">
		<div class="lines" aria-hidden="true">
			{#each lines as line (line.at)}<span class={{ strong: line.strong }} style="{side}: {place(line.at)}%"><small>{line.label}</small></span>{/each}
		</div>
		<div
			class="plot" bind:this={plot} role="slider" tabindex="0" aria-label={label}
			aria-valuemin={0} aria-valuemax={last} aria-valuenow={selected ?? last} aria-valuetext={describe(selected ?? last)}
			onpointerdown={press} onpointermove={move} onpointerup={release} onkeydown={key}
			onpointerleave={(e) => { if (e.pointerType === 'mouse') selected = null; }}
		>
			{#each bars as bar, i (i)}
				<div class={['slot', { on: selected === i, off: selected !== null && selected !== i }]}>
					{#each bar.parts as part, p (p)}
						{const [low, high] = $derived([place(part.from), place(part.to)])}
						<span class={['part', `s${part.shade ?? 0}`, { first: p === 0, final: p === bar.parts.length - 1, float: down }]} style="{side}: {low}%; height: {high - low}%"></span>
					{/each}
					{#if bar.mark}<i style="{side}: {place(bar.mark)}%"></i>{/if}
				</div>
			{/each}
		</div>
	</div>
	<div class="ticks small muted" aria-hidden="true">{#each bars as bar, i (i)}<span class={{ on: selected === i }}>{bar.tick}</span>{/each}</div>
</div>

<style>
	.chart { --gutter: 38px; --s1: color-mix(in oklab, var(--c) 58%, var(--card)); --s2: color-mix(in oklab, var(--c) 30%, var(--card)); min-width: 0; }
	.field { position: relative; margin-top: 8px; }
	.lines, .plot { position: absolute; inset: 0; }
	.plot { right: var(--gutter); display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); border-bottom: 1px solid var(--line); touch-action: pan-y; cursor: default; user-select: none; -webkit-user-select: none; border-radius: 4px 4px 0 0; }
	.lines span { position: absolute; left: 0; right: 0; height: 0; border-top: 1px solid var(--line); }
	.lines .strong { border-top: 1.5px dashed var(--field); }
	.lines small { position: absolute; right: 0; top: -9px; width: var(--gutter); padding-left: 6px; background: var(--card); font-size: 13px; line-height: 18px; color: var(--muted); white-space: nowrap; }
	.slot { position: relative; transition: opacity 0.12s; }
	.off { opacity: 0.42; }
	.part { position: absolute; left: 50%; width: clamp(3px, 68%, 34px); min-height: 2px; translate: -50% 0; background: var(--c); }
	.s1 { background: var(--s1); }
	.s2 { background: var(--s2); }
	.s3 { background: none; border: 1.5px dashed var(--c); border-bottom: 0; }
	/* A hairline of card between the pieces of a bar. */
	.part:not(.first, .s3) { border-bottom: 1.5px solid var(--card); }
	.final { border-top-left-radius: min(5px, 40%); border-top-right-radius: min(5px, 40%); }
	.float { border-radius: 5px; }
	i { position: absolute; left: 8%; right: 8%; height: 2px; margin-top: -1px; border-radius: 1px; background: var(--ink); box-shadow: 0 0 0 1px var(--card); }
	.ticks { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); margin: 6px var(--gutter) 0 0; font-size: 13px; min-height: 18px; }
	.ticks span { display: flex; justify-content: center; white-space: nowrap; }
	.ticks .on { color: var(--ink); font-weight: 650; }
	@media (prefers-reduced-motion: reduce) { .slot { transition: none; } }
</style>
