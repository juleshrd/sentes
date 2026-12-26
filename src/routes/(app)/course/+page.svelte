<script lang="ts">
	import { onMount } from 'svelte';
	import { keepOffline } from '#lib/offline.js';
	import { t, tn } from '#lib/i18n/index.js';
	import { capitalize, fullDate, longDate, shortDate } from '#lib/dates.js';
	import { levelText, SKILL_LABELS } from '#lib/rewards.js';
	import { clock, duration, num } from '#lib/format.js';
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
	const has = (key: string) => data.skills.some((s) => s.key === key);
	const passed = $derived(data.skills.reduce((n, s) => n + s.passed, 0));
	const stats = $derived(main ? [
		...(main.distance_km ? [{ value: num(main.distance_km), unit: 'km', label: t('distance') }] : []),
		...(main.gain_m ? [{ value: num(main.gain_m), unit: 'm', label: t('D+') }] : []),
		...(main.time_limit_min ? [{ value: duration(main.time_limit_min * 60), label: t('barrière') }] : [])
	] : []);
	const goals = $derived(data.progress ? [
		{ key: 'endurance', label: t('Plus longue sortie'), tone: 'effort', ...data.progress.longest, show: (v: number) => duration(v * 60) },
		{ key: 'week', label: t('Plus grosse semaine'), tone: 'effort', ...data.progress.week, show: (v: number) => duration(v * 60) },
		{ key: 'fuel', label: t('Nutrition bien passée'), tone: 'food', ...data.progress.fuel, show: (v: number) => `${v} g/h` }
		// The levels already say it.
	].filter((g) => g.target && !(g.key === 'endurance' && has('endurance')) && !(g.key === 'fuel' && has('fuel'))) : []);
	const link = (url: string | null) => (url && /^https?:\/\//.test(url) ? url : null);
</script>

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
				{#if main.target_min}<p class="muted">{main.distance_km
					? t('Environ {time} visées, soit {pace} /km arrêts compris.', { time: duration(main.target_min * 60), pace: clock((main.target_min * 60) / main.distance_km) })
					: t('Environ {time} visées.', { time: duration(main.target_min * 60) })}</p>{/if}
				{#if main.note}<p class="muted">{main.note}</p>{/if}
				<div class="rows sheet" data-sveltekit-reload>
					<LinkRow href="/course/{main.id}" icon="route" tone="effort" title={t('Ma fiche de course')} sub={main.sheet ? t('Passages, ravitos et barrières') : t('À préparer avec le GPX et ton assistant')} />
				</div>
				{#if link(main.url)}<a class="btn plain" href={link(main.url)} target="_blank" rel="noreferrer">{t('Site de la course')}</a>{/if}
			</section>
		{/if}
		{#if data.skills.length}
			<section class="card" id="paliers">
				<div class="head"><h2>{t('Mes paliers')}</h2><span>{tn(passed, '{n} validé', '{n} validés')}</span></div>
				<div class="ladder"><Levels skills={data.skills} /></div>
				<div class="rows lines">
					{#each data.skills as s (s.key)}
						{const next = $derived(s.levels.find((l) => !l.passed))}
						<LinkRow href={next ? `/seance/${next.session.slice(1)}` : '/plan/saison'} title={next ? t('{skill} : {level}', { skill: t(SKILL_LABELS[s.key]), level: levelText(next) }) : t(SKILL_LABELS[s.key])}
							sub={next ? capitalize(longDate(next.date)) : t('Tous les paliers du plan sont validés')} value="{s.passed}/{s.levels.length}" />
					{/each}
				</div>
				{#if data.shareable}<a class="btn plain" href="/paliers/{data.shareable}"><Icon name="share" size={19} />{t('Partager mes paliers')}</a>{/if}
			</section>
		{/if}
		{#if main}
			{#if goals.length}
				<section class="card">
					<div class="head"><h2>{t('Es-tu prêt ?')}</h2><span>{t('face au pic prévu')}</span></div>
					{#each goals as g (g.label)}
						<div class={g.tone}>
							<div class="head"><span>{g.label}</span><span><strong style="font-size: 15px; color: var(--ink)">{g.now ? g.show(g.now) : '–'}</strong> {t('sur {n}', { n: g.show(g.target) })}</span></div>
							<div class="meter" style="margin-top: 6px"><span style:width="{Math.min(100, (100 * g.now) / g.target)}%"></span></div>
						</div>
					{/each}
				</section>
			{/if}
		{/if}
		<section class="card">
			<div class="rows lines">
				<LinkRow href="/nutrition" icon="food" tone="food" title={t('Nutrition')} sub={t('Prochain palier : {n} g/h.', { n: data.next.gh })} value={data.best ? `${data.best} g/h` : undefined} />
			</div>
		</section>
	</div>
	<div class="col">
		{#if data.finishes.length}
			<section class="card">
				<h2>{t('Revivre mes courses')}</h2>
				<div class="rows lines">
					{#each data.finishes as race (race.id)}
						<LinkRow href="/seance/{race.id}?fin" title={race.title} sub={fullDate(race.date)} />
					{/each}
				</div>
			</section>
		{/if}
		{#if data.others.length}
			<section class="card">
				<h2>{t('Aussi au programme')}</h2>
				<div class="rows lines" data-sveltekit-reload>
					{#each data.others as r (r.id)}
						<LinkRow href="/course/{r.id}" title={r.name} value="{r.in_days} {t('j')}"
							sub={[shortDate(r.date), r.distance_km ? `${num(r.distance_km)} km` : '', r.gain_m ? t('{n} m D+', { n: num(r.gain_m) }) : '', r.sheet ? t('fiche prête') : r.status ?? ''].filter(Boolean).join(', ')} />
					{/each}
				</div>
			</section>
		{/if}
		{#if data.past.length}
			<section class="card">
				<h2>{t('Courses passées')}</h2>
				<div class="rows lines">
					{#each data.past as r (r.id)}<div class="row"><span><span class="strong">{r.name}</span><span class="small muted">{fullDate(r.date)}{r.distance_km ? `, ${num(r.distance_km)} km` : ''}</span></span><span>{r.result ?? ''}</span></div>{/each}
				</div>
			</section>
		{/if}
		<Ask label={t('Ajouter une course')} text={t('J’ai une nouvelle course à ajouter dans Sentes, voici le lien ou la date :')} />
	</div>
</div>

<style>
	.hero .count { font-size: 44px; line-height: 1; font-weight: 660; letter-spacing: -0.05em; }
	.count span { font-size: 17px; letter-spacing: -0.01em; font-weight: 550; }
	.sheet { margin-bottom: -6px; }
	.ladder { height: 330px; }
</style>
