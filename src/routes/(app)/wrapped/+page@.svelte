<script lang="ts">
	import { t, tn, type Message } from '#lib/i18n/index.js';
	import { dayMonth, fullDate, monthLetter, monthYear, shortDate, weekdayName, weekdayLong, addDays, capitalize } from '#lib/dates.js';
	import { duration, list, num, pace } from '#lib/format.js';
	import { calendarOf } from '#lib/wrapped.js';
	import { SHADES } from '#lib/share/wrapped.js';
	import { gradeOf, TREAD } from '#lib/map/habits.js';
	import FogMap from '#lib/components/FogMap.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import type { Wrapped, WrappedMap, WrappedOuting } from '#lib/types.js';
	import Share from './Share.svelte';

	let { data } = $props();
	const story = $derived(data.story);

	let map = $state.raw<WrappedMap | null>(null);
	let waiting = $state(true);
	$effect(() => {
		const asked = data.map;
		waiting = true;
		map = null;
		void asked.then((found) => { if (asked === data.map) [map, waiting] = [found, false]; });
	});

	type Slide = 'cover' | 'volume' | 'days' | 'months' | 'paths' | 'found' | 'records' | 'rhythm' | 'together' | 'share';
	const slides = $derived.by((): Slide[] => {
		if (!story) return [];
		const hasPaths = waiting || Boolean(map?.habits.paths.length);
		return ([
			['cover', true], ['volume', true], ['days', true], ['months', story.months.filter((m) => m.sessions).length > 1],
			['paths', hasPaths], ['found', waiting || Boolean(map)], ['records', Boolean(story.longest || story.climb)], ['rhythm', story.sessions >= 5],
			['together', Boolean(story.people.length || story.rating || story.races.length)], ['share', true]
		] as [Slide, boolean][]).filter(([, shown]) => shown).map(([slide]) => slide);
	});
	let at = $state(0);
	$effect(() => { void data.year; at = 0; });
	const slide = $derived(slides[Math.min(at, slides.length - 1)]);
	const go = (by: number) => (at = Math.min(slides.length - 1, Math.max(0, at + by)));

	function onkeydown(event: KeyboardEvent) {
		if (event.key === 'ArrowRight') go(1);
		else if (event.key === 'ArrowLeft') go(-1);
	}
	/** As on any story: a tap goes on, on the left edge it goes back. */
	function tap(event: MouseEvent) {
		if ((event.target as Element).closest('a, button, .map, canvas')) return;
		go(event.clientX < innerWidth / 4 ? -1 : 1);
	}
	let touch: [number, number] | null = null;
	const ontouchstart = (e: TouchEvent) => (touch = (e.target as Element).closest('.map') ? null : [e.touches[0].clientX, e.touches[0].clientY]);
	function ontouchend(e: TouchEvent) {
		if (!touch) return;
		const [dx, dy] = [e.changedTouches[0].clientX - touch[0], e.changedTouches[0].clientY - touch[1]];
		if (Math.abs(dx) > 50 && Math.abs(dx) > 2 * Math.abs(dy)) go(dx < 0 ? 1 : -1);
	}

	/** Figures count up as their screen comes. */
	const counted = (value: number) => (node: HTMLElement) => {
		if (matchMedia('(prefers-reduced-motion: reduce)').matches) return void (node.textContent = num(value));
		const start = performance.now();
		let frame = requestAnimationFrame(function step(now) {
			const share = Math.min(1, Math.max(0, (now - start) / 900));
			node.textContent = num(Math.round(value * (1 - (1 - share) ** 3)));
			if (share < 1) frame = requestAnimationFrame(step);
		});
		return () => cancelAnimationFrame(frame);
	};

	/** The paths draw themselves when their screen comes. */
	let progress = $state(0);
	$effect(() => {
		if (slide !== 'paths' || !map) return;
		if (matchMedia('(prefers-reduced-motion: reduce)').matches) return void (progress = 1);
		progress = 0;
		const start = performance.now() + 600;
		let frame = requestAnimationFrame(function step(now) {
			progress = Math.min(1, Math.max(0, (now - start) / 4000));
			if (progress < 1) frame = requestAnimationFrame(step);
		});
		return () => cancelAnimationFrame(frame);
	});

	const KINDS: Record<Wrapped['kinds'][number]['kind'], [Message, Message]> = {
		run: ['{n} course', '{n} courses'], walk: ['{n} marche ou rando', '{n} marches ou randos'], strength: ['{n} renfo', '{n} renfos'],
		ride: ['{n} sortie vélo', '{n} sorties vélo'], swim: ['{n} natation', '{n} natations'], other: ['{n} autre', '{n} autres']
	};
	const TIMES: Message[] = ['le matin', 'le midi', 'l’après-midi', 'le soir'];
	// Any Monday names the week.
	const weekday = (i: number) => capitalize(weekdayName(addDays('2024-01-01', i)));
	const top = (values: number[]) => values.indexOf(Math.max(...values));
	const share = (value: number, values: number[]) => `${Math.max(3, (value / Math.max(1, ...values)) * 100)}%`;
	const month = (year: number, i: number) => `${year}-${String(i + 1).padStart(2, '0')}-01`;

	const records = $derived.by(() => {
		if (!story) return [];
		const { longest, climb, endurance, fastest } = story;
		const all: [Message, WrappedOuting | null, (o: WrappedOuting) => string][] = [
			['La plus longue', longest, (o) => `${num((o.distance_m ?? 0) / 1000, 1)} km`],
			['La plus grimpante', climb, (o) => `${num(o.gain_m ?? 0)} m D+`],
			['Le plus de temps dehors', endurance, (o) => duration(o.duration_s)],
			['La plus rapide, sur 5 km ou plus', fastest, (o) => `${pace(o.distance_m! / o.duration_s)} /km`]
		];
		return all.flatMap(([label, o, value]) => (o ? [{ label, o, value: value(o) }] : []));
	});
</script>

<svelte:window {onkeydown} />
<svelte:head><title>Sentes Wrapped {data.year}</title></svelte:head>

<!-- The keyboard goes through the arrows and the buttons. -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class={['wrapped', slide]} onclick={tap} {ontouchstart} {ontouchend}>
	<header>
		<div class="bars" aria-hidden="true">{#each slides as s, i (s)}<span class={{ seen: i <= at }}></span>{/each}</div>
		<div class="top">
			<span class="brand"><img src="/icon.svg" alt="" width="26" height="26" />Sentes Wrapped</span>
			<a href="/seances" class="round" aria-label={t('Fermer')}><Icon name="close" size={19} /></a>
		</div>
	</header>

	{#if !story}
		<main class="one">
			<h1>{t('Rien à raconter pour l’instant')}</h1>
			<p>{t('Ton année se remplit avec ta première activité.')}</p>
		</main>
	{:else}
		{#key `${data.year} ${slide}`}
			<main class={slide === 'cover' || slide === 'together' ? 'one' : 'two'}>
				{#if slide === 'cover'}
					<p class="kicker">{data.year === Number(data.today.slice(0, 4)) && data.today.slice(5) < '12-31' ? t('Jusqu’au {date}', { date: dayMonth(data.today) }) : t('Du 1er janvier au 31 décembre')}</p>
					<h1 class="huge">{t('Ton année {year}', { year: data.year })}</h1>
					<p class="lead">{tn(story.sessions, '{n} séance à revivre, sentier après sentier.', '{n} séances à revivre, sentier après sentier.')}</p>
					{#if story.from > `${data.year}-01-31`}<p class="small muted">{t('Sentes connaît ton année depuis le {date}.', { date: fullDate(story.from) })}</p>{/if}
					<button type="button" class="go" onclick={() => go(1)}>{t('C’est parti')}</button>
					{#if data.years.length > 1}
						<nav aria-label={t('Autre année')}>{#each data.years as y (y)}<a href="/wrapped?annee={y}" aria-current={y === data.year ? 'page' : undefined} data-sveltekit-replacestate>{y}</a>{/each}</nav>
					{/if}
				{:else if slide === 'volume'}
					<div class="say">
						<p class="kicker">{t('Cette année, tu as couru')}</p>
						<h1 class="giant"><span {@attach counted(story.run_m / 1000)}>{num(story.run_m / 1000)}</span> km</h1>
						{#if story.run_m >= 42_195}<p class="lead">{tn(Math.floor(story.run_m / 42_195), 'L’équivalent de {n} marathon.', 'L’équivalent de {n} marathons.')}</p>{/if}
					</div>
					<div class="show">
						<dl>
							<div><dt>{t('en mouvement')}</dt><dd><span {@attach counted(story.seconds / 3600)}>{num(story.seconds / 3600)}</span> h</dd></div>
							<div><dt>{t('de dénivelé positif')}</dt><dd><span {@attach counted(story.gain_m)}>{num(story.gain_m)}</span> m</dd></div>
							{#if story.gain_m >= 4808}<div><dt>{t('fois la hauteur du mont Blanc')}</dt><dd>{num(story.gain_m / 4808, 1)}</dd></div>{/if}
							{#if story.walk_m >= 1000}<div><dt>{t('à pied sans courir')}</dt><dd><span {@attach counted(story.walk_m / 1000)}>{num(story.walk_m / 1000)}</span> km</dd></div>{/if}
						</dl>
						<ul class="tags">{#each story.kinds as k (k.kind)}<li>{tn(k.count, ...KINDS[k.kind])}</li>{/each}</ul>
					</div>
				{:else if slide === 'days'}
					<div class="say">
						<p class="kicker">{t('Tes jours dehors')}</p>
						<h1 class="giant"><span {@attach counted(story.days.length)}>{num(story.days.length)}</span></h1>
						<p class="lead">{t('jours actifs')}</p>
						<p>{tn(story.streak.length, 'Ta plus longue série : {n} jour.', 'Ta plus longue série : {n} jours de suite.')} {tn(story.weeks.length, '{n} semaine d’affilée sans en sauter une.', '{n} semaines d’affilée sans en sauter une.')}</p>
					</div>
					<div class="show calendar">
						{#each calendarOf(story.year, story.days) as m (m.month)}
							<div>
								<span class="small muted">{monthLetter(month(story.year, m.month))}</span>
								<div class="cells">
									{#each { length: m.lead }, i (i)}<i></i>{/each}
									{#each m.days as level, i (i)}<i style:background={SHADES[level]}></i>{/each}
								</div>
							</div>
						{/each}
					</div>
				{:else if slide === 'months'}
					{const best = $derived(top(story.months.map((m) => m.seconds)))}
					<div class="say">
						<p class="kicker">{t('Ton plus gros mois')}</p>
						<h1>{capitalize(monthYear(month(story.year, best)))}</h1>
						<p class="lead">{[`${num(story.months[best].run_m / 1000)} km`, duration(story.months[best].seconds), tn(story.months[best].sessions, '{n} séance', '{n} séances')].join(' · ')}</p>
					</div>
					<div class="show">
						<p class="small muted">{t('Temps passé, mois par mois')}</p>
						<ol class="columns">
							{#each story.months as m, i (i)}
								<li class={{ best: i === best }}><span style:height={share(m.seconds, story.months.map((x) => x.seconds))} style:animation-delay="{i * 50}ms"></span><small>{monthLetter(month(story.year, i))}</small></li>
							{/each}
						</ol>
					</div>
				{:else if slide === 'paths'}
					<div class="say">
						<p class="kicker">{t('Tes chemins les plus empruntés')}</p>
						{#if waiting}<h1>{t('On retrace tes pas…')}</h1>
						{:else if map}
							{#if map.habits.favourites.length}
								<h1>{t('{n} passages sur ton chemin fétiche', { n: map.habits.favourites[0].passes })}</h1>
								<ol class="paths">
									{#each map.habits.favourites.slice(0, 5) as f, i (i)}
										<li><i style:background={TREAD.dark[gradeOf(f.passes, map.habits.steps)]}></i><span>{f.name ?? (f.near ? t('Côté {place}', { place: f.near }) : t('Chemin sans nom'))}</span><b>{t('{n} fois', { n: f.passes })}</b></li>
									{/each}
								</ol>
							{:else}<h1>{t('Toujours un nouveau chemin')}</h1><p class="lead">{t('Aucun endroit où tu es passé trois fois cette année.')}</p>{/if}
						{/if}
					</div>
					<div class="show map">
						{#if map && map.view.length > 1}<FogMap known={[]} trodden={map.habits} view={map.view} {progress} />{/if}
					</div>
				{:else if slide === 'found'}
					<div class="say">
						<p class="kicker">{map?.fresh_m === null ? t('Ton terrain') : t('Hors des sentiers battus')}</p>
						{#if waiting || !map}<h1>{t('On retrace tes pas…')}</h1>
						{:else}
							<h1 class="giant"><span {@attach counted((map.fresh_m ?? map.distinct_m) / 1000)}>{num((map.fresh_m ?? map.distinct_m) / 1000)}</span> km</h1>
							<p class="lead">{map.fresh_m === null ? t('de chemins différents') : t('de chemins que tu n’avais jamais faits')}</p>
						{/if}
					</div>
					<div class="show">
						{#if story.towns.length}
							<p class="small muted">{tn(story.town_count, 'Départs depuis {n} commune', 'Départs depuis {n} communes')}</p>
							<ol class="bars-list">
								{#each story.towns as town (town.name)}<li><span>{town.name}</span><b>{num(town.count)}</b><i style:width={share(town.count, story.towns.map((x) => x.count))}></i></li>{/each}
							</ol>
						{/if}
						{#if map?.places.length}<p>{t('Sur la route : {names}.', { names: list(map.places.slice(0, 6)) })}</p>{/if}
					</div>
				{:else if slide === 'records'}
					<div class="say"><p class="kicker">{t('Tes records de l’année')}</p><h1>{t('Les jours qui comptent')}</h1></div>
					<div class="show cards">
						{#each records as r, i (r.label)}
							<a href="/activite/{r.o.id}" style:animation-delay="{i * 120}ms"><span class="small muted">{t(r.label)}</span><strong>{r.value}</strong><span class="small">{[shortDate(r.o.date), r.o.place].filter(Boolean).join(' · ')}</span></a>
						{/each}
					</div>
				{:else if slide === 'rhythm'}
					<div class="say">
						<p class="kicker">{t('Ton rythme')}</p>
						<h1>{t('Plutôt {day}, {time}', { day: weekdayLong(addDays('2024-01-01', top(story.weekdays))), time: t(TIMES[top(story.times)]) })}</h1>
						{#if story.earliest}<p class="lead">{t('Ton départ le plus matinal : {time}.', { time: story.earliest })}</p>{/if}
					</div>
					<div class="show">
						<ol class="columns">
							{#each story.weekdays as n, i (i)}<li class={{ best: i === top(story.weekdays) }}><span style:height={share(n, story.weekdays)} style:animation-delay="{i * 60}ms"></span><small>{weekday(i).slice(0, 3)}</small></li>{/each}
						</ol>
						<ol class="bars-list">
							{#each story.times as n, i (i)}<li><span>{capitalize(t(TIMES[i]))}</span><b>{num(n)}</b><i style:width={share(n, story.times)}></i></li>{/each}
						</ol>
					</div>
				{:else if slide === 'together'}
					<p class="kicker">{t('Le reste de l’histoire')}</p>
					{#if story.races.length}<h1>{tn(story.races.length, '{n} course avec dossard', '{n} courses avec dossard')}</h1><p class="lead">{list(story.races.slice(0, 5).map((r) => r.title))}</p>{/if}
					{#if story.people.length}<h2>{t('Tu as couru avec {names}', { names: list(story.people.map((p) => p.name)) })}</h2>{/if}
					{#if story.rating}<p class="lead">{t('Ressenti moyen : {average}/10 sur {n} séances racontées, dont {great} à 9 ou plus.', { average: num(story.rating.average, 1), n: story.rating.count, great: story.rating.great })}</p>{/if}
				{:else}
					<Share data={story} {map} />
				{/if}
			</main>
		{/key}
		<footer>
			<button type="button" class="round" aria-label={t('Précédent')} disabled={at === 0} onclick={() => go(-1)}><Icon name="back" size={20} /></button>
			<span class="small muted">{at + 1} / {slides.length}</span>
			<button type="button" class="round" aria-label={t('Suivant')} disabled={at >= slides.length - 1} onclick={() => go(1)}><Icon name="next" size={20} /></button>
		</footer>
	{/if}
</div>

<style>
	:global(.page:has(.wrapped)) { max-width: none; }
	.wrapped { --ground: #16100d; position: fixed; inset: 0; display: flex; flex-direction: column; overflow: hidden; background: radial-gradient(120% 90% at 15% 0%, var(--glow, #5a2a12), transparent 70%), var(--ground); color: #fff6ec; touch-action: pan-y; user-select: none; }
	.volume { --glow: #6b2410; }
	.days { --glow: #0f4a36; --ground: #0b110f; }
	.months { --glow: #2d2a6e; --ground: #0e0d18; }
	.paths { --glow: #16324d; --ground: #0b0e13; }
	.found { --glow: #27503a; --ground: #0c100d; }
	.records { --glow: #5e3b06; --ground: #13100a; }
	.rhythm { --glow: #4a1f55; --ground: #120c15; }
	.together { --glow: #63172d; --ground: #150b0e; }
	.share { --glow: #3a1d10; }
	.muted { color: #fff6ecad; }
	header { padding: calc(10px + env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) 0 max(16px, env(safe-area-inset-left)); }
	.bars { display: flex; gap: 4px; }
	.bars span { flex: 1; height: 3px; border-radius: 2px; background: #ffffff30; }
	.bars .seen { background: #fff6ec; }
	.top { display: flex; align-items: center; justify-content: space-between; padding-top: 6px; }
	.brand { display: flex; align-items: center; gap: 9px; font-weight: 700; letter-spacing: -0.03em; }
	.brand img { border-radius: 7px; }
	.round { display: grid; place-items: center; width: 44px; height: 44px; border: 0; border-radius: 50%; background: #ffffff1a; color: inherit; cursor: pointer; }
	.round:disabled { opacity: 0.25; cursor: default; }
	footer { display: flex; align-items: center; justify-content: space-between; padding: 6px max(16px, env(safe-area-inset-right)) max(12px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left)); }

	main { flex: 1; min-height: 0; width: 100%; max-width: 1200px; margin: 0 auto; padding: 14px max(20px, env(safe-area-inset-right)) 14px max(20px, env(safe-area-inset-left)); gap: 22px; overflow-y: auto; }
	main > * { animation: rise 0.55s both cubic-bezier(0.2, 0.7, 0.2, 1); }
	main > :nth-child(2) { animation-delay: 0.12s; }
	main > :nth-child(3) { animation-delay: 0.24s; }
	main > :nth-child(n + 4) { animation-delay: 0.36s; }
	@keyframes rise { from { opacity: 0; transform: translateY(18px); } }
	.one { justify-content: safe center; align-items: flex-start; }
	.say { display: flex; flex-direction: column; gap: 10px; }
	.show { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
	h1 { font-size: clamp(30px, 8vw, 56px); line-height: 1.05; }
	h2 { font-size: 24px; line-height: 1.25; }
	.huge { font-size: clamp(56px, 16vw, 128px); }
	.giant { font-size: clamp(68px, 21vw, 168px); line-height: 0.95; color: #ff915c; white-space: nowrap; }
	.days .giant { color: #6fe0b0; }
	.kicker { font-size: 17px; font-weight: 650; color: #fff6ecc0; }
	.lead { font-size: 20px; line-height: 1.35; }
	.go { min-height: 54px; padding: 0 34px; border: 0; border-radius: 27px; background: #ff915c; color: #1d0b03; font: inherit; font-size: 17px; font-weight: 700; cursor: pointer; }
	nav { display: flex; flex-wrap: wrap; gap: 6px; }
	nav a { display: grid; place-items: center; min-height: 44px; padding: 0 16px; border-radius: 12px; background: #ffffff14; text-decoration: none; font-weight: 600; }
	nav [aria-current] { background: #fff6ec; color: #14100e; }
	ol, ul { margin: 0; padding: 0; list-style: none; }
	dl { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
	dl div { display: flex; flex-direction: column-reverse; justify-content: flex-end; padding: 16px; border-radius: 16px; background: #ffffff12; }
	dt { font-size: 14px; color: #fff6ecad; }
	dd { font-size: 30px; font-weight: 680; letter-spacing: -0.04em; }
	.tags { display: flex; flex-wrap: wrap; gap: 8px; }
	.tags li { padding: 6px 13px; border-radius: 20px; background: #ffffff1a; font-weight: 550; }
	.calendar { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px 14px; align-content: start; }
	.cells { display: grid; grid-template-columns: repeat(7, 1fr); gap: 2px; }
	.cells i { aspect-ratio: 1; border-radius: 3px; }
	.columns { display: flex; align-items: stretch; gap: 6px; height: min(36dvh, 320px); }
	.columns li { flex: 1; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; gap: 6px; min-width: 0; }
	.columns span { width: 100%; border-radius: 7px; background: #ffffff33; transform-origin: bottom; animation: grow 0.6s both ease-out; }
	.columns .best span { background: #ff915c; }
	.columns small { font-size: 13px; color: #fff6ecad; }
	@keyframes grow { from { transform: scaleY(0); } }
	.paths ol { display: flex; flex-direction: column; }
	.paths li { display: flex; align-items: center; gap: 12px; min-height: 34px; }
	.paths li i { flex: none; width: 22px; height: 6px; border-radius: 3px; }
	.paths li span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
	.show.map { flex: 1; min-height: 220px; border-radius: 20px; overflow: hidden; }
	.bars-list { display: flex; flex-direction: column; gap: 10px; }
	.bars-list li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 12px; }
	.bars-list i { grid-column: 1 / -1; height: 6px; border-radius: 3px; background: #ff915c; }
	.cards { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; align-content: start; }
	.cards a { display: flex; flex-direction: column; gap: 4px; padding: 16px; border-radius: 18px; background: #ffffff14; text-decoration: none; animation: rise 0.55s both; }
	.cards strong { font-size: 26px; letter-spacing: -0.04em; }
	/* On a phone the two halves follow each other. */
	.two { display: flex; flex-direction: column; }
	.share main { display: grid; grid-template-rows: minmax(0, 1fr) auto; }

	@media (min-width: 860px), (orientation: landscape) and (max-height: 500px) {
		header, footer { width: 100%; max-width: 1200px; margin: 0 auto; }
		main { padding: 24px 32px; }
		.two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: center; gap: 56px; }
		.giant { font-size: clamp(68px, 8.6vw, 128px); }
		h1 { font-size: clamp(34px, 4.4vw, 60px); }
		.huge { font-size: clamp(64px, 10vw, 140px); }
		.calendar { grid-template-columns: repeat(4, 1fr); }
		.show.map { height: 100%; }
		.share main { grid-template: minmax(0, 1fr) / minmax(0, 1fr) auto; align-items: center; }
	}
	@media (prefers-reduced-motion: reduce) { main > *, .columns span, .cards a { animation: none; } }
</style>
