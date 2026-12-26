<script lang="ts">
	import { t } from '#lib/i18n/index.js';
	import { untrack } from 'svelte';
	import type { Map } from 'maplibre-gl';
	import { loadMapLibre } from '#lib/map/engine.js';
	import { clearing, createMist, flatMap, INK, movedBy, type Pixel } from '#lib/map/fog.js';
	import { buildBackdrop } from '#lib/map/style.js';
	import { grown, treadWidth, TREAD } from '#lib/map/habits.js';
	import { bounds, projection, slice } from '#lib/route.js';
	import type { Habits, LinePoint, Place } from '#lib/types.js';

	type Coordinates = [number, number][];
	interface Props {
		/** Paths already uncovered. */
		known: Coordinates[];
		/** The outing that uncovers more. */
		line?: LinePoint[] | null;
		fresh?: [number, number][];
		places?: Place[];
		/** Draws paths by how often they are taken, instead of what was found. */
		trodden?: Pick<Habits, 'paths' | 'steps'> | null;
		/** The one to bring out. */
		chosen?: Coordinates[] | null;
		/** What to show first. */
		view: Coordinates;
		/** How much of the outing has been run, from 0 to 1. */
		progress?: number;
	}
	let { known, line = null, fresh = [], places = [], trodden = null, chosen = null, view, progress = 1 }: Props = $props();

	let box: HTMLDivElement, canvas: HTMLCanvasElement;
	let map = $state.raw<Map>();
	let dark = $state(false);
	let size = $state.raw<[number, number]>([0, 0]);
	/** Where the map stands: changes at every move. */
	let moved = $state(0);
	const mist = createMist();
	const PADDING = $derived(size[0] > 600 ? 80 : 40);
	const pointsOf = (points: Coordinates) => points.map(([x, y]): LinePoint => [x, y, 0]);

	export function recentre(points = view) {
		map?.fitBounds(bounds(points), { padding: PADDING, bearing: 0, pitch: 0, maxZoom: 16 });
	}

	/** Until the map is there, or without a network, the paths are drawn on their own. */
	const place = $derived.by(() => {
		void moved;
		if (map) return ([lon, lat]: readonly [number, number, ...unknown[]]): Pixel => { const p = map!.project([lon, lat]); return [p.x, p.y]; };
		return projection(pointsOf(view), size[0], size[1], PADDING);
	});
	const metres = $derived.by(() => {
		const [lon, lat] = view[0], [x, y] = place([lon, lat]), [x2, y2] = place([lon, lat + 0.01]);
		return 1112 / Math.max(1e-6, Math.hypot(x2 - x, y2 - y));
	});
	const end = $derived(line?.at(-1)?.[2] ?? 0);
	const head = $derived(end * progress);
	const marks = $derived(places.map((p) => ({ p, at: place([p.lon, p.lat]), from: line && progress < 1 ? passedAt(p) : 0 }))
		.filter(({ at: [x, y], from }) => from <= head && x > 0 && y > 0 && x < size[0] && y < size[1]));
	/** Names that would cover one another wait for a closer look. */
	const named = $derived(marks.filter(({ at: [x, y] }, i) => !marks.slice(0, i).some(({ at: [a, b] }) => Math.abs(a - x) < 150 && Math.abs(b - y) < 26)));

	function passedAt(p: Place) {
		const across = Math.cos((p.lat * Math.PI) / 180);
		let best = Infinity, at = 0;
		for (const [lon, lat, d] of line!) {
			const gap = Math.hypot((lon - p.lon) * across, lat - p.lat);
			if (gap < best) [best, at] = [gap, d];
		}
		return at;
	}

	// Each path is built when it changes, never when the map moves, and only if the view draws it.
	const flat = flatMap(untrack(() => view[0]));
	const old = $derived(flat.pathOf(known));
	const run = $derived(line && head > 0 ? flat.pathOf([slice(line, 0, head)]) : null);
	const added = $derived(line && flat.pathOf(fresh.filter(([from]) => from < head).map(([from, to]) => slice(line, from, Math.min(to, head)))));
	const grades = $derived(trodden && grown(trodden, progress).map(flat.pathOf));
	const favourite = $derived(chosen && flat.pathOf(chosen));

	$effect(() => {
		const [width, height] = size;
		if (!width || !height) return;
		const ratio = Math.min(2, devicePixelRatio);
		if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) [canvas.width, canvas.height] = [Math.round(width * ratio), Math.round(height * ratio)];
		const ctx = canvas.getContext('2d')!;
		ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
		const c = INK[dark ? 'dark' : 'light'];
		const matrix = new DOMMatrix(flat.matrix(place));
		const cleared = trodden ? [] : [old, run].filter((path) => path !== null).map((path) => movedBy(matrix, path));
		// Mist is for what is left to find: habits need the whole map.
		if (trodden) ctx.clearRect(0, 0, width, height);
		else mist(ctx, width, height, dark, cleared, clearing(metres));
		ctx.lineCap = ctx.lineJoin = 'round';
		const stroke = (path: Path2D, colour: string, wide: number, opacity = 1) => { ctx.globalAlpha = opacity; ctx.strokeStyle = colour; ctx.lineWidth = wide; ctx.stroke(path); };
		if (grades) {
			const colours = TREAD[dark ? 'dark' : 'light'];
			grades.map((path) => movedBy(matrix, path)).forEach((path, i) => {
				const wide = treadWidth(i, metres);
				if (i > 1) stroke(path, c.casing, wide * 1.4, chosen ? 0.3 : 0.8);
				stroke(path, colours[i], wide, chosen ? 0.35 : 1);
			});
			if (!favourite) return;
			const path = movedBy(matrix, favourite);
			stroke(path, c.casing, 13);
			stroke(path, colours[3], 8);
			return;
		}
		for (const path of cleared) stroke(path, c.path, 1.8, line ? 0.42 : 0.7);
		if (!line || !run || !added) return;
		const found = movedBy(matrix, added);
		stroke(found, c.casing, 7.5);
		stroke(found, c.fresh, 4);
		if (progress >= 1) return;
		const [x, y] = place(slice(line, head, head)[0]);
		ctx.beginPath();
		ctx.arc(x, y, 8, 0, 7);
		ctx.fillStyle = c.fresh;
		ctx.fill();
		ctx.strokeStyle = '#fff';
		ctx.lineWidth = 3;
		ctx.stroke();
	});

	$effect(() => {
		const watcher = new ResizeObserver(() => (size = [box.clientWidth, box.clientHeight]));
		watcher.observe(box);
		const scheme = matchMedia('(prefers-color-scheme: dark)');
		const onScheme = () => (dark = scheme.matches);
		onScheme();
		scheme.addEventListener('change', onScheme);
		return () => { watcher.disconnect(); scheme.removeEventListener('change', onScheme); };
	});

	/** Under the mist, no names: half of them would be cut, and the places found say the rest. */
	const style = (night: boolean, clear: boolean) => {
		if (clear) return buildBackdrop(night, true);
		const all = buildBackdrop(night);
		return { ...all, layers: all.layers.filter((l) => l.type !== 'symbol') };
	};
	const clear = $derived(Boolean(trodden));
	let styled = '';
	$effect(() => {
		const wanted = `${dark},${clear}`;
		if (!map || styled === wanted) return;
		if (styled) map.setStyle(style(dark, clear));
		styled = wanted;
	});
	/** Going from what was found to the habits, the same map moves to the usual ground. */
	let framed: Coordinates | undefined;
	$effect(() => {
		if (map && framed && framed !== view) recentre();
		if (map) framed = view;
	});
	$effect(() => {
		let gone = false, created: Map | undefined;
		void (async () => {
			try {
				const engine = await loadMapLibre();
				if (gone) return;
				const night = matchMedia('(prefers-color-scheme: dark)').matches, opened = untrack(() => ({ clear, view }));
				styled = `${night},${opened.clear}`;
				framed = opened.view;
				created = new engine.Map({
					container: box, attributionControl: false, dragRotate: false, pitchWithRotate: false, maxZoom: 17, fadeDuration: 150,
					style: style(night, opened.clear), bounds: bounds(opened.view), fitBoundsOptions: { padding: box.clientWidth > 600 ? 80 : 40, maxZoom: 16 },
					locale: { 'Map.Title': t('Ma carte') }
				});
				created.touchZoomRotate?.disableRotation();
				created.on('move', () => moved++);
				created.on('resize', () => moved++);
				created.on('error', ({ error }) => console.warn('[map]', error.message));
				map = created;
			} catch (error) {
				// No WebGL, or no network: the mist and the paths stay.
				console.warn('[map]', error);
			}
		})();
		return () => { gone = true; created?.remove(); };
	});
</script>

<div class="map">
	<div class="ground" bind:this={box}></div>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
	{#each marks as { p, at: [x, y] } (`${p.name}${p.lon}`)}
		<span class={['mark', { fresh: line }]} style:left="{x}px" style:top="{y}px">{#if (line || metres < 9) && named.some((n) => n.p === p)}<b class={{ left: x > size[0] * 0.6 }}>{p.name}</b>{/if}</span>
	{/each}
	<p class="credit"><a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a> © <a href="https://www.openmaptiles.org" target="_blank" rel="noreferrer">OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a></p>
</div>

<style>
	.map { position: relative; width: 100%; height: 100%; overflow: hidden; background: light-dark(#dde5ed, #12151a); }
	.ground, canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
	canvas, .mark { pointer-events: none; }
	.mark { position: absolute; width: 11px; height: 11px; margin: -5.5px; border: 3px solid var(--ink); border-radius: 50%; background: var(--card); }
	.fresh { width: 15px; height: 15px; margin: -7.5px; border: 4px solid var(--accent); animation: found 0.35s ease-out; }
	@keyframes found { from { transform: scale(0); } 60% { transform: scale(1.5); } }
	b { position: absolute; top: 50%; left: 15px; max-width: 170px; overflow: hidden; padding: 1px 7px; border-radius: 7px; background: var(--card); color: var(--ink); font-size: 13px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; box-shadow: 0 1px 5px #0003; transform: translateY(-50%); }
	.left { right: 15px; left: auto; }
	.credit { position: absolute; right: 0; bottom: 0; z-index: 1; padding: 2px 7px; border-radius: 8px 0 0 0; background: light-dark(#ffffffb8, #0c0c0eb0); color: var(--muted); font-size: 10px; line-height: 1.4; }
	.credit a { text-decoration: none; }
	@media (prefers-reduced-motion: reduce) { .fresh { animation: none; } }
</style>
