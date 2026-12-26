<script lang="ts">
	import { t, tn } from '#lib/i18n/index.js';
	import { enhance } from '$app/forms';
	import { addDays, dayMonth, shortDate, weekdayDay, capitalize, weekStart } from '#lib/dates.js';
	import { duration, list, num } from '#lib/format.js';
	import CalendarTabs from '#lib/components/CalendarTabs.svelte';
	import { brokenRests, withoutBrokenRests } from '#lib/rest.js';
	import Header from '#lib/components/Header.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Season from '#lib/components/Season.svelte';
	import SessionRow from '#lib/components/SessionRow.svelte';
	import Review from './Review.svelte';

	let { data, form } = $props();
	const week = $derived(data.week);
	const index = $derived(data.weeks.findIndex((w) => w.start === week.start));
	const current = $derived(weekStart(data.today));
	const sessions = $derived(withoutBrokenRests(week.sessions, week.extra));
	const broken = $derived(brokenRests(week.sessions, week.extra));
	const days = $derived(
		Array.from({ length: 7 }, (_, i) => addDays(week.start, i)).map((date) => ({
			date, sessions: sessions.filter((s) => s.date === date), extra: week.extra.filter((a) => a.date === date)
		}))
	);
</script>

<Header title={t('Calendrier')} gear />
<CalendarTabs />

{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
{#each data.proposals as p (p.id)}
	<section class="card proposal">
		<div class="ask">
			<h2>{t('{name} propose un changement', { name: p.author ?? t('Ton assistant') })}</h2>
			<p>{p.summary}</p>
			{#if p.adapted_to}<p class="adapted"><strong>{t('Adapté à toi.')}</strong> {p.adapted_to}</p>{/if}
			{#each p.avoided as { fact, sessions, more }, i (i)}
				<p class="adapted"><strong>{t('Jour à éviter.')}</strong> {t('{fact} : {list}.', { fact, list: list([...sessions.map(({ title, date }) => t('{title} le {date}', { title, date: shortDate(date) })), ...(more ? [tn(more, '{n} autre séance', '{n} autres séances')] : [])]) })}</p>
			{/each}
		</div>
		{#if p.outline}
			{const top = $derived(Math.max(1, ...p.outline.weeks.map((w) => w.minutes)))}
			<div class="outline">
				<p><strong>{tn(p.outline.sessions, '{n} séance', '{n} séances')}</strong> {t('du {from} au {to}', { from: dayMonth(p.outline.from), to: dayMonth(p.outline.to) })}</p>
				<div class="season" role="img" aria-label={t('Volume proposé par semaine, {time} au plus fort', { time: duration(top * 60) })}>
					{#each p.outline.weeks as w (w.start)}<div title={t('Semaine du {date}, {time}', { date: shortDate(w.start), time: duration(w.minutes * 60) })}><span style:height="{Math.max(2, (100 * w.minutes) / top)}%"></span></div>{/each}
				</div>
				<ul>
					{#each p.outline.phases as phase (phase.from)}
						<li class="phase"><strong>{phase.name}</strong><span class="muted">{tn(phase.weeks, '{n} semaine, jusqu’à {time}', '{n} semaines, jusqu’à {time}', { time: duration(phase.peak * 60) })}<br />{t('{from} au {to}', { from: shortDate(phase.from), to: shortDate(phase.to) })}</span></li>
					{/each}
				</ul>
			</div>
		{:else}<ul>
			{#each p.lines as l, i (i)}
				<li>
					<span class="muted">{capitalize(weekdayDay(l.date))}</span>
					<span>
						{#if l.op === 'delete'}<s class="muted">{l.from}</s> {t('supprimée')}
						{:else if l.from && l.from !== l.to}<s class="muted">{l.from}</s><br />{l.to}
						{:else}{l.op === 'add' ? '+ ' : ''}{l.to}{/if}
					</span>
				</li>
			{/each}
			{#if p.total > p.lines.length}<li class="muted more">{tn(p.total - p.lines.length, 'et {n} autre changement', 'et {n} autres changements')}</li>{/if}
		</ul>{/if}
		<form method="post" action="?/accept" {@attach enhance()} class="choice">
			<input type="hidden" name="id" value={p.id} />
			<button class="btn yes">{t('Accepter')}</button>
			<button class="btn no" formaction="?/refuse">{t('Garder mon plan')}</button>
		</form>
	</section>
{/each}

<section class="card">
	<div class="head weeknav">
		<a class="icon" href="?semaine={addDays(week.start, -7)}" aria-label={t('Semaine précédente')}><Icon name="back" size={20} /></a>
		<div class="title">
			<h2>{week.goal ?? (index >= 0 ? t('Semaine {n}', { n: index + 1 }) : t('La semaine'))}</h2>
			<p class="small muted">{[week.goal && index >= 0 ? t('Semaine {n}', { n: index + 1 }) : '', t('{from} au {to}', { from: shortDate(week.start), to: shortDate(addDays(week.start, 6)) })].filter(Boolean).join(' · ')}{#if week.phase}<br />{week.phase}{/if}</p>
		</div>
		<a class="icon" href="?semaine={addDays(week.start, 7)}" aria-label={t('Semaine suivante')}><Icon name="next" size={20} /></a>
	</div>
	{#if week.planned_min}
		<div class="effort">
			<div class="meter"><span style:width="{Math.min(100, (100 * week.done_min) / week.planned_min)}%"></span></div>
			<p class="small muted" style="margin-top: 8px">{t('{done} sur {total}', { done: duration(week.done_min * 60), total: duration(week.planned_min * 60) })}{week.km ? `, ${num(week.km, 1)} km` : ''}{week.gain_m ? `, ${t('{n} m de D+', { n: num(week.gain_m) })}` : ''}</p>
		</div>
	{/if}
	{#if week.sessions.length || week.extra.length}
		<div class="days full-width">
			{#each days as d (d.date)}
				<div class={['day', { now: d.date === data.today }]}>
					<h3>{capitalize(weekdayDay(d.date))}</h3>
					{#each d.sessions as s (s.id)}<SessionRow session={s} today={data.today} instead={!!s.done && broken.has(d.date)} />{/each}
					{#each d.extra as a (a.id)}
						<a class="extra" href="/activite/{a.id}">
							<span class={['date', { strong: a.date === data.today }]}>{capitalize(weekdayDay(a.date))}</span>
							<span><span class="name">{a.name}</span><span class="small muted">{t('hors plan')}{broken.has(d.date) ? ` · ${t('repos prévu')}` : ''}</span></span>
							<span>{a.distance_m ? `${num(a.distance_m / 1000, 1)} km` : duration(a.duration_s)}</span>
						</a>
					{/each}
				</div>
			{/each}
		</div>
	{:else}<p class="muted full-width">{t('Aucune séance prévue cette semaine.')}</p>{/if}
	{#if week.start !== current}<a class="btn plain" href="/plan">{t('Revenir à cette semaine')}</a>{/if}
</section>

{#if data.report}<Review report={data.report} />{/if}

{#if data.weeks.length > 1}<div class="wide-only"><Season weeks={data.weeks} races={data.races} today={data.today} shown={week.start} /></div>{/if}

<style>
	.ask { display: flex; flex-direction: column; gap: 14px; }
	ul { list-style: none; padding: 0; display: flex; flex-direction: column; gap: 8px; font-size: 15px; }
	li { display: grid; grid-template-columns: 62px minmax(0, 1fr); gap: 12px; }
	li.more { display: block; }
	li.phase { grid-template-columns: minmax(0, 1fr) auto; }
	li.phase .muted { text-align: right; }
	.outline { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
	.outline .season { height: 90px; }
	.outline .season span { background: var(--rec); }
	.adapted { padding: 10px 12px; border-radius: 12px; background: var(--soft); font-size: 15px; }
	.choice { flex-direction: row; gap: 8px; }
	.choice .btn { flex: 1; padding-inline: 8px; }
	.yes { background: var(--ink); color: var(--card); }
	.no { background: var(--soft); color: var(--ink); font-weight: 550; }
	.weeknav { align-items: center; }
	.title { flex: 1; min-width: 0; text-align: center; }
	.icon { flex: none; width: 44px; height: 44px; margin: -8px; display: flex; align-items: center; justify-content: center; }

	h3 { display: none; }
	.day { display: contents; }
	/* Same columns as a planned session. */
	.extra { display: grid; grid-template-columns: 62px minmax(0, 1fr) auto; gap: 12px; align-items: center; min-height: 58px; padding: 8px 0; text-decoration: none; }
	.extra .date { white-space: nowrap; color: var(--muted); }
	.extra .date.strong { color: var(--ink); }
	.name { display: block; font-weight: 580; }
	.day > :global(a) { border-top: 1px solid var(--line); }
	.season { display: flex; height: 100px; }
	.season > * { flex: 1; display: flex; align-items: flex-end; justify-content: center; }
	.season span { width: 72%; max-width: 40px; border-radius: min(6px, 30%) min(6px, 30%) 2px 2px; background: color-mix(in srgb, var(--muted) 40%, var(--card)); }

	@media (min-width: 1000px) and (min-height: 500px) {
		.title { order: 1; margin-left: 8px; text-align: left; }
		.proposal { display: grid; grid-template: 'ask list' 1fr 'choice list' auto / minmax(0, 1fr) minmax(0, 1.2fr); gap: 18px 40px; }
		.proposal > ul, .outline { grid-area: list; align-self: center; }
		.choice { grid-area: choice; }
	}
	/* The week as a calendar, one column a day. */
	@media (min-width: 1180px) and (min-height: 500px) {
		.days { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 8px; }
		.day { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
		h3 { display: block; padding: 6px 10px; border-radius: 10px; font-size: 15px; font-weight: 550; color: var(--muted); }
		.now h3 { color: var(--effort); font-weight: 650; }
		.now > :global(a) { box-shadow: 0 0 0 2px var(--accent); }
		.day > :global(a) { flex: 1; display: flex; flex-direction: column; align-items: flex-start; justify-content: space-between; gap: 14px; min-height: 148px; padding: 12px; border: 0; border-radius: 14px; background: var(--soft); transition: box-shadow 0.15s; }
		.day > :global(a:hover) { box-shadow: 0 0 0 1.5px var(--field); }
		.day :global(.date) { display: none; }
	}
</style>
