/** The year as a picture to post, 1080 × 1920. */
import { monthLetter } from '../dates.js';
import { num } from '../format.js';
import { t } from '../i18n/index.js';
import { grown, TREAD } from '../map/habits.js';
import { pathOf } from '../map/fog.js';
import { mercatorY } from '../route.js';
import type { Wrapped, WrappedMap } from '../types.js';
import { calendarOf } from '../wrapped.js';
import { frame, withoutPlaces } from './privacy.js';
import { brand, font, HEIGHT, icon, WIDTH, wrap } from './story.js';

export type Poster = 'year' | 'days' | 'paths';

const INK = '#fff6ec', MUTED = '#fff6ecb0', ACCENT = '#ff915c';
const GROUND: Record<Poster, [string, string]> = { year: ['#2a1409', '#0f0c0b'], days: ['#0c2a20', '#0b100e'], paths: ['#161a2b', '#0b0c11'] };
export const SHADES = ['#ffffff17', '#8a4a2c', '#d96c38', '#ffb183'];
const LEFT = 84, WIDE = WIDTH - 2 * LEFT;

type Ctx = CanvasRenderingContext2D;

function write(ctx: Ctx, text: string, x: number, y: number, size: number, weight: number, colour: string, width = WIDE) {
	while (font(ctx, size, weight), ctx.measureText(text).width > width && size > 20) size -= 2;
	ctx.fillStyle = colour;
	ctx.fillText(text, x, y);
}

/** Figures in two columns, label under each. */
function grid(ctx: Ctx, list: [string, string][], y: number) {
	list.forEach(([value, label], i) => {
		const x = LEFT + (i % 2) * (WIDE / 2), top = y + Math.floor(i / 2) * 150;
		write(ctx, value, x, top, 76, 680, INK, WIDE / 2 - 30);
		write(ctx, label, x, top + 48, 32, 520, MUTED, WIDE / 2 - 30);
	});
}

function months(ctx: Ctx, data: Wrapped, x: number, y: number, width: number, columns: number) {
	const gap = columns > 3 ? 22 : 34, side = (width - gap * (columns - 1)) / columns, cell = side / 7;
	const rows = 12 / columns, tall = 40 + 6 * cell + 24;
	for (const { month, lead, days } of calendarOf(data.year, data.days)) {
		const left = x + (month % columns) * (side + gap), top = y + Math.floor(month / columns) * tall;
		write(ctx, monthLetter(`${data.year}-${String(month + 1).padStart(2, '0')}-01`), left, top + 20, 26, 650, MUTED);
		days.forEach((level, i) => {
			const at = lead + i;
			ctx.fillStyle = SHADES[level];
			ctx.beginPath();
			ctx.roundRect(left + (at % 7) * cell, top + 36 + Math.floor(at / 7) * cell, cell - 4, cell - 4, cell / 8);
			ctx.fill();
		});
	}
	return y + rows * tall;
}

/** The paths on their own, ends hidden: no map behind, no name, nothing that says where. */
function paths(ctx: Ctx, map: WrappedMap, top: number, bottom: number) {
	const hidden = map.habits.paths.flatMap((p) => withoutPlaces(p.line, map.ends).map((line) => ({ ...p, line })));
	// The usual ground if anything is left of it, else all of it.
	const near = new Set(map.view.map(([lon, lat]) => `${lon.toFixed(1)},${lat.toFixed(1)}`));
	const close = hidden.filter((p) => near.has(`${p.line[0][0].toFixed(1)},${p.line[0][1].toFixed(1)}`));
	const shown = close.length ? close : hidden;
	if (!shown.length) return;
	const view = frame(shown.map((p) => p.line), WIDE, bottom - top);
	const place = ([lon, lat]: readonly [number, number, ...unknown[]]): [number, number] =>
		[WIDTH / 2 + (lon - view.x) * view.scale, (top + bottom) / 2 - (mercatorY(lat) - view.y) * view.scale];
	ctx.lineJoin = ctx.lineCap = 'round';
	grown({ paths: shown, steps: map.habits.steps }, 1).forEach((lines, i) => {
		ctx.strokeStyle = TREAD.dark[i];
		ctx.lineWidth = TREAD.width[i] * 1.7;
		ctx.stroke(pathOf(lines.map((line) => line.map(place))));
	});
}

export async function drawPoster(canvas: HTMLCanvasElement, kind: Poster, data: Wrapped, map: WrappedMap | null, current: () => boolean) {
	await document.fonts.load("700 40px 'Inter Variable'");
	const logo = await icon();
	if (!current()) return false;
	[canvas.width, canvas.height] = [WIDTH, HEIGHT];
	const ctx = canvas.getContext('2d')!;
	const ground = ctx.createLinearGradient(0, 0, 0, HEIGHT);
	ground.addColorStop(0, GROUND[kind][0]);
	ground.addColorStop(1, GROUND[kind][1]);
	ctx.fillStyle = ground;
	ctx.fillRect(0, 0, WIDTH, HEIGHT);
	brand(ctx, logo, LEFT, 210, INK);
	write(ctx, t('Mon année {year}', { year: data.year }), LEFT, 330, 76, 680, INK);

	const km = num(data.run_m / 1000);
	const hours = num(data.seconds / 3600);
	if (kind === 'year') {
		font(ctx, 300, 700, 0.05);
		write(ctx, km, LEFT - 12, 640, 300, 700, ACCENT);
		write(ctx, t('kilomètres courus'), LEFT, 720, 48, 560, INK);
		grid(ctx, [
			[`${hours} h`, t('en mouvement')], [`${num(data.gain_m)} m`, t('de dénivelé positif')],
			[num(data.sessions), t('séances')], [num(data.days.length), t('jours actifs')]
		], 860);
		months(ctx, data, LEFT, 1170, WIDE, 6);
	} else if (kind === 'days') {
		write(ctx, t('{n} jours actifs', { n: num(data.days.length) }), LEFT, 410, 44, 560, ACCENT);
		months(ctx, data, (WIDTH - 780) / 2, 470, 780, 3);
		grid(ctx, [[num(data.streak.length), t('jours de suite au mieux')], [`${km} km`, t('courus')]], 1610);
	} else if (map) {
		write(ctx, t('Mes chemins les plus empruntés'), LEFT, 410, 44, 560, ACCENT);
		paths(ctx, map, 500, 1370);
		grid(ctx, [
			[`${num(map.distinct_m / 1000)} km`, t('de chemins différents')], [`${km} km`, t('courus')],
			...(map.fresh_m === null ? [] : [[`${num(map.fresh_m / 1000)} km`, t('jamais faits avant')] as [string, string]]),
			[num(data.town_count), t('communes au départ')]
		], 1470);
	}
	return true;
}
