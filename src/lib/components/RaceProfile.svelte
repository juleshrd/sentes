<script lang="ts">
	import { t } from '#lib/i18n/index.js';
	import { num } from '#lib/format.js';
	import type { RaceRoute } from '#lib/types.js';

	interface Props { route: RaceRoute; /** The numbers of the list below, at their kilometre. */ marks: { n: number; km: number }[] }
	let { route, marks }: Props = $props();
	const W = 320, H = 130, TOP = 34;

	const shape = $derived.by(() => {
		const heights = route.profile.map((p) => p[1]);
		const low = Math.min(...heights), high = Math.max(...heights);
		// A flat course stays flat.
		const span = Math.max(60, high - low);
		const place = ([at, height]: [number, number]) => `${((at / route.distance_m) * W).toFixed(1)} ${(H - 6 - ((height - low) / span) * (H - 6 - TOP)).toFixed(1)}`;
		const area = (points: [number, number][]) => `M${((points[0][0] / route.distance_m) * W).toFixed(1)} ${H}L${points.map(place).join('L')}L${((points.at(-1)![0] / route.distance_m) * W).toFixed(1)} ${H}Z`;
		const climbs = route.climbs.map((c) => route.profile.filter(([at]) => at >= c.from_m && at <= c.to_m)).filter((part) => part.length > 1);
		return { low, high, line: `M${route.profile.map(place).join('L')}`, area: area(route.profile), climbs: climbs.map(area) };
	});
	/** Numbers too close to the one before would overlap: those keep only their line. */
	const placed = $derived.by(() => {
		let last = -Infinity;
		return marks.map((mark) => {
			const left = Math.min(100, (mark.km * 100_000) / route.distance_m);
			const shown = left - last >= 7;
			if (shown) last = left;
			return { ...mark, left, shown };
		});
	});
</script>

<div>
	<div class="plot" role="img" aria-label={t('Profil altimétrique, {n} m de dénivelé positif', { n: num(route.gain_m ?? 0) })}>
		<svg width="100%" height="100%" viewBox="0 0 {W} {H}" preserveAspectRatio="none">
			<path d={shape.area} fill="var(--soft)" />
			{#each shape.climbs as d (d)}<path {d} fill="var(--effort)" opacity="0.85" />{/each}
			<path d={shape.line} fill="none" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
		</svg>
		{#each placed as mark (mark.n)}
			<span class="mark" style:left="{mark.left}%">{#if mark.shown}<b>{mark.n}</b>{/if}</span>
		{/each}
	</div>
	<div class="ends small muted"><span>0</span><span>{t('de {low} à {high} m d’altitude', { low: num(shape.low), high: num(shape.high) })}</span><span>{num(route.distance_m / 1000, 1)} km</span></div>
</div>

<style>
	.plot { position: relative; height: 150px; }
	.mark { position: absolute; inset-block: 0; width: 0; border-left: 1px dashed var(--field); }
	b { position: absolute; top: 0; left: 0; translate: -50% 0; display: grid; place-items: center; width: 21px; height: 21px; border-radius: 50%; background: var(--ink); color: var(--card); font-size: 12px; font-weight: 650; letter-spacing: 0; }
	.ends { display: flex; justify-content: space-between; margin-top: 6px; }
	@media (min-width: 1000px) and (min-height: 500px) { .plot { height: 180px; } }
</style>
