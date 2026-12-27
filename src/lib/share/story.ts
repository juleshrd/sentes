/** Draws an outing as a picture to post: 1080 × 1920 for a story, or a see-through sticker. */
import { loadMapLibre } from '../map/engine.js';
import { t } from '../i18n/index.js';
import { buildBackdrop, groundColour } from '../map/style.js';
import { levelsInView, SKILL_LABELS, type Skill } from '../rewards.js';
import { mercatorY } from '../route.js';
import { clearing, createMist, INK, pathOf } from '../map/fog.js';
import { grown, treadWidth, TREAD } from '../map/habits.js';
import type { Habits, SessionType, Track } from '../types.js';
import type { Figure } from './figures.js';
import { frame } from './privacy.js';

export type Look =
	| 'map' | 'night' | 'fog' | 'fog-night' | 'poster' | 'relief' | 'landscape' | 'photo'
	| 'sticker' | 'sticker-route' | 'sticker-figures' | 'sticker-card' | 'sticker-relief'
	| 'levels' | 'levels-photo' | 'levels-sticker';
export const isSticker = (look: Look) => look.includes('sticker');
export const isMap = (look: Look) => ['map', 'night', 'fog', 'fog-night'].includes(look);
export const usesPhoto = (look: Look) => look.includes('photo');
type Line = (readonly [number, number, ...unknown[]])[];
export interface Story {
	look: Look;
	title: string;
	/** Date and place. */
	when: string;
	figures: Figure[];
	/** The parts of the route to show. */
	route: Line[];
	/** The map that uncovers itself: paths known before, and those this outing was the first to follow. */
	explored: { known: Line[]; fresh: Line[]; /** Drawn by how often they are taken, instead. */ trodden: Pick<Habits, 'paths' | 'steps'> | null; places: { name: string; lon: number; lat: number }[] } | null;
	/** Mark the start and the finish. */
	ends: boolean;
	/** The recorded elevations, when there are some. */
	track: Track | null;
	/** Show them on the map's card: worth it on hills only. */
	hilly: boolean;
	type: SessionType | null;
	/** The levels of the week shown, those it passed marked `fresh`. */
	skills: Skill[];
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
/** The ground of a poster, by kind of session. */
const TYPE_COLORS: Record<SessionType, string> = {
	Repos: '#c9c7c1', Récup: '#8fc4ae', Renfo: '#4a4a55', EF: '#12805a',
	Qualité: '#5656d0', Escaliers: '#d9a21b', 'Sortie longue': '#c94a12', Course: '#b3203b'
};

type Ctx = CanvasRenderingContext2D;
type View = ReturnType<typeof frame> & { cx: number; cy: number };

export function font(ctx: Ctx, size: number, weight: number, tight = 0.03) {
	ctx.font = `${weight} ${size}px 'Inter Variable', system-ui, sans-serif`;
	// Older Safari ignores it: the text is only a little wider.
	ctx.letterSpacing = `${(-tight * size).toFixed(1)}px`;
}

export function wrap(ctx: Ctx, text: string, width: number, most: number): string[] {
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

const placed = (view: View) => (p: Line[number]): [number, number] => [view.cx + (p[0] - view.x) * view.scale, view.cy - (mercatorY(p[1]) - view.y) * view.scale];

/** Mist over the map, open along the paths, with the new ones and the places found. Habits are drawn on a clear map. */
function drawExplored(ctx: Ctx, story: Story, view: View, bottom: number, dark: boolean) {
	const { known, fresh, places, trodden } = story.explored!;
	const c = INK[dark ? 'dark' : 'light'], xy = placed(view);
	const lines = (list: Line[]) => pathOf(list.map((line) => line.map(xy)));
	const old = lines([...known, ...story.route]), added = lines(fresh);
	const latitude = 2 * Math.atan(Math.exp((view.y * Math.PI) / 180)) - Math.PI / 2;
	const metres = (111_195 * Math.cos(latitude)) / view.scale;
	if (!trodden) {
		const mist = document.createElement('canvas');
		[mist.width, mist.height] = [WIDTH, HEIGHT];
		createMist()(mist.getContext('2d')!, WIDTH, HEIGHT, dark, [old], clearing(metres * MAP_RATIO) * MAP_RATIO);
		ctx.drawImage(mist, 0, 0);
	}
	ctx.lineJoin = ctx.lineCap = 'round';
	const stroke = (path: Path2D, colour: string, size: number) => { ctx.strokeStyle = colour; ctx.lineWidth = size; ctx.stroke(path); };
	if (trodden) {
		grown(trodden, 1).forEach((list, i) => {
			const wide = treadWidth(i, metres * MAP_RATIO) * 3;
			if (i > 1) stroke(lines(list), c.casing, wide * 1.4);
			stroke(lines(list), TREAD[dark ? 'dark' : 'light'][i], wide);
		});
		return;
	}
	ctx.globalAlpha = fresh.length ? 0.45 : 0.75;
	stroke(old, c.path, 5);
	ctx.globalAlpha = 1;
	stroke(added, c.casing, 23);
	stroke(added, c.fresh, 12);
	// A name keeps clear of the others, and of what Instagram and the card cover.
	const taken: { name: string; x: number; y: number }[] = [];
	font(ctx, 34, 620, 0.02);
	for (const place of places) {
		const [x, y] = xy([place.lon, place.lat]);
		if (x < 40 || x > WIDTH - 40 || y < TOP - 60 || y > bottom - 40) continue;
		const named = taken.length < 5 && !taken.some((n) => Math.abs(n.x - x) < 380 && Math.abs(n.y - y) < 70);
		ctx.beginPath();
		ctx.arc(x, y, named ? 15 : 10, 0, 7);
		ctx.fillStyle = dark ? CARD.night.card : '#ffffff';
		ctx.fill();
		ctx.strokeStyle = fresh.length ? c.fresh : c.path;
		ctx.lineWidth = named ? 10 : 7;
		ctx.stroke();
		if (named) taken.push({ name: place.name, x, y });
	}
	for (const { name: full, x, y } of taken) {
		const [name] = wrap(ctx, full, 400, 1), width = ctx.measureText(name).width + 36;
		const left = x + 34 + width > WIDTH - 30 ? x - 34 - width : x + 34;
		ctx.fillStyle = dark ? CARD.night.card : '#ffffff';
		ctx.beginPath();
		ctx.roundRect(left, y - 30, width, 60, 18);
		ctx.fill();
		ctx.fillStyle = c.path;
		ctx.fillText(name, left + 18, y + 12);
	}
}

function drawRoute(ctx: Ctx, story: Story, view: View, width: number, colour: string, casing: string | null) {
	const xy = placed(view);
	const path = pathOf(story.route.map((part) => part.map(xy)));
	ctx.lineJoin = ctx.lineCap = 'round';
	const stroke = (style: string, size: number) => { ctx.strokeStyle = style; ctx.lineWidth = size; ctx.stroke(path); };
	if (story.explored) {
		// Known paths stay thin, for the new ones to stand out.
		const { fresh, trodden } = story.explored;
		if (trodden) {
			// No map behind, so nothing from beyond the frame either: it would run over the text.
			const all = story.route.flat(), [xs, ys] = [all.map((p) => p[0]), all.map((p) => p[1])];
			const [west, east] = [xs.reduce((a, b) => Math.min(a, b)), xs.reduce((a, b) => Math.max(a, b))];
			const [south, north] = [ys.reduce((a, b) => Math.min(a, b)), ys.reduce((a, b) => Math.max(a, b))];
			const paths = trodden.paths.filter((p) => p.line.every(([lon, lat]) => lon >= west && lon <= east && lat >= south && lat <= north));
			return grown({ ...trodden, paths }, 1).forEach((lines, i) => {
				ctx.globalAlpha = [0.45, 0.65, 0.85, 1][i];
				ctx.strokeStyle = colour;
				ctx.lineWidth = width * [0.25, 0.42, 0.7, 1.15][i];
				ctx.stroke(pathOf(lines.map((line) => line.map(xy))));
				ctx.globalAlpha = 1;
			});
		}
		ctx.globalAlpha = fresh.length ? 0.6 : 1;
		stroke(colour, width * 0.42);
		ctx.globalAlpha = 1;
		const added = pathOf(fresh.map((part) => part.map(xy)));
		ctx.strokeStyle = colour;
		ctx.lineWidth = width;
		ctx.stroke(added);
	} else {
		if (casing) stroke(casing, width * 1.9);
		stroke(colour, width);
	}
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

/**
 * The size to decode a photo at: small enough to spare memory, large enough
 * to cover the canvas without upscaling. The aspect ratio is preserved, so
 * the room to pan comes from the shape, as with the full-size picture.
 */
export function photoDecodeSize(width: number, height: number): { width: number; height: number } {
	const scale = Math.min(1, Math.max(WIDTH / width, HEIGHT / height));
	return { width: Math.round(width * scale), height: Math.round(height * scale) };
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
export const icon = () => picture('/icon.svg', 128, 128);
const RIDGES = { width: 1920, height: 720 };
const ridges = () => picture('/cretes.svg', RIDGES.width, RIDGES.height);

const BRAND = 52;
function brandWidth(ctx: Ctx) {
	font(ctx, 38, 680, 0.035);
	return BRAND + 14 + ctx.measureText('Sentes').width;
}
export function brand(ctx: Ctx, image: HTMLImageElement, x: number, y: number, ink: string) {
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
function mapBehind(view: View, dark: boolean, names: boolean): Promise<HTMLCanvasElement> {
	const key = JSON.stringify([view, dark, names]);
	if (lastMap?.key === key) return lastMap.canvas;
	const canvas = drawMap(view, dark, names);
	lastMap = { key, canvas };
	canvas.catch(() => { if (lastMap?.key === key) lastMap = undefined; });
	return canvas;
}
async function drawMap(view: View, dark: boolean, names: boolean): Promise<HTMLCanvasElement> {
	const engine = await loadMapLibre();
	const box = document.createElement('div');
	box.style.cssText = `position:fixed;left:-9999px;top:0;width:${WIDTH / MAP_RATIO}px;height:${HEIGHT / MAP_RATIO}px;`;
	document.body.append(box);
	const north = view.y + (view.cy - HEIGHT / 2) / view.scale;
	const style = buildBackdrop(dark);
	const map = new engine.Map({
		container: box, interactive: false, attributionControl: false, fadeDuration: 0, pixelRatio: MAP_RATIO,
		canvasContextAttributes: { preserveDrawingBuffer: true }, style: names ? style : { ...style, layers: style.layers.filter((l) => l.type !== 'symbol') },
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
	const dark = story.look.includes('night');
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
		if (story.explored) drawExplored(ctx, story, view, top, dark);
		else drawRoute(ctx, story, view, 13, ACCENT[dark ? 'night' : 'map'], c.casing);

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
	if (story.look === 'levels') {
		y = row(ctx, story.figures, 90, y + 140, width, 88, c);
		drawLevels(ctx, story.skills, 60, y + 70, WIDTH - 120, 1560 - y - 70, CARD.map);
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
	if (story.look === 'levels-photo') return drawLevels(ctx, story.skills, 90, y - 70 - 620, width, 620, CARD.map);
	if (!story.route.length) return;
	const fit = frame(story.route, 460, 340);
	const across = (Math.max(...story.route.flat().map((p) => p[0])) - fit.x) * fit.scale;
	drawRoute(ctx, story, { ...fit, cx: 98 + across, cy: y - 80 - 170 }, 11, ACCENT.night, null);
}

function onPoster(ctx: Ctx, story: Story, logo: HTMLImageElement) {
	const ground = TYPE_COLORS[story.type ?? 'Sortie longue'];
	const c = ground === TYPE_COLORS.Escaliers || ground === TYPE_COLORS.Récup || ground === TYPE_COLORS.Repos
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
		// Nothing to trace indoors: steps to climb instead.
		const tall = Math.min(560, box.bottom - box.top), wide = 150, gap = 18, count = 5;
		const x = (WIDTH - count * wide - (count - 1) * gap) / 2, foot = (box.top + box.bottom + tall) / 2;
		ctx.fillStyle = c.ink;
		for (let i = 0; i < count; i++) {
			const h = (tall * (i + 1)) / count;
			ctx.beginPath();
			ctx.roundRect(x + i * (wide + gap), foot - h, wide, h, 26);
			ctx.fill();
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

/** The levels on a card, as in the app: passed in green, passed this week in orange, the next one outlined. */
function drawLevels(ctx: Ctx, skills: Skill[], x: number, y: number, width: number, height: number, c: (typeof CARD)['map']) {
	const pad = 34, gap = 14, names = 84;
	const dark = c === CARD.night;
	ctx.fillStyle = c.card;
	ctx.beginPath();
	ctx.roundRect(x, y, width, height, 52);
	ctx.fill();
	ctx.shadowColor = 'transparent';
	const column = (width - 2 * pad - gap * (skills.length - 1)) / skills.length;
	const centred = (lines: string[], middle: number, first: number, leading: number) =>
		lines.forEach((line, i) => ctx.fillText(line, middle - ctx.measureText(line).width / 2, first + i * leading));
	skills.forEach((skill, k) => {
		const left = x + pad + k * (column + gap), middle = left + column / 2;
		const { levels } = levelsInView(skill);
		const next = skill.levels.find((l) => !l.passed);
		const room = height - 2 * pad - names + 10;
		const tall = (room - gap * (levels.length - 1)) / levels.length;
		levels.forEach((level, i) => {
			const top = y + pad + room - (i + 1) * tall - i * gap;
			ctx.beginPath();
			ctx.roundRect(left, top, column, tall, 24);
			ctx.fillStyle = level.fresh ? ACCENT.map : level.passed ? (dark ? '#4cc596' : '#0b755b') : level === next ? c.card : c.soft;
			ctx.fill();
			if (level === next) {
				ctx.strokeStyle = ACCENT[dark ? 'night' : 'map'];
				ctx.lineWidth = 5;
				ctx.stroke();
			}
			ctx.fillStyle = level.fresh || (level.passed && dark) ? '#1d0b03' : level.passed ? '#ffffff' : level === next ? c.effort : c.muted;
			font(ctx, 31, 640, 0.02);
			const lines = wrap(ctx, level.label, column - 14, tall > 120 ? 2 : 1);
			const block = (lines.length - 1) * 34 + (level.unit ? 32 : 0);
			const first = top + tall / 2 - block / 2 + 11;
			centred(lines, middle, first, 34);
			font(ctx, 26, 520, 0.01);
			if (level.unit) centred(wrap(ctx, level.unit, column - 10, 1), middle, first + (lines.length - 1) * 34 + 32, 0);
		});
		ctx.fillStyle = c.ink;
		font(ctx, 28, 620, 0.015);
		centred(wrap(ctx, t(SKILL_LABELS[skill.key]), column, 2), middle, y + height - pad - names + 50, 32);
	});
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

	if (story.look === 'levels-sticker') {
		start(WIDTH, 40 + 640 + (figures.length ? 220 : 40) + 90);
		drawLevels(ctx, story.skills, 40, 30, WIDTH - 80, 640, CARD[story.dark ? 'night' : 'map']);
		ctx.shadowColor = story.dark ? '#ffffff80' : '#00000059';
		row(ctx, figures, 40, 815, WIDTH - 80, 92, c, true);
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
		icon(), story.look === 'landscape' || story.look === 'levels' ? ridges() : null,
		...[520, 680].map((weight) => document.fonts.load(`${weight} 60px 'Inter Variable'`, 'Aé0'))
	] as [Promise<HTMLImageElement>, Promise<HTMLImageElement> | null]);
	if (!current()) return null;
	const ctx = canvas.getContext('2d')!;
	// Also clears the canvas and its settings.
	[canvas.width, canvas.height] = [WIDTH, HEIGHT];
	if (isMap(story.look)) {
		const scene = onMap(ctx, story, logo);
		scene.paint(null);
		if (sketch) return { type: 'image/png', missingMap: true };
		const map = await mapBehind(scene.view, story.look.includes('night'), !story.explored || Boolean(story.explored.trodden)).catch((error) => { console.warn('[map]', error); return null; });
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
