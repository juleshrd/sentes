<script lang="ts">
	import { t } from '#lib/i18n/index.js';
	import type { Reward } from '#lib/rewards.js';

	let { path }: { path: Reward['path'] } = $props();

	const W = 340;
	const H = 100;
	const weeksLeft = $derived(path.race ? Math.ceil(path.race.in_days / 7) : 0);
	const total = $derived(Math.max(path.weeks.length + weeksLeft, 2));

	/** A path climbing towards the race, with a bend or two on the way. */
	const point = (t: number) => ({
		x: 14 + t * (W - 34),
		y: H - 22 - t * 48 - Math.sin(t * Math.PI * 3) * 9
	});
	const line = (from: number, to: number) => {
		const steps = 48;
		return Array.from({ length: steps + 1 }, (_, i) => {
			const p = point(from + ((to - from) * i) / steps);
			return `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
		}).join('');
	};
	const here = $derived((path.weeks.length - 1) / (total - 1));
	const dots = $derived(
		path.weeks.map((week, i) => ({
			...point(i / (total - 1)),
			key: week.start,
			complete: week.complete,
			now: i === path.weeks.length - 1
		}))
	);
	const flag = point(1);
</script>

<svg viewBox="0 0 {W} {H}" role="img" aria-label={t('{n} semaines sur {total} vers la course', { n: path.weeks.length, total })}>
	<path class="ahead" d={line(0, 1)} />
	<path class="behind" d={line(0, here)} pathLength="1" />
	{#each dots as { x, y, key, complete, now } (key)}
		<circle class={['week', { complete, now }]} cx={x} cy={y} r={now ? 7 : 4} />
	{/each}
	<path class="pole" d="M{flag.x} {flag.y}v-30" />
	<path class="flag" d="M{flag.x} {flag.y - 30}l-19 6.5 19 6.5Z" />
</svg>

<style>
	svg {
		display: block;
		width: 100%;
		overflow: visible;
	}
	.ahead,
	.behind {
		fill: none;
		stroke-linecap: round;
		stroke-width: 3;
	}
	.ahead {
		stroke: var(--line);
		stroke-dasharray: 1 8;
	}
	.behind {
		stroke: var(--effort);
		stroke-dasharray: 1;
		animation: draw 900ms 250ms ease-out backwards;
	}
	.week {
		fill: var(--card);
		stroke: var(--effort);
		stroke-width: 2.5;
	}
	.week.complete {
		fill: var(--effort);
	}
	.week.now {
		transform-box: fill-box;
		transform-origin: center;
		animation: pop 420ms 1000ms cubic-bezier(0.3, 1.8, 0.5, 1) backwards;
	}
	.pole {
		stroke: var(--ink);
		stroke-width: 2.5;
		stroke-linecap: round;
	}
	.flag {
		fill: var(--effort);
	}
	@keyframes draw {
		from {
			stroke-dashoffset: 1;
		}
	}
	@keyframes pop {
		from {
			transform: scale(0);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.behind,
		.week.now {
			animation: none;
		}
	}
</style>
