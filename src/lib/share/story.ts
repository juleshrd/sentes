/** Draws an outing as a picture to post: 1080 × 1920 for a story, or a see-through sticker. */
import { loadMapLibre } from '../map/engine.js';
import { STONE_COLORS, stack } from '../components/rewards/stones.js';
import { typeLabel } from '../labels.js';
import { buildBackdrop, groundColour } from '../map/style.js';
import type { Cairn } from '../rewards.js';
import { mercatorY } from '../route.js';
import type { LinePoint, SessionType, Track } from '../types.js';
import type { Figure } from './figures.js';
import { frame } from './privacy.js';

export type Look =
	| 'map' | 'night' | 'poster' | 'relief' | 'landscape' | 'photo'
	| 'sticker' | 'sticker-route' | 'sticker-figures' | 'sticker-card' | 'sticker-relief'
	| 'cairn' | 'cairn-photo' | 'cairn-sticker';
export const isSticker = (look: Look) => look.includes('sticker');
export const usesPhoto = (look: Look) => look.includes('photo');
export interface Story {
	look: Look;
	title: string;
	/** Date and place. */
	when: string;
	figures: Figure[];
	/** The parts of the route to show. */
	route: LinePoint[][];
	/** Mark the start and the finish. */
	ends: boolean;
	/** The recorded elevations, when there are some. */
	track: Track | null;
	/** Show them on the map's card: worth it on hills only. */
	hilly: boolean;
	type: SessionType | null;
	cairn: Cairn | null;
	/** Dark writing on a sticker, for a bright video. */
	dark: boolean;
	photo: ImageBitmap | null;
	/** Which part of the photo to keep, from 0 to 1 each way. */
	focus: [number, number];
}

export const WIDTH = 1080, HEIGHT = 1920;
/** Instagram covers the top and the bottom of a story with its own buttons. */
const TOP = 270, BOTTOM = 1650;
const EDGE = 60;
/** Canvas pixels per map pixel: names and paths stay readable on a phone. */
const MAP_RATIO = 2.5;
const DEEPEST_ZOOM = 15.5;
const CREDIT = 'OpenFreeMap © OpenMapTiles © OpenStreetMap';

const WHITE = { ink: '#ffffff', muted: '#ffffffd9' };
const CARD = {
	map: { card: '#ffffff', ink: '#1a1d22', muted: '#5e6773', soft: '#edf0f4', casing: '#ffffff', effort: '#bb4311' },
	night: { card: '#1a1d22', ink: '#f3f3f5', muted: '#adb4bd', soft: '#2a3038', casing: '#0c0c0e', effort: '#ff8a55' }
};
const ACCENT = { map: '#ed682f', night: '#ff915c' };
const START = '#12805a';

type Ctx = CanvasRenderingContext2D;
type View = ReturnType<typeof frame> & { cx: number; cy: number };

function font(ctx: Ctx, size: number, weight: number, tight = 0.03) {
	ctx.font = `${weight} ${size}px 'Inter Variable', system-ui, sans-serif`;
	// Older Safari ignores it: the text is only a little wider.
	ctx.letterSpacing = `${(-tight * size).toFixed(1)}px`;
}

function wrap(ctx: Ctx, text: string, width: number, most: number): string[] {
	const lines = [''];
	for (const word of text.trim().split(/\s+/)) {
		const longer = `${lines.at(-1)} ${word}`.trim();
		if (!lines.at(-1) || ctx.measureText(longer).width <= width) lines[lines.length - 1] = longer;
		else lines.push(word);
	}
	const kept = lines.slice(0, most);
	if (lines.length > most) kept[most - 1] += '…';
	return kept.map((line) => {
		while (ctx.measureText(line).width > width && line.length > 2) line = `${line.replace(/…$/, '').slice(0, -1).trimEnd()}…`;
		return line;
	});
}

/** Draws lines from their first baseline, and returns the last one. */
function text(ctx: Ctx, lines: string[], x: number, y: number, leading = 0) {
	lines.forEach((line, i) => ctx.fillText(line, x, y + i * leading));
	return y + (lines.length - 1) * leading;
}

const unitSize = (size: number) => Math.max(30, size * 0.46);
function figureWidth(ctx: Ctx, f: Figure, size: number) {
	font(ctx, size, 680, 0.04);
	const value = ctx.measureText(f.value).width;
	if (!f.unit) return value;
	font(ctx, unitSize(size), 560);
	return value + size * 0.14 + ctx.measureText(f.unit).width;
}

function figure(ctx: Ctx, f: Figure, x: number, y: number, size: number, c: { ink: string; muted: string }) {
	ctx.fillStyle = c.ink;
	font(ctx, size, 680, 0.04);
	ctx.fillText(f.value, x, y);
	const width = ctx.measureText(f.value).width;
	ctx.fillStyle = c.muted;
	font(ctx, unitSize(size), 560);
	ctx.fillText(f.unit, x + width + size * 0.14, y);
}

/** Figures side by side, as large as fits up to `size`. Returns the baseline of the labels. */
function row(ctx: Ctx, figures: Figure[], x: number, y: number, width: number, size: number, c: { ink: string; muted: string }, centred = false) {
	if (!figures.length) return y;
	const gap = 36;
	const room = width - gap * (figures.length - 1);
	const total = (s: number) => figures.reduce((sum, f) => sum + figureWidth(ctx, f, s), 0);
	while (size > 40 && total(size) > room) size -= 2;
	const widths = figures.map((f) => {
		const value = figureWidth(ctx, f, size);
		font(ctx, 32, 520, 0.01);
		return Math.max(value, ctx.measureText(f.label).width);
	});
	const used = widths.reduce((a, b) => a + b, 0);
	// Even columns when they fit, as in the app; otherwise, even gaps.
	const column = (width + gap) / Math.max(figures.length, centred ? 1 : 3);
	const even = !centred && widths.every((w) => w <= column - gap);
	const space = figures.length > 1 ? Math.min(centred || figures.length < 3 ? 90 : Infinity, (width - used) / (figures.length - 1)) : 0;
	let left = centred ? x + (width - used - space * (figures.length - 1)) / 2 : x;
	figures.forEach((f, i) => {
		const inset = centred ? (widths[i] - figureWidth(ctx, f, size)) / 2 : 0;
		figure(ctx, f, left + inset, y, size, c);
		font(ctx, 32, 520, 0.01);
		ctx.fillStyle = c.muted;
		ctx.fillText(f.label, left + (centred ? (widths[i] - ctx.measureText(f.label).width) / 2 : 0), y + 50);
		left += even ? column : widths[i] + space;
	});
	return y + 50;
}

function drawRoute(ctx: Ctx, story: Story, view: View, width: number, colour: string, casing: string | null) {
	const xy = (p: LinePoint): [number, number] => [view.cx + (p[0] - view.x) * view.scale, view.cy - (mercatorY(p[1]) - view.y) * view.scale];
	const path = new Path2D();
	for (const part of story.route) part.forEach((p, i) => (i ? path.lineTo(...xy(p)) : path.moveTo(...xy(p))));
	ctx.lineJoin = ctx.lineCap = 'round';
	const stroke = (style: string, size: number) => { ctx.strokeStyle = style; ctx.lineWidth = size; ctx.stroke(path); };
	if (casing) stroke(casing, width * 1.9);
	stroke(colour, width);
	if (!story.ends) return;
	const dot = ([x, y]: [number, number], fill: string) => {
		ctx.beginPath();
		ctx.arc(x, y, width * 1.25, 0, 7);
		ctx.fillStyle = fill;
		ctx.fill();
		ctx.strokeStyle = '#ffffff';
		ctx.lineWidth = width * 0.5;
		ctx.stroke();
	};
	dot(xy(story.route.at(-1)!.at(-1)!), '#1a1d22');
	dot(xy(story.route[0][0]), START);
}

function drawProfile(ctx: Ctx, { points, climbs }: Track, x: number, y: number, width: number, height: number, c: (typeof CARD)['map']) {
	const end = points.at(-1)![0], heights = points.map((p) => p[1]);
	const low = Math.min(...heights), span = Math.max(40, Math.max(...heights) - low);
	const at = points.map((p) => [x + (p[0] / end) * width, y + height - 14 - ((p[1] - low) / span) * (height - 20)] as const);
	const area = (list: (typeof at)[number][], fill: string) => {
		if (list.length < 2) return;
		ctx.beginPath();
		ctx.moveTo(list[0][0], y + height);
		for (const p of list) ctx.lineTo(...p);
		ctx.lineTo(list.at(-1)![0], y + height);
		ctx.fillStyle = fill;
		ctx.fill();
	};
	area(at, c.soft);
	for (const climb of climbs) area(at.filter((_, i) => points[i][0] >= climb.from_m && points[i][0] <= climb.to_m), c.effort);
	ctx.beginPath();
	for (const p of at) ctx.lineTo(...p);
	ctx.strokeStyle = c.ink;
	ctx.lineWidth = 5;
	ctx.lineJoin = ctx.lineCap = 'round';
	ctx.stroke();
}

function cover(ctx: Ctx, image: ImageBitmap | HTMLCanvasElement, [fx, fy]: [number, number]) {
	const scale = Math.max(WIDTH / image.width, HEIGHT / image.height);
	ctx.drawImage(image, (WIDTH - image.width * scale) * fx, (HEIGHT - image.height * scale) * fy, image.width * scale, image.height * scale);
}

const pictures = new Map<string, Promise<HTMLImageElement>>();
/** A drawing of the app at a given size: without one, some browsers blow up a small picture. */
function picture(url: string, width: number, height: number) {
	const load = async () => {
		const svg = (await (await fetch(url)).text()).replace('<svg ', `<svg width="${width}" height="${height}" `);
		const image = new Image();
		image.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
		await image.decode();
		return image;
	};
	if (!pictures.has(url)) pictures.set(url, load().catch((error) => { pictures.delete(url); throw error; }));
	return pictures.get(url)!;
}
const icon = () => picture('/icon.svg', 128, 128);
const RIDGES = { width: 1920, height: 720 };
const ridges = () => picture('/cretes.svg', RIDGES.width, RIDGES.height);

const BRAND = 52;
function brandWidth(ctx: Ctx) {
	font(ctx, 38, 680, 0.035);
	return BRAND + 14 + ctx.measureText('Sentes').width;
}
function brand(ctx: Ctx, image: HTMLImageElement, x: number, y: number, ink: string) {
	ctx.save();
	ctx.beginPath();
	ctx.roundRect(x, y - BRAND / 2, BRAND, BRAND, 14);
	ctx.clip();
	ctx.drawImage(image, x, y - BRAND / 2, BRAND, BRAND);
	ctx.restore();
	font(ctx, 38, 680, 0.035);
	ctx.fillStyle = ink;
	ctx.fillText('Sentes', x + BRAND + 14, y + 13);
}

let lastMap: { key: string; canvas: Promise<HTMLCanvasElement> } | undefined;
/** The map behind the route, as a picture. */
function mapBehind(view: View, dark: boolean): Promise<HTMLCanvasElement> {
	const key = JSON.stringify([view, dark]);
	if (lastMap?.key === key) return lastMap.canvas;
	const canvas = drawMap(view, dark);
	lastMap = { key, canvas };
	canvas.catch(() => { if (lastMap?.key === key) lastMap = undefined; });
	return canvas;
}
async function drawMap(view: View, dark: boolean): Promise<HTMLCanvasElement> {
	const engine = await loadMapLibre();
	const box = document.createElement('div');
	box.style.cssText = `position:fixed;left:-9999px;top:0;width:${WIDTH / MAP_RATIO}px;height:${HEIGHT / MAP_RATIO}px;`;
	document.body.append(box);
	const north = view.y + (view.cy - HEIGHT / 2) / view.scale;
	const map = new engine.Map({
		container: box, interactive: false, attributionControl: false, fadeDuration: 0, pixelRatio: MAP_RATIO,
		canvasContextAttributes: { preserveDrawingBuffer: true }, style: buildBackdrop(dark),
		center: [view.x + (WIDTH / 2 - view.cx) / view.scale, (360 / Math.PI) * Math.atan(Math.exp((north * Math.PI) / 180)) - 90],
		zoom: Math.log2((view.scale * 360) / (MAP_RATIO * 512))
	});
	try {
		await new Promise<void>((resolve, reject) => {
			let failed = false;
			const timer = setTimeout(() => reject(new Error('The map took too long')), 15_000);
			map.on('error', ({ error }) => { failed = true; console.warn('[map]', error.message); });
			map.once('idle', () => { clearTimeout(timer); if (failed) reject(new Error('The map is incomplete')); else resolve(); });
		});
		const copy = document.createElement('canvas');
		[copy.width, copy.height] = [WIDTH, HEIGHT];
		copy.getContext('2d')!.drawImage(map.getCanvas(), 0, 0, WIDTH, HEIGHT);
		return copy;
	} finally {
		map.remove();
		box.remove();
	}
}

function onMap(ctx: Ctx, story: Story, logo: HTMLImageElement): { view: View; paint: (map: HTMLCanvasElement | null) => void } {
	const dark = story.look === 'night';
	const c = CARD[dark ? 'night' : 'map'];
	const pad = 52, inner = WIDTH - 2 * EDGE - 2 * pad;
	font(ctx, 60, 680, 0.04);
	const title = wrap(ctx, story.title, inner, 2);
	const track = story.hilly ? story.track : null;
	const profile = track ? 210 : 0;
	const foot = 118;
	const height = 80 + (title[0] ? 74 * title.length : 0) + (story.figures.length ? 172 : 0) + profile + 40 + foot;
	const bottom = BOTTOM, top = bottom - height;
	const view = {
		...frame(story.route, WIDTH - 2 * 130, top - TOP - 80, (2 ** DEEPEST_ZOOM * MAP_RATIO * 512) / 360),
		cx: WIDTH / 2, cy: (TOP + top - 80) / 2 + 20
	};
	return { view, paint(map) {
		ctx.fillStyle = groundColour(dark);
		ctx.fillRect(0, 0, WIDTH, HEIGHT);
		if (map) ctx.drawImage(map, 0, 0);
		drawRoute(ctx, story, view, 13, ACCENT[dark ? 'night' : 'map'], c.casing);

		ctx.save();
		ctx.shadowColor = dark ? '#00000080' : '#172f472e';
		ctx.shadowBlur = 60;
		ctx.shadowOffsetY = 16;
		ctx.fillStyle = c.card;
		ctx.beginPath();
		ctx.roundRect(EDGE, top, WIDTH - 2 * EDGE, height, 52);
		ctx.fill();
		ctx.restore();

		const x = EDGE + pad;
		let y = top + 80;
		font(ctx, 34, 500, 0.01);
		ctx.fillStyle = c.muted;
		ctx.fillText(wrap(ctx, story.when, inner, 1)[0], x, y);
		if (title[0]) {
			font(ctx, 60, 680, 0.04);
			ctx.fillStyle = c.ink;
			y = text(ctx, title, x, y + 74, 74);
		}
		if (story.figures.length) y = row(ctx, story.figures, x, y + 122, inner, 82, c);
		if (track) drawProfile(ctx, track, x, y + 40, inner, 170, c);

		ctx.fillStyle = c.soft;
		ctx.fillRect(x, bottom - foot, inner, 3);
		const middle = bottom - foot / 2;
		brand(ctx, logo, x, middle, c.ink);
		if (!map) return;
		font(ctx, 24, 480, 0);
		ctx.fillStyle = c.muted;
		ctx.fillText(CREDIT, x + inner - ctx.measureText(CREDIT).width, middle + 9);
	} };
}

function onLandscape(ctx: Ctx, story: Story, logo: HTMLImageElement, view: HTMLImageElement) {
	const c = { ink: '#172936', muted: '#40596a' };
	// The colour at the very top of the drawing, so that its sky goes on upwards.
	ctx.fillStyle = '#cee4f6';
	ctx.fillRect(0, 0, WIDTH, HEIGHT);
	ctx.drawImage(view, WIDTH - RIDGES.width, HEIGHT - RIDGES.height);

	const width = WIDTH - 2 * 90;
	font(ctx, 36, 520, 0.01);
	ctx.fillStyle = c.muted;
	ctx.fillText(wrap(ctx, story.when, width, 1)[0], 90, TOP + 20);
	font(ctx, 72, 680, 0.04);
	ctx.fillStyle = c.ink;
	const title = wrap(ctx, story.title, width, 2);
	let y = title[0] ? text(ctx, title, 90, TOP + 106, 82) : TOP + 20;
	const cairn = story.look === 'cairn' ? story.cairn : null;
	if (cairn) {
		y = row(ctx, story.figures, 90, y + 140, width, 88, c);
		const size = Math.min(3.7, (1500 - y - 60) / stack(cairn.stones, cairn.target - cairn.stones.length).height);
		drawCairn(ctx, cairn, WIDTH / 2, 1500, size, 'land');
		legend(ctx, cairn, 1580);
		return brand(ctx, logo, 90, BOTTOM + 60, '#ffffff');
	}
	const [first, ...others] = story.figures;
	const routed = story.route.length > 0;
	if (first) {
		let size = routed ? 190 : 250;
		while (figureWidth(ctx, first, size) > width) size -= 4;
		y += size * 0.72 + 80;
		figure(ctx, first, 90 - size * 0.05, y, size, c);
		y = row(ctx, others, 90, y + 140, width, 76, c);
	}
	if (routed) {
		const top = y + 90, bottom = 1310;
		drawRoute(ctx, story, { ...frame(story.route, width - 60, bottom - top), cx: WIDTH / 2, cy: (top + bottom) / 2 }, 13, ACCENT.map, '#ffffff');
	}
	brand(ctx, logo, 90, BOTTOM + 40, '#ffffff');
}

function onPhoto(ctx: Ctx, story: Story, logo: HTMLImageElement) {
	ctx.fillStyle = '#193644';
	ctx.fillRect(0, 0, WIDTH, HEIGHT);
	if (story.photo) cover(ctx, story.photo, story.focus);
	const shade = ctx.createLinearGradient(0, 700, 0, HEIGHT);
	shade.addColorStop(0, '#0a141a00');
	shade.addColorStop(0.55, '#0a141a99');
	shade.addColorStop(1, '#0a141ae0');
	ctx.fillStyle = shade;
	ctx.fillRect(0, 700, WIDTH, HEIGHT - 700);

	const width = WIDTH - 2 * 90;
	const foot = BOTTOM - 30;
	brand(ctx, logo, 90, foot, '#ffffff');
	let y = foot - 90;
	if (story.figures.length) {
		row(ctx, story.figures, 90, y - 50, width, 92, WHITE);
		y -= 180;
	}
	font(ctx, 64, 680, 0.04);
	ctx.fillStyle = WHITE.ink;
	const title = wrap(ctx, story.title, width, 2);
	if (title[0]) {
		y -= 74 * (title.length - 1);
		text(ctx, title, 90, y, 74);
		y -= 78;
	}
	font(ctx, 34, 520, 0.01);
	ctx.fillStyle = WHITE.muted;
	ctx.fillText(wrap(ctx, story.when, width, 1)[0], 90, y);
	if (story.look === 'cairn-photo' && story.cairn) {
		const size = Math.min(2.3, 620 / stack(story.cairn.stones, 0).height);
		return drawCairn(ctx, story.cairn, 90 + 107 * size, y - 90, size, 'photo');
	}
	if (!story.route.length) return;
	const fit = frame(story.route, 460, 340);
	const across = (Math.max(...story.route.flat().map((p) => p[0])) - fit.x) * fit.scale;
	drawRoute(ctx, story, { ...fit, cx: 98 + across, cy: y - 80 - 170 }, 11, ACCENT.night, null);
}

function onPoster(ctx: Ctx, story: Story, logo: HTMLImageElement) {
	// The colour of the stone this session laid on the week's cairn.
	const ground = STONE_COLORS[story.type ?? 'Sortie longue'];
	const c = ground === STONE_COLORS.Escaliers || ground === STONE_COLORS.Récup || ground === STONE_COLORS.Repos
		? { ink: '#16262c', muted: '#16262cd0' } : { ink: '#fff8ea', muted: '#fff8eadc' };
	ctx.fillStyle = ground;
	ctx.fillRect(0, 0, WIDTH, HEIGHT);
	const left = 84, width = WIDTH - 2 * left;
	font(ctx, 36, 520, 0.01);
	ctx.fillStyle = c.muted;
	ctx.fillText(wrap(ctx, story.when, width, 1)[0], left, TOP);
	font(ctx, 64, 680, 0.04);
	ctx.fillStyle = c.ink;
	const title = wrap(ctx, story.title, width, 2);
	const top = title[0] ? text(ctx, title, left, TOP + 80, 74) : TOP;

	const [first, ...others] = story.figures;
	brand(ctx, logo, left, BOTTOM - 20, c.ink);
	let y = BOTTOM - 110;
	if (others.length) {
		row(ctx, others, left, y - 50, width, 84, c);
		y -= 215;
	}
	if (first) {
		let size = 330;
		while (figureWidth(ctx, first, size) > width) size -= 4;
		figure(ctx, first, left - size * 0.05, y, size, c);
		y -= size * 0.73;
	}
	const box = { top: top + 80, bottom: y - 80 };
	if (story.route.length) {
		drawRoute(ctx, story, { ...frame(story.route, width - 30, box.bottom - box.top), cx: WIDTH / 2, cy: (box.top + box.bottom) / 2 }, 20, c.ink, null);
	} else {
		// Nothing to trace indoors: a small cairn instead.
		const pile = stack([0.95, 0.62, 0.36, 0.1].map((size, i) => ({ key: `poster-${i}`, type: 'Repos', size })), 0);
		const size = Math.min(4, (box.bottom - box.top) / pile.height);
		for (const stone of pile.placed) {
			ctx.save();
			ctx.translate(WIDTH / 2 + stone.x * size, (box.top + box.bottom + pile.height * size) / 2 + stone.y * size);
			ctx.rotate((stone.tilt * Math.PI) / 180);
			ctx.scale(size, size);
			ctx.fillStyle = c.ink;
			ctx.fill(new Path2D(stone.path));
			// The ground shows between two stones.
			ctx.strokeStyle = ground;
			ctx.lineWidth = 2.5;
			ctx.stroke(new Path2D(stone.path));
			ctx.restore();
		}
	}
}

/** The heights of the outing between 0 and 1, evenly spaced along it. */
function heights({ points }: Track, count: number): number[] {
	const end = points.at(-1)![0];
	let i = 0;
	const list = Array.from({ length: count }, (_, k) => {
		const at = (k / (count - 1)) * end;
		while (i < points.length - 2 && points[i + 1][0] < at) i++;
		const [a, b] = [points[i], points[i + 1]];
		return a[1] + (b[1] - a[1]) * Math.min(1, Math.max(0, (at - a[0]) / (b[0] - a[0] || 1)));
	});
	const low = Math.min(...list), span = Math.max(...list) - low || 1;
	return list.map((h) => (h - low) / span);
}

/** Rounds off lone spikes: short, steep hills would look like a graph rather than mountains. */
function softened(list: number[]): number[] {
	const soft = list.map((_, i) => {
		let sum = 0, weights = 0;
		for (let by = -2; by <= 2; by++) {
			const h = list[i + by];
			if (h === undefined) continue;
			sum += h * (3 - Math.abs(by));
			weights += 3 - Math.abs(by);
		}
		return sum / weights;
	});
	const low = Math.min(...soft), span = Math.max(...soft) - low || 1;
	return soft.map((h) => (h - low) / span);
}

/** The outing's own profile becomes the mountains. */
function onRelief(ctx: Ctx, story: Story, logo: HTMLImageElement) {
	const sky = ctx.createLinearGradient(0, 0, 0, 1250);
	sky.addColorStop(0, '#cee4f6');
	sky.addColorStop(0.62, '#fff3db');
	sky.addColorStop(1, '#f8d8ae');
	ctx.fillStyle = sky;
	ctx.fillRect(0, 0, WIDTH, HEIGHT);
	const left = 84, width = WIDTH - 2 * left;
	font(ctx, 36, 520, 0.01);
	ctx.fillStyle = '#40596a';
	ctx.fillText(wrap(ctx, story.when, width, 1)[0], left, TOP);
	font(ctx, 72, 680, 0.04);
	ctx.fillStyle = '#172936';
	const title = wrap(ctx, story.title, width, 2);
	if (title[0]) text(ctx, title, left, TOP + 88, 82);

	const COUNT = 121;
	/** The lowest the skyline goes: whatever the outing, the figures keep clear of it. */
	const VALLEY = 1165;
	const near = softened(heights(story.track!, COUNT));
	const peak = near.indexOf(1);
	const summit = { x: (peak / (COUNT - 1)) * WIDTH, y: 740 };
	ctx.fillStyle = '#ff9859';
	ctx.beginPath();
	// Beside the summit, on the side with more room.
	ctx.arc(summit.x < WIDTH / 2 ? 770 : 310, 660, 130, 0, 7);
	ctx.fill();
	const ridge = (list: number[], base: number, tall: number, fill: string | CanvasGradient) => {
		ctx.beginPath();
		list.forEach((h, i) => ctx.lineTo((i / (COUNT - 1)) * WIDTH, base - h * tall));
		const edge = new Path2D();
		list.forEach((h, i) => edge.lineTo((i / (COUNT - 1)) * WIDTH, base - h * tall));
		ctx.lineTo(WIDTH, HEIGHT);
		ctx.lineTo(0, HEIGHT);
		ctx.fillStyle = fill;
		ctx.fill();
		return edge;
	};
	const turned = (by: number, flip: boolean) => near.map((_, i) => { const at = Math.abs(((i + by) % (2 * COUNT - 2)) - (COUNT - 1)); return near[flip ? at : COUNT - 1 - at]; });
	ridge(turned(38, true), VALLEY - 125, 250, '#b9ccd3');
	ridge(turned(83, false), VALLEY - 50, 260, '#7ea4ad');
	const wood = ctx.createLinearGradient(0, summit.y, 0, 1400);
	wood.addColorStop(0, '#34686a');
	wood.addColorStop(1, '#143c49');
	const edge = ridge(near, VALLEY, VALLEY - summit.y, wood);
	ctx.strokeStyle = ACCENT.night;
	ctx.lineWidth = 11;
	ctx.lineJoin = 'round';
	ctx.stroke(edge);

	// Laid out from the bottom up.
	const [first, ...others] = story.figures;
	const foot = BOTTOM + 45;
	let y = foot - 85;
	if (others.length) {
		row(ctx, others, left, y - 50, width, 80, WHITE);
		y -= 185;
	}
	if (first) {
		let size = 190;
		while (figureWidth(ctx, first, size) > width) size -= 4;
		figure(ctx, first, left - size * 0.05, y, size, WHITE);
	}
	brand(ctx, logo, left, foot, '#ffffff');
}

/** The pile, its foot at `y`. Stones still to lay are outlined in a landscape, left out elsewhere. */
function drawCairn(ctx: Ctx, cairn: Cairn, x: number, y: number, size: number, on: 'land' | 'photo' | 'sticker') {
	const { placed } = stack(cairn.stones, on === 'land' ? cairn.target - cairn.stones.length : 0);
	const each = (draw: (stone: (typeof placed)[number], path: Path2D) => void) => {
		for (const stone of placed) {
			ctx.save();
			ctx.translate(x + stone.x * size, y + stone.y * size);
			ctx.rotate((stone.tilt * Math.PI) / 180);
			ctx.scale(size, size);
			draw(stone, new Path2D(stone.path));
			ctx.restore();
		}
	};
	ctx.lineJoin = ctx.lineCap = 'round';
	if (on === 'land') {
		ctx.fillStyle = '#143c4950';
		ctx.beginPath();
		ctx.ellipse(x, y + 2 * size, 100 * size, 8 * size, 0, 0, 7);
		ctx.fill();
	} else {
		// A white edge, like a cut-out sticker: dark stones would vanish on a dark picture.
		each((_, path) => { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 9; ctx.stroke(path); });
		ctx.shadowColor = 'transparent';
	}
	each((stone, path) => {
		if (stone.ghost) {
			ctx.fillStyle = '#ffffff40';
			ctx.fill(path);
			ctx.setLineDash([4, 5]);
			ctx.strokeStyle = '#ffffff';
			ctx.lineWidth = 1.6;
			ctx.stroke(path);
			return;
		}
		ctx.fillStyle = stone.color;
		ctx.fill(path);
		ctx.strokeStyle = '#ffffff52';
		ctx.lineWidth = 3;
		ctx.stroke(new Path2D(stone.shine));
	});
}

/** Which colour is which kind of session, three to a line. */
function legend(ctx: Ctx, cairn: Cairn, y: number) {
	const types = [...new Set(cairn.stones.map((s) => s.type))];
	const dot = 24, gap = 44;
	font(ctx, 31, 600, 0.01);
	const widthOf = (type: SessionType) => dot + 12 + ctx.measureText(typeLabel(type)).width;
	for (let i = 0; i < types.length; i += 3) {
		const line = types.slice(i, i + 3);
		let x = (WIDTH - line.reduce((sum, t) => sum + widthOf(t), gap * (line.length - 1))) / 2;
		for (const type of line) {
			ctx.beginPath();
			ctx.arc(x + dot / 2, y - 11, dot / 2, 0, 7);
			ctx.fillStyle = STONE_COLORS[type];
			ctx.fill();
			ctx.strokeStyle = '#ffffff';
			ctx.lineWidth = 2.5;
			ctx.stroke();
			ctx.fillStyle = '#ffffff';
			ctx.fillText(typeLabel(type), x + dot + 12, y);
			x += widthOf(type) + gap;
		}
		y += 48;
	}
}

/** Stickers: see-through, and cropped to what they hold, so that they are easy to place. */
function onNothing(ctx: Ctx, story: Story, logo: HTMLImageElement) {
	const c = story.dark ? { ink: '#14181c', muted: '#14181cdd' } : WHITE;
	const { figures } = story;
	const start = (width: number, height: number) => {
		[ctx.canvas.width, ctx.canvas.height] = [Math.ceil(width), Math.ceil(height)];
		// Readable on a busy picture too.
		ctx.shadowColor = story.dark ? '#ffffff80' : '#00000059';
		ctx.shadowBlur = 18;
		ctx.shadowOffsetY = story.dark ? 0 : 3;
	};
	const signature = (y: number) => brand(ctx, logo, (ctx.canvas.width - brandWidth(ctx)) / 2, y, c.ink);
	const fit = story.route.length ? frame(story.route, 860, 640) : null;
	const tall = fit ? (Math.max(...story.route.flat().map((p) => mercatorY(p[1]))) - fit.y) * fit.scale * 2 : 0;
	const route = () => { if (fit) drawRoute(ctx, story, { ...fit, cx: WIDTH / 2, cy: 40 + tall / 2 }, 16, ACCENT.night, null); };

	if (story.look === 'cairn-sticker' && story.cairn) {
		const size = 3.4, height = stack(story.cairn.stones, 0).height * size;
		start(WIDTH, height + 60 + (figures.length ? 220 : 40) + 90);
		drawCairn(ctx, story.cairn, WIDTH / 2, height + 40, size, 'sticker');
		ctx.shadowColor = story.dark ? '#ffffff80' : '#00000059';
		row(ctx, figures, 40, height + 180, WIDTH - 80, 92, c, true);
		signature(ctx.canvas.height - 50);
	} else if (story.look === 'sticker-route') {
		start(WIDTH, 40 + tall + 140);
		route();
		signature(ctx.canvas.height - 45);
	} else if (story.look === 'sticker-figures') {
		const [first, ...others] = figures;
		const size = 230;
		const second = others.reduce((sum, f) => sum + Math.max(figureWidth(ctx, f, 92), 170), 0) + 70 * (others.length - 1);
		const width = Math.max(first ? figureWidth(ctx, first, size) : 0, others.length ? second : 0, 400) + 80;
		start(width, 60 + (first ? 190 : 0) + (others.length ? 230 : 0) + 110);
		if (first) figure(ctx, first, 40 - size * 0.05, 215, size, c);
		let left = 40;
		for (const f of others) {
			row(ctx, [f], left, first ? 375 : 145, 600, 92, c);
			left += Math.max(figureWidth(ctx, f, 92), 170) + 70;
		}
		brand(ctx, logo, 40, ctx.canvas.height - 50, c.ink);
	} else if (story.look === 'sticker-card') {
		const card = CARD[story.dark ? 'night' : 'map'];
		start(WIDTH, 420);
		ctx.shadowColor = '#00000040';
		ctx.shadowBlur = 36;
		ctx.fillStyle = card.card;
		ctx.beginPath();
		ctx.roundRect(40, 30, WIDTH - 80, 340, 60);
		ctx.fill();
		ctx.shadowColor = 'transparent';
		let x = 90;
		if (story.route.length) {
			ctx.fillStyle = card.soft;
			ctx.beginPath();
			ctx.roundRect(66, 56, 288, 288, 40);
			ctx.fill();
			drawRoute(ctx, { ...story, ends: false }, { ...frame(story.route, 216, 216), cx: 210, cy: 200 }, 9, ACCENT[story.dark ? 'night' : 'map'], null);
			x = 394;
		}
		const room = WIDTH - 86 - x;
		brand(ctx, logo, x, 96, card.ink);
		font(ctx, 32, 520, 0.01);
		ctx.fillStyle = card.muted;
		ctx.fillText(wrap(ctx, story.title, room, 1)[0], x, 182);
		row(ctx, figures, x, 275, room, 76, card);
	} else if (story.look === 'sticker-relief' && story.track) {
		start(WIDTH, 330 + (figures.length ? 235 : 20) + 90);
		const shape = softened(heights(story.track, 121));
		const edge = new Path2D();
		shape.forEach((h, i) => edge.lineTo(50 + (i / 120) * (WIDTH - 100), 300 - h * 230));
		const area = new Path2D(edge);
		area.lineTo(WIDTH - 50, 320);
		area.lineTo(50, 320);
		ctx.shadowColor = 'transparent';
		const fill = ctx.createLinearGradient(0, 70, 0, 320);
		fill.addColorStop(0, `${ACCENT.night}b0`);
		fill.addColorStop(1, `${ACCENT.night}10`);
		ctx.fillStyle = fill;
		ctx.fill(area);
		ctx.shadowColor = '#00000059';
		ctx.strokeStyle = ACCENT.night;
		ctx.lineWidth = 13;
		ctx.lineJoin = ctx.lineCap = 'round';
		ctx.stroke(edge);
		ctx.shadowColor = story.dark ? '#ffffff80' : '#00000059';
		row(ctx, figures, 40, 460, WIDTH - 80, 100, c, true);
		signature(ctx.canvas.height - 50);
	} else {
		const above = fit ? 40 + tall + 70 : 20;
		start(WIDTH, above + (figures.length ? 200 : 0) + 100);
		route();
		row(ctx, figures, 40, above + 90, WIDTH - 80, 100, c, true);
		signature(ctx.canvas.height - 50);
	}
	ctx.shadowColor = 'transparent';
}

export interface Drawing { type: 'image/png' | 'image/jpeg'; missingMap: boolean }

/**
 * Draws the story on `canvas`. Resolves to null when `current` says that a newer one replaced it.
 * The map comes last: the rest shows while it loads. A `sketch` does without.
 */
export async function drawStory(canvas: HTMLCanvasElement, story: Story, current: () => boolean, { sketch = false } = {}): Promise<Drawing | null> {
	const [logo, view] = await Promise.all([
		icon(), story.look === 'landscape' || story.look === 'cairn' ? ridges() : null,
		...[520, 680].map((weight) => document.fonts.load(`${weight} 60px 'Inter Variable'`, 'Aé0'))
	] as [Promise<HTMLImageElement>, Promise<HTMLImageElement> | null]);
	if (!current()) return null;
	const ctx = canvas.getContext('2d')!;
	// Also clears the canvas and its settings.
	[canvas.width, canvas.height] = [WIDTH, HEIGHT];
	if (story.look === 'map' || story.look === 'night') {
		const scene = onMap(ctx, story, logo);
		scene.paint(null);
		if (sketch) return { type: 'image/png', missingMap: true };
		const map = await mapBehind(scene.view, story.look === 'night').catch((error) => { console.warn('[map]', error); return null; });
		if (!current()) return null;
		if (map) scene.paint(map);
		return { type: 'image/png', missingMap: !map };
	}
	if (view) onLandscape(ctx, story, logo, view);
	else if (story.look === 'poster') onPoster(ctx, story, logo);
	else if (story.look === 'relief') onRelief(ctx, story, logo);
	else if (usesPhoto(story.look)) onPhoto(ctx, story, logo);
	else onNothing(ctx, story, logo);
	return { type: usesPhoto(story.look) ? 'image/jpeg' : 'image/png', missingMap: false };
}
