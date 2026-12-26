<script lang="ts">
	import { onMount } from 'svelte';
	import { keepOffline } from '#lib/offline.js';
	import { t, tn } from '#lib/i18n/index.js';
	import { capitalize, fullDate, longDate, shortDate } from '#lib/dates.js';
	import { levelText, SKILL_LABELS, type Skill } from '#lib/rewards.js';
	import { clock, duration, num, raceTime } from '#lib/format.js';
	import Ask from '#lib/components/Ask.svelte';
	import Header from '#lib/components/Header.svelte';
	import Levels from '#lib/components/rewards/Levels.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import LinkRow from '#lib/components/LinkRow.svelte';
	import Stats from '#lib/components/Stats.svelte';

	let { data } = $props();
	// The sheets of the coming races must open where there is no network.
	onMount(() => void keepOffline([data.main, ...data.others].flatMap((r) => (r?.sheet ? `/course/${r.id}` : []))));
	const main = $derived(data.main);
	const passed = $derived(data.skills.reduce((n, s) => n + s.passed, 0));
	const nextOf = (s: Skill) => s.levels.find((l) => !l.passed);
	const dateOf = (s: Skill) => nextOf(s)?.date ?? '9999';
	/** The rows follow the calendar, skills with nothing left to pass last. The columns above keep their usual places. */
	const byDate = $derived([...data.skills].sort((a, b) => dateOf(a).localeCompare(dateOf(b))));
	/** The columns above already show them all: the list only says when the next ones come. */
	const NEXT_LEVELS = 2;
	let allLevels = $state(false);
	const km = (value: number) => num(value, value % 1 >= 0.05 ? 1 : 0);
	const stats = $derived(main ? [
		...(main.distance_km ? [{ value: km(main.distance_km), unit: 'km', label: t('distance') }] : []),
		...(data.road && main.target_min && main.distance_km ? [
			{ value: raceTime(main.target_min), label: t('visées') },
			{ value: clock(((main.target_min - data.stops_min) * 60) / main.distance_km), unit: '/km', label: t('à tenir') }
		] : []),
		...(main.gain_m && !data.road ? [{ value: num(main.gain_m), unit: 'm', label: t('D+') }] : []),
		...(main.time_limit_min ? [{ value: duration(main.time_limit_min * 60), label: t('barrière') }] : [])
	] : []);
	const link = (url: string | null) => (url && /^https?:\/\//.test(url) ? url : null);
</script>

{#snippet nutrition()}
	<LinkRow href="/nutrition" icon="food" tone="food" title={t('Nutrition')} sub={data.next ? t('Prochain palier : {n} g/h.', { n: data.next.gh }) : t('Utile à partir d’environ 1 h 15 d’effort')} value={data.best ? `${data.best} g/h` : undefined} />
{/snippet}

<Header title={t('Course')} sub={main ? undefined : t('Aucune course à venir')} gear />

{#if main}
	<section class="hero landscape">
		<p>{main.main ? t('Objectif principal') : t('Prochaine course')} · {fullDate(main.date)}</p>
		<h2>{main.name}</h2>
		<p class="count">{main.in_days} <span>{tn(main.in_days, 'jour', 'jours')}</span></p>
		{#if main.place}<p>{main.place}</p>{/if}
	</section>
{/if}

<div class="cols">
	<div class="col">
		{#if main}
			<section class="card">
				{#if stats.length}<Stats items={stats} />{/if}
				{#if main.goal}<p>{main.goal}</p>{/if}
				{#if data.road && data.verdict}<p class="pill {data.verdict === 'realistic' || data.verdict === 'safe' ? 'rec' : data.verdict === 'bold' ? 'food' : 'effort'}">{{ realistic: t('Réaliste aujourd’hui'), safe: t('Prudent aujourd’hui'), bold: t('Ambitieux aujourd’hui'), too_fast: t('Trop rapide aujourd’hui') }[data.verdict]}</p>{/if}
				{#if main.target_min && !data.road}<p class="muted">{main.distance_km
					? t('Environ {time} visées, soit {pace} /km arrêts compris.', { time: duration(main.target_min * 60), pace: clock((main.target_min * 60) / main.distance_km) })
					: t('Environ {time} visées.', { time: duration(main.target_min * 60) })}</p>{/if}
				{#if main.note}<p class="muted">{main.note}</p>{/if}
				<div class="rows sheet" data-sveltekit-reload>
					<LinkRow href="/course/temps" icon="form" tone="sleep" title={t('Mes temps de course')} sub={data.estimate ? t('Aujourd’hui : {low} à {high}', { low: raceTime(data.estimate.low), high: raceTime(data.estimate.high) }) : t('Ce que tu ferais aujourd’hui sur tes courses prévues')} />
					<LinkRow href="/course/{main.id}" icon="route" tone="effort" title={t('Ma fiche de course')} sub={data.road ? t('Passages et gels') : main.sheet ? t('Passages, ravitos et barrières') : t('À préparer avec le GPX et ton assistant')} />
					{@render nutrition()}
				</div>
				{#if link(main.url)}<a class="btn plain" href={link(main.url)} target="_blank" rel="noreferrer">{t('Site de la course')}</a>{/if}
			</section>
		{/if}
		{#if !main}
			<section class="card">
				<div class="rows lines">
					<LinkRow href="/course/temps" icon="form" tone="sleep" title={t('Mes temps de course')} sub={t('Du 5 km au marathon, d’après tes courses')} />
					{@render nutrition()}
				</div>
			</section>
		{/if}
		{#if data.skills.length}
			<section class="card" id="paliers" style="--o: 2">
				<div class="head"><h2>{t('Mes paliers')}</h2><span>{tn(passed, '{n} validé', '{n} validés')}</span></div>
				<div class="ladder"><Levels skills={data.skills} /></div>
				<div class="rows lines">
					{#each allLevels ? byDate : byDate.slice(0, NEXT_LEVELS) as s (s.key)}
						{const next = $derived(nextOf(s))}
						<LinkRow href={next ? `/seance/${next.session.slice(1)}` : '/plan/saison'} title={next ? t('{skill} : {level}', { skill: t(SKILL_LABELS[s.key]), level: levelText(next) }) : t(SKILL_LABELS[s.key])}
							sub={next ? capitalize(longDate(next.date)) : t('Tous les paliers du plan sont validés')} value="{s.passed}/{s.levels.length}" />
					{/each}
					{#if byDate.length > NEXT_LEVELS && !allLevels}<LinkRow title={tn(byDate.length - NEXT_LEVELS, 'Voir l’autre qualité', 'Voir les {n} autres qualités')} open={false} onclick={() => (allLevels = true)} />{/if}
				</div>
				{#if data.shareable}<a class="btn plain" href="/paliers/{data.shareable}"><Icon name="share" size={19} />{t('Partager mes paliers')}</a>{/if}
			</section>
		{/if}
	</div>
	<div class="col">
		{#if data.others.length}
			<section class="card" style="--o: {data.others[0].in_days < (main?.in_days ?? 0) ? 1 : 3}">
				<h2>{t('Aussi au programme')}</h2>
				<div class="rows lines" data-sveltekit-reload>
					{#each data.others as r (r.id)}
						<LinkRow href="/course/{r.id}" title={r.name} value="{r.in_days} {t('j')}"
							sub={[shortDate(r.date), r.distance_km ? `${km(r.distance_km)} km` : '', r.gain_m ? t('{n} m D+', { n: num(r.gain_m) }) : '', r.sheet ? t('fiche prête') : r.status ?? ''].filter(Boolean).join(', ')} />
					{/each}
				</div>
			</section>
		{/if}
		{#if data.finishes.length}
			<section class="card" style="--o: 4">
				<h2>{t('Revivre mes courses')}</h2>
				<div class="rows lines">
					{#each data.finishes as race (race.id)}
						<LinkRow href="/seance/{race.id}?fin" title={race.title} sub={fullDate(race.date)} />
					{/each}
				</div>
			</section>
		{/if}
		{#if data.past.length}
			<section class="card" style="--o: 5">
				<h2>{t('Courses passées')}</h2>
				<div class="rows lines">
					{#each data.past as r (r.id)}<div class="row"><span><span class="strong">{r.name}</span><span class="small muted">{fullDate(r.date)}{r.distance_km ? `, ${km(r.distance_km)} km` : ''}</span></span><span>{r.result ?? ''}</span></div>{/each}
				</div>
			</section>
		{/if}
		<div style="--o: 6"><Ask label={t('Ajouter une course')} text={t('J’ai une nouvelle course à ajouter dans Sentes, voici le lien ou la date :')} /></div>
	</div>
</div>

<style>
	.hero .count { font-size: 44px; line-height: 1; font-weight: 660; letter-spacing: -0.05em; }
	.count span { font-size: 17px; letter-spacing: -0.01em; font-weight: 550; }
	.sheet { margin-bottom: -6px; }
	.ladder { height: 330px; }
</style>
