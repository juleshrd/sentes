<script lang="ts">
	import { t } from '#lib/i18n/index.js';
	import type { Map, Marker } from 'maplibre-gl';
	import { loadMapLibre } from '#lib/map/engine.js';
	import { boundsOf, buildStyle, type Base } from '#lib/map/style.js';
	import { pointAt, svgPath } from '#lib/route.js';
	import type { Climb, LinePoint } from '#lib/types.js';

	interface Props {
		line: LinePoint[];
		climbs?: Climb[];
		base?: Base;
		focus?: Climb | null;
		/** Distance to point at, in metres. */
		at?: number | null;
		/** false: a picture, that lets the page scroll. */
		interactive?: boolean;
	}
	let { line, climbs = [], base = 'plan', focus = null, at = null, interactive = false }: Props = $props();

	let box: HTMLDivElement;
	let map = $state.raw<Map>();
	let marker: Marker | undefined;
	let ready = $state(false);
	let dark = $state(false);
	const padding = $derived(interactive ? 48 : 28);

	export function recentre() {
		map?.fitBounds(boundsOf(line, null), { padding, bearing: 0, pitch: 0, maxZoom: 17 });
	}

	$effect(() => {
		const scheme = matchMedia('(prefers-color-scheme: dark)');
		const onScheme = () => (dark = scheme.matches);
		onScheme();
		scheme.addEventListener('change', onScheme);
		let gone = false;
		const observer = new IntersectionObserver(([entry]) => {
			if (!entry.isIntersecting) return;
			observer.disconnect();
			void open();
		}, { rootMargin: '200px' });
		observer.observe(box);

		async function open() {
			try {
				const engine = await loadMapLibre();
				if (gone) return;
				const created = new engine.Map({
					container: box, interactive, attributionControl: false, dragRotate: false, pitchWithRotate: false, maxZoom: 18, fadeDuration: 150,
					style: buildStyle({ base, dark, line, climbs, focus, detailed: interactive }),
					bounds: boundsOf(line, null), fitBoundsOptions: { padding, maxZoom: 17 },
					locale: { 'Map.Title': t('Carte de la sortie') }
				});
				created.touchZoomRotate?.disableRotation();
				created.once('load', () => (ready = true));
				// Without a network, the tiles are missing but the route is still worth showing.
				created.on('error', ({ error }) => console.warn('[map]', error.message));
				const dot = document.createElement('div');
				dot.className = 'route-dot';
				marker = new engine.Marker({ element: dot });
				map = created;
			} catch (error) {
				// No WebGL, or no network: the drawing underneath stays.
				console.warn('[map]', error);
			}
		}
		return () => {
			gone = true;
			observer.disconnect();
			scheme.removeEventListener('change', onScheme);
			map?.remove();
		};
	});

	$effect(() => {
		const style = buildStyle({ base, dark, line, climbs, focus, detailed: interactive });
		if (!map) return;
		if (styled) map.setStyle(style);
		styled = true;
	});
	/** The map was created with its first style. */
	let styled = false;
	let framed: Climb | null = null;
	$effect(() => {
		if (!map || framed === focus) return;
		framed = focus;
		map.fitBounds(boundsOf(line, focus), { padding: focus ? 80 : padding, maxZoom: 16 });
	});
	$effect(() => {
		if (!map || !marker) return;
		if (at === null) marker.remove();
		else marker.setLngLat(pointAt(line, at)).addTo(map);
	});
</script>

<div class={['map', { interactive }]}>
	{#if !ready}
		<svg class="drawing" viewBox="0 0 360 240" aria-hidden="true"><path d={svgPath(line, 360, 240, 28)} /></svg>
	{/if}
	<div class={['canvas', { ready }]} bind:this={box}></div>
	<p class="credit">
		{#if base === 'ign'}© <a href="https://www.ign.fr" target="_blank" rel="noreferrer">IGN</a>
		{:else}<a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a> © <a href="https://www.openmaptiles.org" target="_blank" rel="noreferrer">OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>{/if}
	</p>
</div>

<style>
	.map { position: relative; width: 100%; height: 100%; overflow: hidden; background: light-dark(#f1efea, #141416); }
	.drawing { position: absolute; inset: 0; width: 100%; height: 100%; }
	.drawing path { fill: none; stroke: var(--ink); stroke-width: 3; stroke-linejoin: round; stroke-linecap: round; }
	.canvas { position: absolute; inset: 0; opacity: 0; transition: opacity 0.3s; }
	.canvas.ready { opacity: 1; }
	.map:not(.interactive) .canvas { pointer-events: none; }
	.credit { position: absolute; right: 0; bottom: 0; z-index: 1; padding: 2px 7px; border-radius: 8px 0 0 0; background: light-dark(#ffffffb8, #0c0c0eb0); color: var(--muted); font-size: 10px; line-height: 1.4; }
	.credit a { text-decoration: none; }
	.canvas :global(.route-dot) { width: 18px; height: 18px; border-radius: 50%; background: var(--sleep); border: 3px solid #fff; box-shadow: 0 1px 6px #0006; }
</style>
