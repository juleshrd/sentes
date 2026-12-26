<script lang="ts">
	import { dayMonth, daysBetween } from '#lib/dates.js';
	/** One line per race. The range is drawn when given, faster times on top. */
	interface Line { n?: number; tone: string; points: { date: string; value: number; low?: number; high?: number }[] }
	let { lines, to, format, step, label }: { lines: Line[]; to: string; format: (value: number) => string; /** Room between two marks of the scale, from the roundest. */ step: number[]; label: string } = $props();
	const W = 320, H = 190;

	/** A short history fills the width rather than a corner of it. */
	const from = $derived(lines.reduce((first, l) => (l.points[0] && l.points[0].date < first ? l.points[0].date : first), to));
	const scale = $derived.by(() => {
		const values = lines.flatMap((l) => l.points.flatMap((p) => [p.value, p.low ?? p.value, p.high ?? p.value]));
		const low = Math.min(...values), high = Math.max(...values);
		const by = step.find((s) => high - low <= s * 3) ?? step.at(-1)!;
		const start = Math.floor(low / by) * by;
		const end = Math.max(start + by, Math.ceil(high / by) * by);
		return { start, end, marks: Array.from({ length: Math.round((end - start) / by) + 1 }, (_, i) => start + i * by) };
	});
	const days = $derived(Math.max(1, daysBetween(from, to)));
	const x = (date: string) => (daysBetween(from, date) / days) * W;
	const y = (value: number) => ((value - scale.start) / (scale.end - scale.start)) * H;
	const path = (points: [number, number][]) => points.map(([a, b]) => `${a.toFixed(1)} ${b.toFixed(1)}`).join('L');
	const lined = $derived(lines.map((l) => {
		const last = l.points.at(-1);
		const known = l.points.filter((p) => p.low !== undefined && p.high !== undefined);
		return {
			...l, d: `M${path(l.points.map((p) => [x(p.date), y(p.value)]))}`,
			band: known.length > 1 ? `M${path([...known.map((p): [number, number] => [x(p.date), y(p.low!)]), ...known.toReversed().map((p): [number, number] => [x(p.date), y(p.high!)])])}Z` : null,
			end: last && { left: (x(last.date) / W) * 100, top: (y(last.value) / H) * 100 }
		};
	}));
	/** Two races of the same pace end at the same height: the lower number moves down. */
	const drawn = $derived.by(() => {
		let last = -Infinity;
		const tops = new Map(lined.toSorted((a, b) => (a.end?.top ?? 0) - (b.end?.top ?? 0)).map((l) => [l, (last = Math.max(last + 12.5, l.end?.top ?? 0))]));
		return lined.map((l) => ({ ...l, end: l.end && { ...l.end, top: tops.get(l)! } }));
	});
</script>

<div>
	<div class="plot" role="img" aria-label={label}>
		<div class="scale small muted">{#each scale.marks as mark (mark)}<span style:top="{(y(mark) / H) * 100}%">{format(mark)}</span>{/each}</div>
		<div class="area">
			<svg width="100%" height="100%" viewBox="0 0 {W} {H}" preserveAspectRatio="none">
				{#each scale.marks as mark (mark)}<line x1="0" x2={W} y1={y(mark)} y2={y(mark)} stroke="var(--line)" vector-effect="non-scaling-stroke" />{/each}
				{#each drawn as line, i (i)}
					<g class={line.tone}>
						{#if line.band}<path d={line.band} fill="var(--cs)" />{/if}
						<path d={line.d} fill="none" stroke="var(--c)" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" />
					</g>
				{/each}
			</svg>
			{#each drawn as line, i (i)}{#if line.end}<span class={['end', line.tone, !line.n && 'dot']} style:left="{line.end.left}%" style:top="{line.end.top}%">{line.n ?? ''}</span>{/if}{/each}
		</div>
	</div>
	<div class="dates small muted"><span>{dayMonth(from)}</span><span>{dayMonth(to)}</span></div>
</div>

<style>
	.plot { display: flex; height: 190px; margin: 8px 11px 8px 0; }
	.scale { position: relative; flex: none; width: 52px; }
	.scale span { position: absolute; left: 0; translate: 0 -50%; white-space: nowrap; }
	.area { position: relative; flex: 1; }
	svg { display: block; overflow: visible; }
	.end { position: absolute; translate: -50% -50%; display: grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; background: var(--c); color: var(--card); font-size: 13px; font-weight: 650; letter-spacing: 0; box-shadow: 0 0 0 2px var(--card); }
	.dot { width: 12px; height: 12px; }
	.dates { display: flex; justify-content: space-between; margin-left: 52px; }
	@media (min-width: 1000px) and (min-height: 500px) { .plot { height: 280px; } }
</style>
