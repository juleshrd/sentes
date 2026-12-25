import type { Stone } from '#lib/rewards.js';
import type { SessionType } from '#lib/types.js';

export const STONE_COLORS: Record<SessionType, string> = {
	Repos: '#c9c7c1',
	Récup: '#8fc4ae',
	Renfo: '#4a4a55',
	EF: '#12805a',
	Qualité: '#5656d0',
	Escaliers: '#d9a21b',
	'Sortie longue': '#c94a12',
	Course: '#b3203b'
};

export interface PlacedStone {
	key: string;
	path: string;
	shine: string;
	color: string;
	x: number;
	y: number;
	width: number;
	tilt: number;
	ghost: boolean;
}

function hash(text: string): number {
	let h = 2166136261;
	for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
	h ^= h >>> 15;
	h = Math.imul(h, 2246822507);
	return (h ^ (h >>> 13)) >>> 0;
}

/** Stable pseudo-random numbers in [0, 1): a given session always gives the same stone. */
function randoms(seed: string) {
	let i = 0;
	return () => hash(`${seed}:${i++}`) / 2 ** 32;
}

/** A pebble: flat underneath, irregular on top. Centred on x = 0, resting on y = 0. */
function pebble(w: number, h: number, rnd: () => number): string {
	const a = w / 2;
	const peak = (rnd() - 0.5) * a * 0.5;
	const left = h * (0.42 + rnd() * 0.16);
	const right = h * (0.42 + rnd() * 0.16);
	const p = (n: number) => n.toFixed(1);
	return (
		`M${p(-a)} ${p(-left)}` +
		`C${p(-a)} ${p(-h * 0.86)} ${p(peak - a * 0.55)} ${p(-h)} ${p(peak)} ${p(-h)}` +
		`C${p(peak + a * 0.5)} ${p(-h)} ${p(a)} ${p(-h * 0.88)} ${p(a)} ${p(-right)}` +
		`C${p(a)} ${p(-h * 0.1)} ${p(a * 0.72)} 0 ${p(a * 0.4)} 0` +
		`L${p(-a * 0.42)} 0` +
		`C${p(-a * 0.74)} 0 ${p(-a)} ${p(-h * 0.1)} ${p(-a)} ${p(-left)}Z`
	);
}

/** Stacks the stones from the ground up, then outlines the ones still to come. */
export function stack(stones: readonly Stone[], missing: number): { placed: PlacedStone[]; height: number } {
	const placed: PlacedStone[] = [];
	let y = 0;
	for (let i = 0; i < stones.length + missing; i++) {
		const stone = stones[i];
		const rnd = randoms(stone?.key ?? `ghost-${i}`);
		const size = stone?.size ?? 0.36;
		const width = 58 + size * 156;
		const h = 24 + size * 22;
		placed.push({
			key: stone?.key ?? `ghost-${i}`,
			path: pebble(width, h, rnd),
			shine: `M${(-width * 0.3).toFixed(1)} ${(-h * 0.76).toFixed(1)}Q${(-width * 0.12).toFixed(1)} ${(-h * 0.9).toFixed(1)} ${(width * 0.08).toFixed(1)} ${(-h * 0.86).toFixed(1)}`,
			color: stone ? STONE_COLORS[stone.type] : 'none',
			x: (rnd() - 0.5) * 16,
			y,
			width,
			tilt: (rnd() - 0.5) * 5,
			ghost: !stone
		});
		y -= h - 1;
	}
	return { placed, height: -y };
}
