<script lang="ts">
	import { t } from '#lib/i18n/index.js';
	import { clock, num } from '#lib/format.js';
	import type { Climb, Track } from '#lib/types.js';

	interface Props {
		track: Track;
		gain: number | null;
		/** Distance under the finger, in metres. */
		at?: number | null;
		focus?: Climb | null;
	}
	let { track, gain, at = $bindable(null), focus = null }: Props = $props();
	const W = 320, H = 120;
	type XY = readonly [number, number];

	const text = (list: XY[]) => list.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L');
	const area = (list: XY[]) => `M${list[0][0].toFixed(1)} ${H}L${text(list)}L${list.at(-1)![0].toFixed(1)} ${H}Z`;
	const shape = $derived.by(() => {
		const { points, climbs } = track;
		const end = points.at(-1)![0];
		const heights = points.map((p) => p[1]);
		const low = Math.min(...heights);
		// Flat runs stay flat: never stretch less than 40 m over the full height.
		const span = Math.max(40, Math.max(...heights) - low);
		const xy = points.map((p) => [(p[0] / end) * W, H - 10 - ((p[1] - low) / span) * (H - 22)] as const);
		return {
			end, xy,
			line: `M${text(xy)}`,
			area: area(xy),
			climbs: climbs
				.map((climb) => ({ climb, part: xy.filter((_, i) => points[i][0] >= climb.from_m && points[i][0] <= climb.to_m) }))
				.filter(({ part }) => part.length > 1)
				.map(({ climb, part }) => ({ climb, d: area(part) }))
		};
	});
	const index = $derived.by(() => {
		if (at === null) return null;
		const distance = at;
		const next = track.points.findIndex((p) => p[0] >= distance);
		return next < 0 ? track.points.length - 1 : next;
	});
	const here = $derived(index === null ? null : { point: track.points[index], xy: shape.xy[index] });
	const reading = $derived(
		here && [`km ${num(here.point[0] / 1000, 1)}`, `${num(here.point[1])} m`, clock(here.point[3]), ...(here.point[2] ? [`${here.point[2]} bpm`] : [])]
	);

	function follow(event: PointerEvent & { currentTarget: HTMLElement }) {
		const { left, width } = event.currentTarget.getBoundingClientRect();
		at = Math.min(1, Math.max(0, (event.clientX - left) / width)) * shape.end;
	}
	function onkeydown(event: KeyboardEvent) {
		const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10 }[event.key];
		if (event.key === 'Escape') at = null;
		if (!step) return;
		event.preventDefault();
		at = Math.min(shape.end, Math.max(0, (at ?? 0) + (step * shape.end) / 100));
	}
</script>

<div>
	<div
		class="plot" role="slider" tabindex="0" aria-label={t('Profil altimétrique, {n} m de dénivelé positif', { n: num(gain ?? 0) })}
		aria-valuemin={0} aria-valuemax={Math.round(shape.end)} aria-valuenow={Math.round(at ?? 0)} aria-valuetext={reading?.join(', ') ?? t('aucun point choisi')}
		onpointerdown={follow} onpointermove={follow} onpointerleave={() => (at = null)} onpointercancel={() => (at = null)} {onkeydown}
	>
		<svg aria-hidden="true" width="100%" height="100%" viewBox="0 0 {W} {H}" preserveAspectRatio="none">
			<path d={shape.area} fill="var(--soft)" />
			{#each shape.climbs as { climb, d } (d)}<path {d} fill="var(--effort)" opacity={focus && focus.from_m !== climb.from_m ? 0.3 : 0.85} />{/each}
			<path d={shape.line} fill="none" stroke="var(--ink)" stroke-width="2.2" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
		</svg>
		{#if here}
			<span class="cursor" style:left="{(100 * here.xy[0]) / W}%"><span style:top="{(100 * here.xy[1]) / H}%"></span></span>
		{/if}
	</div>
	<div class="ends small muted">
		{#if reading}{#each reading as part, i (i)}<span class="strong">{part}</span>{/each}
		{:else}<span>0</span><span>{num(shape.end / 1000, 1)} km</span>{/if}
	</div>
</div>

<style>
	/* A sideways drag reads the profile, an up or down one still scrolls the page. */
	.plot { position: relative; height: var(--profile-height, 120px); touch-action: pan-y; cursor: crosshair; user-select: none; -webkit-user-select: none; }
	.cursor { position: absolute; inset-block: 0; width: 0; border-left: 1.5px solid var(--sleep); pointer-events: none; }
	.cursor span { position: absolute; left: -7px; width: 12px; height: 12px; margin-top: -6px; border-radius: 50%; background: var(--sleep); border: 2px solid var(--card); }
	.ends { display: flex; justify-content: space-between; margin-top: 6px; min-height: 19px; }
	.ends .strong { color: var(--ink); }
</style>
