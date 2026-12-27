<script lang="ts">
	import { t } from '#lib/i18n/index.js';
	import { afterNavigate } from '$app/navigation';
	import { capitalize, longDate } from '#lib/dates.js';
	import { clock, num, pace, percent } from '#lib/format.js';
	import Icon from '#lib/components/Icon.svelte';
	import Profile from '#lib/components/Profile.svelte';
	import RouteMap from '#lib/components/RouteMap.svelte';
	import Stats from '#lib/components/Stats.svelte';
	import type { Base } from '#lib/map/style.js';
	import { isInFrance } from '#lib/route.js';
	import { isRun } from '#lib/sports.js';
	import type { Climb } from '#lib/types.js';

	let { data } = $props();
	const a = $derived(data.activity);
	const climbs = $derived(data.track?.climbs ?? []);
	let map = $state<RouteMap>();
	let base = $state<Base>('plan');
	let at = $state<number | null>(null);
	let focus = $state.raw<Climb | null>(null);
	let fromApp = $state(false);
	afterNavigate(({ from }) => (fromApp = from !== null));

	const items = $derived([
		{ value: num((a.distance_m ?? data.line.at(-1)![2]) / 1000, 2), unit: 'km', label: t('distance') },
		{ value: clock(a.duration_s), label: t('durée') },
		...(a.gain_m !== null ? [{ value: num(a.gain_m), unit: 'm', label: t('D+') }] : []),
		...(isRun(a.sport) && a.speed ? [{ value: pace(a.speed), unit: '/km', label: t('allure') }] : []),
		...(a.hr ? [{ value: num(a.hr), unit: 'bpm', label: t('FC moyenne') }] : []),
		...(a.loss_m !== null ? [{ value: num(a.loss_m), unit: 'm', label: t('D−') }] : [])
	]);
</script>

<svelte:head><title>{data.title} · Sentes</title></svelte:head>

<div class="screen">
	<div class="map">
		<RouteMap bind:this={map} line={data.line} {climbs} {base} {focus} {at} interactive />
		<a class="icon-btn back" href={data.detail} aria-label={t('Retour')} onclick={(e) => { if (fromApp) { e.preventDefault(); history.back(); } }}><Icon name="back" size={20} /></a>
		<div class="tools">
			{#if isInFrance(data.line)}
				<button type="button" class="icon-btn" aria-pressed={base === 'ign'} aria-label={t('Carte IGN')} onclick={() => (base = base === 'ign' ? 'plan' : 'ign')}><Icon name="layers" size={20} /></button>
			{/if}
			<button type="button" class="icon-btn" aria-label={t('Recadrer sur la sortie')} onclick={() => { focus = null; map?.recentre(); }}><Icon name="frame" size={20} /></button>
		</div>
	</div>

	<main>
		<header>
			<p class="small muted">{capitalize(longDate(a.date))}{a.place ? `, ${a.place}` : ''}</p>
			<h1>{data.title}</h1>
		</header>
		<Stats {items} />
		{#if data.track}<Profile track={data.track} gain={a.gain_m} bind:at {focus} />{/if}
		{#if climbs.length}
			<div class="climbs">
				{#each climbs as climb, i (climb.from_m)}
					<button type="button" aria-pressed={focus === climb} onclick={() => (focus = focus === climb ? null : climb)}>
						<span><span class="strong">{t('Montée {n}', { n: i + 1 })}</span><span class="small muted">{t('{length} m à {grade}', { length: num(climb.to_m - climb.from_m), grade: percent(num(climb.grade, 1)) })}</span></span>
						<span><span class="strong">{climb.gain_m} m</span><span class="small muted">{clock(climb.duration_s)}</span></span>
					</button>
				{/each}
			</div>
		{/if}
		<div class="actions">
			<a class="btn share" href="/activite/{a.id}/partage"><Icon name="share" size={19} />{t('Partager')}</a>
			<a class="btn plain" href={data.detail}>{t('Voir la séance')}</a>
			<a class="btn plain" href="/activite/{a.id}/gpx" download>{t('Fichier GPX')}</a>
		</div>
	</main>
</div>

<style>
	.screen { position: fixed; inset: 0; display: flex; flex-direction: column; background: var(--card); }
	.map { position: relative; flex: 1; min-height: 45%; margin-bottom: -22px; }
	/* The panel overlaps the map by its rounded corners: keep the credits above it. */
	.map :global(.credit) { bottom: 22px; }
	.icon-btn { border: 0; color: var(--ink); box-shadow: 0 1px 8px #00000026; cursor: pointer; }
	.icon-btn[aria-pressed='true'] { background: var(--ink); color: var(--card); }
	.back { position: absolute; z-index: 2; left: max(12px, env(safe-area-inset-left)); top: calc(12px + env(safe-area-inset-top)); }
	.tools { position: absolute; z-index: 2; right: max(12px, env(safe-area-inset-right)); top: calc(12px + env(safe-area-inset-top)); display: flex; flex-direction: column; gap: 8px; }
	main { flex: 0 1 auto; z-index: 1; overflow-y: auto; overscroll-behavior: contain; gap: 16px; padding: 18px max(18px, env(safe-area-inset-right)) max(18px, env(safe-area-inset-bottom)) max(18px, env(safe-area-inset-left)); border-radius: 22px 22px 0 0; background: var(--card); --profile-height: 84px; }
	h1 { font-size: 22px; line-height: 1.2; }
	.climbs { flex: none; display: flex; gap: 8px; margin: 0 -18px; padding: 0 18px; overflow-x: auto; scrollbar-width: none; }
	.climbs button { flex: none; display: flex; gap: 18px; justify-content: space-between; min-height: 52px; padding: 8px 14px; border: 1.5px solid transparent; border-radius: 14px; background: var(--soft); color: inherit; font: inherit; text-align: left; cursor: pointer; }
	.climbs button[aria-pressed='true'] { border-color: var(--effort); background: var(--effort-soft); }
	.climbs button > span > span { display: block; white-space: nowrap; }
	.climbs button > :last-child { text-align: right; }
	.actions { display: flex; flex-wrap: wrap; gap: 8px; }
	.actions .btn { flex: 1; }
	.actions .share { flex-basis: 100%; gap: 8px; }

	@media (min-width: 860px), (orientation: landscape) and (max-height: 500px) {
		.screen { flex-direction: row-reverse; }
		.map { margin: 0; min-height: 0; }
		.map :global(.credit) { bottom: 0; }
		main { flex: 0 0 min(400px, 44%); border-radius: 0; padding: 24px 24px max(24px, env(safe-area-inset-bottom)) max(24px, env(safe-area-inset-left)); border-right: 1px solid var(--line); --profile-height: 130px; }
		h1 { font-size: 22px; }
		.climbs { flex-direction: column; margin: 0; padding: 0; overflow: visible; }
	}
</style>
