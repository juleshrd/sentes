<script lang="ts">
	import { t, tn } from '#lib/i18n/index.js';
	import { clock, num, pace, percent } from '#lib/format.js';
	import { isIndoor, isRun } from '#lib/sports.js';
	import { isHilly } from '#lib/terrain.js';
	import type { Activity, LinePoint, Track } from '#lib/types.js';
	import Icon from './Icon.svelte';
	import LinkRow from './LinkRow.svelte';
	import Profile from './Profile.svelte';
	import RouteMap from './RouteMap.svelte';
	import Splits from './Splits.svelte';
	import Stats from './Stats.svelte';

	/** `part` splits it in two, for a screen where something else comes between the figures and the rest. */
	let { activity: a, track, line, part }: { activity: Activity; track: Track | null; line: LinePoint[] | null; part?: 'figures' | 'rest' } = $props();
	let at = $state<number | null>(null);
	const running = $derived(isRun(a.sport));
	const indoor = $derived(isIndoor(a.sport));
	/** On the flat, the pace tells the run. In the hills, the climbs do. */
	const flat = $derived(running && !isHilly(a));
	const splits = $derived(flat && track !== null);
	let relief = $state(false);
	const distance = $derived(a.distance_m ? [{ value: num(a.distance_m / 1000, 2), unit: 'km', label: t('distance') }] : []);
	const items = $derived(flat && a.speed ? [
		...distance,
		{ value: pace(a.speed), unit: '/km', label: t('allure') },
		...(a.hr ? [{ value: num(a.hr), unit: 'bpm', label: t('FC moyenne') }] : []),
		{ value: clock(a.duration_s), label: t('durée') },
		...(indoor ? [{ value: num(a.speed * 3.6, 1), unit: 'km/h', label: t('vitesse') }] : []),
		...(a.gain_m && !splits ? [{ value: num(a.gain_m), unit: 'm', label: t('D+') }] : []),
	] : [
		...distance,
		{ value: clock(a.duration_s), label: t('durée') },
		...(a.gain_m ? [{ value: num(a.gain_m), unit: 'm', label: t('D+') }] : []),
		...(running && a.speed ? [{ value: pace(a.speed), unit: '/km', label: t('allure') }] : []),
		...(running && a.gap_speed && a.gain_m ? [{ value: pace(a.gap_speed), unit: '/km', label: t('ajustée à la pente') }] : []),
		...(indoor && a.speed ? [{ value: num(a.speed * 3.6, 1), unit: 'km/h', label: t('vitesse') }] : []),
		...(a.hr ? [{ value: num(a.hr), unit: 'bpm', label: t('FC moyenne') }] : []),
	]);
	/** Good to know, but not what one looks for first. */
	const minor = $derived([a.hr_max ? `${t('FC max')} ${num(a.hr_max)} bpm` : '', a.te ? `${t('effet aérobie')} ${num(a.te, 1)}` : ''].filter(Boolean).join(' · '));
</script>

{#if part !== 'rest'}
<section class="card">
	<div class="head">
		<h2>{a.name}<span class="small muted">{a.start.slice(11)}</span></h2>
		<a class="share" href="/activite/{a.id}/partage"><Icon name="share" size={18} />{t('Partager')}</a>
	</div>
	<Stats {items} />
	{#if minor}<p class="small muted">{minor}</p>{/if}
</section>
{/if}

{#if part !== 'figures'}
{#if splits && track}<Splits {track} />{/if}

{#if line}
	<section class="route">
		<RouteMap {line} climbs={track?.climbs} {at} />
		<a href="/activite/{a.id}/carte" aria-label={t('Ouvrir la carte de {name}', { name: a.name })}><span>{t('Ouvrir la carte')}<Icon name="next" size={16} /></span></a>
	</section>
{/if}

{#if splits && track}
	<section class="card relief">
		<LinkRow title={t('Dénivelé')} sub={a.gain_m ? t('{n} m D+, presque plat', { n: num(a.gain_m) }) : t('Presque plat')} onclick={() => (relief = !relief)} open={relief} />
	</section>
{/if}

{#if track && (relief || !splits)}
	<section class="card">
		<div class="head">
			<h2>{t('Profil')}</h2>
			<span>{track.climbs.length ? tn(track.climbs.length, '{n} montée', '{n} montées') : t('sans montée marquée')}</span>
		</div>
		<Profile {track} gain={a.gain_m} bind:at />
		{#if track.climbs.length}
			<div class="rows">
				{#each track.climbs as climb, i (climb.from_m)}
					<div class="row">
						<span>
							<span class="strong">{t('Montée {n}', { n: i + 1 })}</span>
							<span class="small muted">{t('{length} m à {grade}', { length: num(climb.to_m - climb.from_m), grade: percent(num(climb.grade, 1)) })}, km {num(climb.from_m / 1000, 1)}</span>
						</span>
						<span class="strong">{climb.gain_m} m <span class="small muted">{clock(climb.duration_s)}{climb.hr ? `, ${climb.hr} bpm` : ''}</span></span>
					</div>
				{/each}
			</div>
		{/if}
	</section>
{/if}
{/if}

<style>
	.relief { padding-block: 4px; }
	h2 span { display: block; margin-top: 2px; font-weight: 450; letter-spacing: -0.01em; }
	.head { align-items: center; }
	.head .share { flex: none; display: flex; align-items: center; gap: 7px; min-height: 44px; padding: 0 14px 0 11px; border-radius: 11px; background: var(--soft); color: var(--ink); font-size: 15px; font-weight: 600; text-decoration: none; }
	@media (hover: hover) { .share:hover { filter: opacity(0.8); } }
	.route { position: relative; height: 260px; border-radius: 22px; overflow: hidden; isolation: isolate; }
	@media (min-width: 1000px) and (min-height: 500px) { .route { height: 400px; } }
	/* Covers the map, so that a tap anywhere opens it. The credits stay above. */
	.route > a { position: absolute; inset: 0; z-index: 0; text-decoration: none; }
	.route > a:focus-visible { outline-offset: -4px; border-radius: 22px; }
	.route > a span { position: absolute; right: 12px; top: 12px; display: flex; align-items: center; gap: 4px; min-height: 36px; padding: 0 10px 0 14px; border-radius: 12px; background: var(--card); font-size: 15px; font-weight: 600; box-shadow: 0 1px 6px #0000001f; }
</style>
