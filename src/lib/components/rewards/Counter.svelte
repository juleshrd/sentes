<script lang="ts">
	import { region } from '#lib/i18n/index.js';
	interface Props {
		value: number;
		from?: number;
		decimals?: number;
		duration?: number;
		delay?: number;
	}
	let { value, from = 0, decimals = 0, duration = 1100, delay = 0 }: Props = $props();

	let shown = $state<number>();
	const formatter = $derived(new Intl.NumberFormat(region(), { minimumFractionDigits: decimals, maximumFractionDigits: decimals }));
	const text = $derived(formatter.format(shown ?? from));

	$effect(() => {
		if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
			shown = value;
			return;
		}
		const start = performance.now() + delay;
		let frame = requestAnimationFrame(function tick(now) {
			const t = Math.min(1, Math.max(0, (now - start) / duration));
			shown = from + (value - from) * (1 - (1 - t) ** 4);
			if (t < 1) frame = requestAnimationFrame(tick);
		});
		return () => cancelAnimationFrame(frame);
	});
</script>

<span aria-hidden="true">{text}</span><span class="sr">{formatter.format(value)}</span>

<style>
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
</style>
