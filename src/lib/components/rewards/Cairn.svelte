<script lang="ts">
	import { t } from '#lib/i18n/index.js';
	import type { Cairn } from '#lib/rewards.js';
	import { stack } from './stones.js';

	interface Props {
		cairn: Cairn;
		/** Drops the last stone from above instead of showing it in place. */
		drop?: boolean;
		onland?: () => void;
	}
	let { cairn, drop = false, onland }: Props = $props();

	const WIDTH = 260;
	const FALL_MS = 460;
	const { placed, height } = $derived(stack(cairn.stones, cairn.target - cairn.stones.length));
	const last = $derived(cairn.stones.length - 1);
	const dropped = $derived(placed[last]);
	const top = $derived(Math.max(height + 16, 96));
	let landed = $state(false);

	$effect(() => {
		if (!drop) return;
		landed = false;
		const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const timer = setTimeout(() => {
			landed = true;
			onland?.();
		}, reduced ? 0 : 350 + FALL_MS);
		return () => clearTimeout(timer);
	});
</script>

<svg
	viewBox="{-WIDTH / 2} {-top} {WIDTH} {top + 12}"
	preserveAspectRatio="xMidYMax meet"
	role="img"
	aria-label={t('Cairn de la semaine : {done} séances sur {total}', { done: cairn.stones.length, total: cairn.target })}
	class={{ landed, cheer: landed && cairn.complete }}
	style:--fall="{FALL_MS}ms"
	style:--from="{-top - 60}px"
>
	<ellipse class="shadow" cx="0" cy="3" rx="96" ry="6" />
	<g class="pile">
		{#each placed as s, i (s.key)}
			<g transform="translate({s.x} {s.y}) rotate({s.tilt})">
				<g class={['stone', { falling: drop && i === last }]} style:--i={i}>
					<path class={{ ghost: s.ghost }} d={s.path} fill={s.color} />
					{#if !s.ghost}<path class="shine" d={s.shine} />{/if}
				</g>
			</g>
		{/each}
	</g>
	{#if drop && landed && dropped}
		<g transform="translate({dropped.x} {dropped.y})" aria-hidden="true">
			{#each [-1, -0.8, -0.55, 0.55, 0.8, 1] as side, i (side)}
				<circle
					class="dust"
					cx={side * dropped.width * 0.46}
					cy="-3"
					r={2 + (i % 3)}
					style:--dx="{side * 34}px"
					style:--dy="{-8 - (i % 3) * 9}px"
				/>
			{/each}
		</g>
	{/if}
</svg>

<style>
	svg {
		display: block;
		width: 100%;
		height: 100%;
		overflow: visible;
	}
	.shadow {
		fill: var(--ink);
		opacity: 0.09;
	}
	.ghost {
		fill: none;
		stroke: var(--ink);
		stroke-opacity: 0.22;
		stroke-width: 1.5;
		stroke-dasharray: 4 5;
	}
	.shine {
		fill: none;
		stroke: #fff;
		stroke-opacity: 0.32;
		stroke-width: 3;
		stroke-linecap: round;
	}
	.falling {
		animation: fall var(--fall) 350ms cubic-bezier(0.55, 0, 0.9, 0.5) backwards;
	}
	.landed .falling {
		animation: settle 380ms ease-out;
	}
	.landed .pile {
		animation: thump 320ms ease-out;
	}
	.cheer .stone {
		animation: hop 520ms calc(380ms + var(--i) * 70ms) cubic-bezier(0.3, 0, 0.3, 1);
	}
	.dust {
		fill: var(--ink);
		opacity: 0;
		animation: dust 520ms ease-out;
	}
	@keyframes fall {
		from {
			transform: translateY(var(--from)) rotate(-14deg);
		}
	}
	@keyframes settle {
		0% {
			transform: scale(1.07, 0.84);
		}
		35% {
			transform: translateY(-5px) rotate(2.5deg);
		}
		70% {
			transform: rotate(-1.2deg);
		}
	}
	@keyframes thump {
		0% {
			transform: scale(1.02, 0.965);
		}
		45% {
			transform: scale(0.995, 1.01);
		}
	}
	@keyframes hop {
		40% {
			transform: translateY(-13px) rotate(3deg);
		}
	}
	@keyframes dust {
		0% {
			opacity: 0.35;
		}
		100% {
			opacity: 0;
			transform: translate(var(--dx), var(--dy));
		}
	}
	@media (prefers-reduced-motion: reduce) {
		svg :global(*) {
			animation: none !important;
		}
	}
</style>
