<script lang="ts">
	import { t, tn } from '#lib/i18n/index.js';
	import { afterNavigate } from '$app/navigation';
	import { capitalize, longDate, monthYear } from '#lib/dates.js';
	import { num } from '#lib/format.js';
	import FogMap from '#lib/components/FogMap.svelte';
	import { GRADES, gradeOf, usual } from '#lib/map/habits.js';
	import { busiest } from '#lib/map/fog.js';
	import Icon from '#lib/components/Icon.svelte';
	import type { Message } from '#lib/i18n/index.js';
	import type { Place, PlaceKind } from '#lib/types.js';

	let { data } = $props();
	const KINDS: Record<PlaceKind, Message> = { summit: 'sommet', pass: 'col', view: 'point de vue', spot: 'curiosité', castle: 'château', park: 'parc' };
	const REVEAL_MS = 4600;
	const outing = $derived(data.outing);
	const habits = $derived(data.habits);
	const best = $derived(habits?.favourites[0]);
	const range = (steps: number[], i: number) => {
		const [from, to] = [steps[i], (steps[i + 1] ?? Infinity) - 1];
		return to === Infinity ? t('{n} fois et +', { n: from }) : from === to ? (from === 1 ? t('1 fois') : t('{n} fois', { n: from })) : t('{from} à {to} fois', { from, to });
	};
	/** The favourite path shown on the map. */
	let picked = $state<number | null>(null);
	const km = (metres: number) => num(metres / 1000, metres < 100_000 ? 1 : 0);
	/** On a long list, the rest is one tap away. */
	let all = $state(false);
	let wide = $state(false);
	const places = $derived<(Place & { outing?: string })[]>(outing ? outing.places : data.places);
	const few = $derived(wide ? 12 : 3);
	const listed = $derived(all || places.length <= few + 1 ? places : places.slice(0, few));
	const view = $derived.by((): [number, number][] => {
		if (outing) {
			const fresh = outing.fresh.flatMap(([from, to]) => outing.line.filter((p) => p[2] >= from && p[2] <= to));
			return (fresh.length > 1 ? fresh : outing.line).map(([lon, lat]) => [lon, lat]);
		}
		const usually = habits ? usual(habits).flat() : [];
		return usually.length ? usually : busiest(data.known).flat();
	});

	let map = $state<FogMap>();
	let progress = $state(1);
	const shown = $derived(!outing ? 0 : outing.fresh.reduce((sum, [from, to]) => sum + Math.max(0, Math.min(to, progress * outing.line.at(-1)![2]) - from), 0));
	let frame = 0;
	function reveal(delay = 200) {
		cancelAnimationFrame(frame);
		if (matchMedia('(prefers-reduced-motion: reduce)').matches) return void (progress = 1);
		progress = 0;
		const start = performance.now() + delay;
		const step = (now: number) => {
			const at = Math.min(1, Math.max(0, (now - start) / REVEAL_MS));
			progress = at < 0.5 ? 2 * at * at : 1 - (2 - 2 * at) ** 2 / 2;
			if (at < 1) frame = requestAnimationFrame(step);
		};
		frame = requestAnimationFrame(step);
	}
	function pick(i: number) {
		picked = picked === i ? null : i;
		cancelAnimationFrame(frame);
		progress = 1;
		map?.recentre(picked === null ? view : habits!.favourites[i].lines.flat());
	}
	const id = $derived(outing?.id);
	const mode = $derived(id ?? (habits ? 'habits' : ''));
	$effect(() => {
		picked = null;
		all = false;
		if (mode) reveal(mode === 'habits' ? 300 : 900);
		else progress = 1;
		return () => cancelAnimationFrame(frame);
	});
	$effect(() => {
		const query = matchMedia('(min-width: 860px)');
		const update = () => (wide = query.matches);
		update();
		query.addEventListener('change', update);
		return () => query.removeEventListener('change', update);
	});
	let fromApp = $state(false);
	afterNavigate(({ from }) => (fromApp = from !== null));
</script>

<svelte:head><title>{t('Ma carte')} · Sentes</title></svelte:head>

<div class="screen">
	<div class="map">
		{#if view.length > 1}
			{#key id}<FogMap bind:this={map} known={data.known} line={outing?.line} fresh={outing?.fresh} places={habits ? [] : places} trodden={habits} chosen={picked === null ? null : habits?.favourites[picked]?.lines} {view} {progress} />{/key}
		{/if}
		<a class="icon-btn back" href={outing ? '/' : '/seances'} aria-label={t('Retour')} onclick={(e) => { if (fromApp) { e.preventDefault(); history.back(); } }}><Icon name="back" size={20} /></a>
		{#if view.length > 1}<button type="button" class="icon-btn frame" aria-label={t('Recadrer la carte')} onclick={() => { picked = null; map?.recentre(); }}><Icon name="frame" size={20} /></button>{/if}
	</div>

	<main>
		{#if outing}
			<header>
				<p class="small muted">{capitalize(longDate(outing.date))}, {outing.title}</p>
				<h1>{outing.fresh_m ? t('{n} km de chemins nouveaux', { n: km(shown) }) : t('Que des chemins connus')}</h1>
			</header>
		{:else}
			{#if view.length}
				<nav aria-label={t('Ma carte')}>
					<a href="/carte" aria-current={habits ? undefined : 'page'} data-sveltekit-replacestate>{t('Découverte')}</a>
					<a href="/carte?vue=habitudes" aria-current={habits ? 'page' : undefined} data-sveltekit-replacestate>{t('Habitudes')}</a>
				</nav>
			{/if}
			{#if !habits}<header>
				<h1>{view.length ? t('{n} km de chemins découverts', { n: km(data.total_m) }) : t('Ta carte est encore dans la brume')}</h1>
			</header>{/if}
			{#if habits}
				<header>
					<h1>{best ? t('{n} passages sur ton chemin fétiche', { n: Math.max(1, Math.round(best.passes * progress)) }) : t('Pas encore de chemin fétiche')}</h1>
					{#if !best}<p class="muted">{t('Il apparaît dès que tu passes trois fois au même endroit.')}</p>{/if}
				</header>
				<ul class="grades">
					{#each GRADES as g, i (g)}<li><span class="tread g{i}"></span><span class="strong small">{t(g)}</span><span class="small muted">{range(habits.steps, i)}</span></li>{/each}
				</ul>
				{#if habits.favourites.length}
					<section>
						<h2>{t('Tes chemins fétiches')}</h2>
						<ul>
							{#each habits.favourites.slice(0, wide || all ? undefined : 3) as f, i (i)}
								<li><button type="button" aria-pressed={picked === i} onclick={() => pick(i)}>
									<span class="tread g{gradeOf(f.passes, habits.steps)}"></span>
									<span class="name">{f.name ?? (f.near ? t('Côté {place}', { place: f.near }) : t('Chemin sans nom'))}<span class="small muted">{num(f.length_m / 1000, 1)} km</span></span>
									<span class="strong">{t('{n} fois', { n: f.passes })}</span>
								</button></li>
							{/each}
						</ul>
						{#if !wide && habits.favourites.length > 3}<button type="button" class="more" onclick={() => (all = !all)}>{all ? t('Voir moins') : t('Voir tous les chemins')}</button>{/if}
					</section>
				{/if}
			{:else if view.length}
				<div class="months">
					{#each data.months.slice(0, 2) as { month, fresh_m } (month)}<div><span class="strong">+{km(fresh_m)} km</span><span class="small muted">{capitalize(monthYear(`${month}-01`))}</span></div>{/each}
				</div>
			{:else}
				<p class="muted">{t('Elle se découvre à ta première sortie avec GPS.')}</p>
			{/if}
		{/if}
		{#if places.length && !habits}
			<section>
				<h2>{tn(places.length, '{n} lieu trouvé', '{n} lieux trouvés')}</h2>
				<ul>
					{#each listed as p (`${p.name}${p.lon}`)}
						{const detail = $derived([t(KINDS[p.kind]), p.ele ? `${num(p.ele)} m` : ''].filter(Boolean).join(', '))}
						<li>
							{#if p.outing}<a href="/carte?sortie={encodeURIComponent(p.outing)}"><span class="dot"></span><span class="name">{p.name}</span><span class="small muted">{detail}</span></a>
							{:else}<span class="dot fresh"></span><span class="name">{p.name}</span><span class="small muted">{detail}</span>{/if}
						</li>
					{/each}
				</ul>
				{#if places.length > few + 1}<button type="button" class="more" onclick={() => (all = !all)}>{all ? t('Voir moins') : t('Voir tous les lieux')}</button>{/if}
			</section>
		{/if}
		{#if view.length}
			<div class="actions">
				<a class={['btn share', { half: habits }]} href="/carte/partage{outing ? `?sortie=${encodeURIComponent(outing.id)}` : habits ? '?vue=habitudes' : ''}"><Icon name="share" size={19} />{t('Partager')}</a>
				{#if outing}
					<a class="btn plain" href="/carte">{t('Toute ma carte')}</a>
				{/if}
				{#if outing || habits}<button type="button" class="btn plain" onclick={() => { if (picked !== null) pick(picked); reveal(); }}>{t('Revoir')}</button>{/if}
			</div>
		{/if}
	</main>
</div>

<style>
	.screen { position: fixed; inset: 0; display: flex; flex-direction: column; background: var(--card); }
	.map { position: relative; flex: 1; min-height: 45%; margin-bottom: -22px; background: light-dark(#dde5ed, #12151a); }
	/* The panel overlaps the map by its rounded corners: keep the credits above it. */
	.map :global(.credit) { bottom: 22px; }
	.icon-btn { position: absolute; z-index: 2; top: calc(12px + env(safe-area-inset-top)); border: 0; color: var(--ink); box-shadow: 0 1px 8px #00000026; cursor: pointer; }
	.back { left: max(12px, env(safe-area-inset-left)); }
	.frame { right: max(12px, env(safe-area-inset-right)); }
	main { flex: 0 1 auto; z-index: 1; overflow-y: auto; overscroll-behavior: contain; gap: 14px; padding: 18px max(18px, env(safe-area-inset-right)) max(18px, env(safe-area-inset-bottom)) max(18px, env(safe-area-inset-left)); border-radius: 22px 22px 0 0; background: var(--card); }
	h1 { font-size: 22px; line-height: 1.2; }
	h2 { font-size: 15px; }
	ul { padding: 0; list-style: none; }
	li, li a { display: flex; align-items: center; gap: 10px; }
	li, li a { min-height: 44px; }
	li a { flex: 1; min-width: 0; text-decoration: none; }
	.name { flex: 1; min-width: 0; font-weight: 600; line-height: 1.3; }
	nav { display: grid; grid-template-columns: 1fr 1fr; padding: 3px; border-radius: 13px; background: var(--soft); }
	nav a { display: flex; align-items: center; justify-content: center; min-height: 44px; border-radius: 10px; color: var(--muted); font-weight: 560; text-decoration: none; }
	nav [aria-current] { background: var(--card); color: var(--ink); box-shadow: var(--surface); }
	li button { flex: 1; display: flex; align-items: center; gap: 12px; min-width: 0; min-height: 52px; margin: 0 -10px; padding: 4px 10px; border: 0; border-radius: 12px; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
	li button[aria-pressed='true'] { background: var(--soft); }
	.name span { display: block; font-weight: 450; }
	.tread { flex: none; width: 26px; border-radius: 9px; }
	.g0 { height: 2px; background: light-dark(#7d8896, #8b939e); }
	.g1 { height: 3px; background: light-dark(#e39a6c, #a65a35); }
	.g2 { height: 5px; background: light-dark(#ed682f, #ff8a55); }
	.g3 { height: 8px; background: light-dark(#a8290c, #ffd3a6); }
	.grades { display: grid; grid-template-columns: repeat(4, auto); justify-content: space-between; gap: 6px; }
	.grades li { display: grid; grid-template-rows: 14px auto auto; align-items: center; gap: 1px; min-height: 0; border: 0; }
	.dot { flex: none; width: 11px; height: 11px; margin: 0 1px; border: 3px solid var(--ink); border-radius: 50%; }
	.dot.fresh { width: 13px; height: 13px; margin: 0; border: 4px solid var(--accent); }
	.more { min-height: 44px; padding: 0; border: 0; background: none; color: var(--muted); font: inherit; font-weight: 550; cursor: pointer; }
	.months { display: flex; gap: 10px; }
	.months div { flex: 1; padding: 10px 14px; border-radius: 14px; background: var(--soft); }
	.months span { display: block; }
	.actions { display: flex; flex-wrap: wrap; gap: 8px; }
	.actions .btn { flex: 1; }
	.actions .share { flex-basis: 100%; }
	.actions .half { flex: 2; }
	@media (hover: hover) { li a:hover .name { color: var(--effort); } }
	@media (min-width: 860px), (orientation: landscape) and (max-height: 500px) {
		.screen { flex-direction: row-reverse; }
		.map { min-height: 0; margin: 0; }
		.map :global(.credit) { bottom: 0; }
		main { flex: 0 0 min(400px, 44%); gap: 20px; padding: 24px 24px max(24px, env(safe-area-inset-bottom)) max(24px, env(safe-area-inset-left)); border-right: 1px solid var(--line); border-radius: 0; }
		li { border-top: 1px solid var(--line); }
		li:first-child { border: 0; }
	}
</style>
