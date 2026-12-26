import { mercatorY } from '../route.js';

/** Draws the mist over the map, on screen and in shared pictures. */
export type Pixel = [number, number];

const MIST = {
	light: { base: '#dde5ed', thin: '255,255,255', thick: '178,193,208', cloud: 0.5 },
	dark: { base: '#12151a', thin: '58,66,78', thick: '9,11,14', cloud: 0.2 }
};
export const INK = { light: { path: '#1a1d22', fresh: '#ed682f', casing: '#ffffff' }, dark: { path: '#f3f3f5', fresh: '#ff915c', casing: '#0c0c0e' } };

/** The same clouds every time, so that they stay still while the map moves. */
function clouds(ctx: CanvasRenderingContext2D, width: number, height: number, dark: boolean) {
	const c = MIST[dark ? 'dark' : 'light'];
	ctx.globalAlpha = 0.97;
	ctx.fillStyle = c.base;
	ctx.fillRect(0, 0, width, height);
	ctx.globalAlpha = 1;
	let seed = 5;
	const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
	for (let i = 0; i < 46; i++) {
		const x = random() * width, y = random() * height, size = (0.14 + random() * 0.24) * Math.max(width, height);
		const tone = i % 3 ? c.thin : c.thick;
		const glow = ctx.createRadialGradient(x, y, 0, x, y, size);
		glow.addColorStop(0, `rgba(${tone},${c.cloud})`);
		glow.addColorStop(1, `rgba(${tone},0)`);
		ctx.fillStyle = glow;
		ctx.fillRect(0, 0, width, height);
	}
}

export function pathOf(lines: Pixel[][]): Path2D {
	const path = new Path2D();
	for (const line of lines) line.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
	return path;
}

type Position = readonly [number, number, ...unknown[]];
/** Per degree: fine enough for the closest zoom. */
const UNITS = 100_000;
/**
 * Positions on a flat map around `origin`, north up. Paths are built once from it: as the map never turns or tilts,
 * one matrix is then enough to draw them wherever it stands.
 */
export function flatMap([lon0, lat0]: Position) {
	const top = mercatorY(lat0);
	const flat = ([lon, lat]: Position): Pixel => [(lon - lon0) * UNITS, (top - mercatorY(lat)) * UNITS];
	return {
		pathOf: (lines: Position[][]) => pathOf(lines.map((line) => line.map(flat))),
		/** From the flat map to the screen, in the order of `DOMMatrix`. `place` tells where a position is on screen. */
		matrix(place: (position: Position) => Pixel): [number, number, number, number, number, number] {
			// A degree apart, a rounded position on screen does not matter.
			const [x, y] = place([lon0, lat0]), scale = (place([lon0 + 1, lat0])[0] - x) / UNITS;
			return [scale, 0, 0, scale, x, y];
		}
	};
}

/** Where the matrix puts a path, its lines still as wide as they are asked for. */
export function movedBy(matrix: DOMMatrix, path: Path2D): Path2D {
	const copy = new Path2D();
	copy.addPath(path, matrix);
	return copy;
}

/** Soft edges from strokes on top of each other: Safari has no blur on a canvas. */
const EDGES = [[1.5, 0.16], [1.3, 0.2], [1.12, 0.3], [0.95, 0.45], [0.78, 0.75], [0.6, 1]];

/** Mist everywhere, except along `cleared`. */
export function createMist() {
	let sky: HTMLCanvasElement | undefined, key = '';
	return (ctx: CanvasRenderingContext2D, width: number, height: number, dark: boolean, cleared: Path2D[], wide: number) => {
		if (key !== (key = `${width},${height},${dark}`) || !sky) {
			sky = document.createElement('canvas');
			// Clouds have no detail: a small picture is enough.
			[sky.width, sky.height] = [Math.ceil(width / 4), Math.ceil(height / 4)];
			clouds(sky.getContext('2d')!, sky.width, sky.height, dark);
		}
		ctx.save();
		ctx.globalCompositeOperation = 'source-over';
		// The last path drawn leaves its own transparency behind: the mist must stay thick.
		ctx.globalAlpha = 1;
		ctx.clearRect(0, 0, width, height);
		ctx.drawImage(sky, 0, 0, width, height);
		ctx.globalCompositeOperation = 'destination-out';
		ctx.lineCap = ctx.lineJoin = 'round';
		for (const [size, strength] of EDGES) {
			ctx.globalAlpha = strength;
			ctx.lineWidth = wide * size;
			for (const path of cleared) ctx.stroke(path);
		}
		ctx.restore();
	};
}

/** How wide a cleared path looks, from the metres in a pixel. */
export const clearing = (metres: number, least = 22) => Math.max(least, 420 / metres);

/** Where the runner goes most: holidays far away would shrink the usual paths to dots. */
export function busiest<T extends (readonly [number, number, ...unknown[]])[]>(lines: T[]): T[] {
	const area = ([[lon, lat]]: T) => `${Math.round(lon * 2)},${Math.round(lat * 2)}`;
	return [...Map.groupBy(lines, area).values()].sort((a, b) => b.length - a.length)[0] ?? [];
}
