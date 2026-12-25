<script lang="ts">
	import { t, tn } from '#lib/i18n/index.js';
	import { fullDate, shortDate } from '#lib/dates.js';
	import { clock, duration, num } from '#lib/format.js';
	import Ask from '#lib/components/Ask.svelte';
	import Header from '#lib/components/Header.svelte';
	import Cairn from '#lib/components/rewards/Cairn.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import LinkRow from '#lib/components/LinkRow.svelte';
	import Stats from '#lib/components/Stats.svelte';

	let { data } = $props();
	const main = $derived(data.main);
	let visible = $state(3);
	const stats = $derived(main ? [
		...(main.distance_km ? [{ value: num(main.distance_km), unit: 'km', label: t('distance') }] : []),
		...(main.gain_m ? [{ value: num(main.gain_m), unit: 'm', label: t('D+') }] : []),
		...(main.time_limit_min ? [{ value: duration(main.time_limit_min * 60), label: t('barrière') }] : [])
	] : []);
	const goals = $derived(data.progress ? [
		{ label: t('Plus longue sortie'), tone: 'effort', ...data.progress.longest, show: (v: number) => duration(v * 60) },
		{ label: t('Plus grosse semaine'), tone: 'effort', ...data.progress.week, show: (v: number) => duration(v * 60) },
		{ label: t('Nutrition bien passée'), tone: 'food', ...data.progress.fuel, show: (v: number) => `${v} g/h` }
	].filter((g) => g.target) : []);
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
			{#if stats.length || main.goal || main.target_min || main.note}
				<section class="card">
					{#if stats.length}<Stats items={stats} />{/if}
					{#if main.goal}<p>{main.goal}</p>{/if}
					{#if main.target_min}<p class="muted">{main.distance_km
						? t('Environ {time} visées, soit {pace} /km arrêts compris.', { time: duration(main.target_min * 60), pace: clock((main.target_min * 60) / main.distance_km) })
						: t('Environ {time} visées.', { time: duration(main.target_min * 60) })}</p>{/if}
					{#if main.note}<p class="muted">{main.note}</p>{/if}
					{#if link(main.url)}<a class="btn plain" href={link(main.url)} target="_blank" rel="noreferrer">{t('Site de la course')}</a>{/if}
				</section>
			{/if}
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
		<section class="card" id="cairns">
			<div class="head"><h2>{t('Mes cairns')}</h2><span>{tn(data.cairns.length, '{n} semaine complète', '{n} semaines complètes')}</span></div>
			{#if data.cairns.length}
				<p class="small muted">{t('Chaque pierre représente une séance du plan. Ouvre un cairn pour retrouver sa semaine.')}</p>
				<div class="collection">
					{#each data.cairns.slice(0, visible) as { cairn, phase, goal, race } (cairn.start)}
						<div class="week"><a href="/plan?semaine={cairn.start}" title={[phase, goal, race].filter(Boolean).join(' · ')}>
							<div><Cairn {cairn} /></div>
							<strong>{shortDate(cairn.start)}</strong>
							<span>{phase || race || t('Semaine complète')}</span>
						</a>
						<a class="share" href="/cairn/{cairn.start}" aria-label={t('Partager le cairn du {date}', { date: shortDate(cairn.start) })}><Icon name="share" size={16} />{t('Partager')}</a></div>
					{/each}
				</div>
				{#if data.cairns.length > visible}
					<button class="btn plain" type="button" onclick={() => (visible += visible === 3 ? 3 : 6)}>{t('Voir les semaines précédentes')}</button>
				{/if}
			{:else}
				<p class="muted">{t('Une pierre par séance du plan. Quand la semaine est complète, son cairn rejoint ta collection.')}</p>
			{/if}
		</section>
		{#if data.others.length}
			<section class="card">
				<h2>{t('Aussi au programme')}</h2>
				<div class="rows lines">
					{#each data.others as r (r.id)}
						<details>
							<summary class="row">
								<span><span class="strong">{r.name}</span><span class="small muted">{[shortDate(r.date), r.distance_km ? `${num(r.distance_km)} km` : '', r.gain_m ? t('{n} m D+', { n: num(r.gain_m) }) : '', r.status ?? ''].filter(Boolean).join(', ')}</span></span>
								<span class="strong">{r.in_days} <span class="small muted">{t('j')}</span></span>
							</summary>
							{#if r.goal || r.note || r.place}<p class="small muted more">{[r.goal, r.place, r.note].filter(Boolean).join('. ')}</p>{/if}
						</details>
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
	.collection { display: grid; grid-template-columns: repeat(auto-fill, minmax(94px, 1fr)); gap: 8px; padding: 4px; }
	.week { display: flex; flex-direction: column; border-radius: 10px; background: var(--bg); }
	.collection a { flex: 1; display: flex; flex-direction: column; align-items: center; padding: 12px 5px 4px; border-radius: 10px; text-decoration: none; font-size: 13px; text-align: center; }
	.collection .share { flex: none; flex-direction: row; justify-content: center; gap: 5px; min-height: 44px; padding: 0; font-weight: 600; }
	.collection a:hover { background: var(--soft); }
	.collection a > div { width: 84px; height: 82px; margin-bottom: 6px; }
	.collection span { font-size: 13px; color: var(--muted); }
	summary { list-style: none; cursor: pointer; }
	summary::-webkit-details-marker { display: none; }
	.more { padding-bottom: 12px; }
</style>
