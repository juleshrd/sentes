<script lang="ts">
	import { region, t, tn } from '#lib/i18n/index.js';
	import { onMount, tick } from 'svelte';
	import { refreshAll } from '$app/navigation';
	import { updated } from '$app/state';
	import { saveLaunch } from '#lib/launch.js';
	import { addDays, capitalize, daysBetween, longDate, shortDate, weekdayDay } from '#lib/dates.js';
	import { duration, exact, num, percent as withPercent } from '#lib/format.js';
	import { blockFigures, ISSUE_LABELS, typeLabel } from '#lib/labels.js';
	import Ask from '#lib/components/Ask.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import LinkRow from '#lib/components/LinkRow.svelte';
	import Ring from '#lib/components/Ring.svelte';
	import LevelBars from '#lib/components/rewards/LevelBars.svelte';
	import VersionLine from '#lib/components/VersionLine.svelte';
	import { unlock } from '#lib/components/rewards/audio.js';
	import Done from './Done.svelte';
	import Evening from './Evening.svelte';
	import Morning from './Morning.svelte';
	import { levelText, upcoming, type Reward } from '#lib/rewards.js';
	import type SessionEnd from '#lib/components/rewards/SessionEnd.svelte';

	let { data } = $props();
	let celebrating = $state<Reward | null>(null);
	// The celebration is the heaviest component of the screen: it loads when a reward
	// waits, not with the page. `unlock` stays here because iOS only resumes the audio
	// context inside the tap itself.
	let sessionEnd = $state<typeof SessionEnd | null>(null);
	const End = $derived(sessionEnd);
	$effect(() => {
		if (!data.reward || sessionEnd) return;
		let gone = false;
		void import('#lib/components/rewards/SessionEnd.svelte')
			.then((m) => { if (!gone) sessionEnd = m.default; })
			.catch(() => {});
		return () => { gone = true; };
	});
	const day = $derived(data.day);
	const week = $derived(data.week);
	const streak = $derived(data.streak);
	const levels = $derived(upcoming(data.skills));
	const lastSync = $derived(data.sync.at ? new Date(data.sync.at).toLocaleTimeString(region(), { hour: '2-digit', minute: '2-digit' }) : null);
	const status = $derived(streak?.days.find(d => d.date === data.date)?.status);
	const percent = $derived(week.planned_min ? Math.round((week.done_min / week.planned_min) * 100) : null);
	/** The session still to do comes first. */
	const training = $derived(data.sessions.filter((s) => s.type !== 'Repos'));
	const hero = $derived(training.find((s) => !s.done) ?? training[0] ?? data.sessions[0]);
	const others = $derived(data.sessions.filter((s) => s !== hero));
	const recap = $derived.by(() => {
		const { reward, latest } = data;
		if (!reward || !latest || data.moment !== 'done') return null;
		return (latest.sessionId ? reward.sessionId === latest.sessionId : reward.activityId === latest.activityId) ? reward : null;
	});
	const waiting = $derived(data.reward && !recap ? data.reward : null);
	const unrated = $derived(training.find((s) => s.done && s.rating === null));
	const open = async (reward: Reward) => {
		unlock();
		try {
			// Precached by the service worker: only a first visit offline can miss it.
			sessionEnd ??= (await import('#lib/components/rewards/SessionEnd.svelte')).default;
			celebrating = reward;
		} catch {}
	};
	const strip = $derived(Array.from({ length: 7 }, (_, i) => {
		const date = addDays(week.start, i);
		const sessions = week.sessions.filter((s) => s.date === date);
		const training = sessions.filter(s => s.type !== 'Repos');
		const done = training.length > 0 && training.every(s => s.done);
		return {
			date, done, planned: training.length > 0, label: sessions.map(s => s.title).join(', ') || t('Rien de prévu'),
			href: sessions.length === 1 ? `/seance/${sessions[0].id}` : '/plan'
		};
	}));
	const summary = $derived.by(() => {
		if (day?.brief) return day.brief;
		if (!day?.hrv || !day.hrv_low || !day.hrv_high) return null;
		const where = day.hrv < day.hrv_low ? t('sous ta plage habituelle') : day.hrv > day.hrv_high ? t('au-dessus de ta plage habituelle') : t('dans ta plage habituelle');
		return t('VFC de {hrv} ms cette nuit, {where}.', { hrv: day.hrv, where });
	});

	/** Beyond this, an older screen, with its date on it, is worth more than an empty one. */
	const PATIENCE_MS = 3000;
	/** Opened from the phone's own copy: what it says may be hours old, so it shows once refreshed. */
	onMount(() => {
		const { dataset } = document.documentElement;
		if (dataset.saved === undefined) return saveLaunch(false);
		const show = () => { delete dataset.saved; };
		let gone = false;
		const timer = setTimeout(show, PATIENCE_MS);
		void refreshAll().then(tick).then(() => {
			if (gone) return;
			show();
			saveLaunch(true);
		}).catch(() => {
			// Just after an update, this copy may not understand the new server. Otherwise it goes on, and the next launch is new.
			if (updated.current) location.reload();
			else show();
		});
		return () => { gone = true; clearTimeout(timer); show(); };
	});

	// Resume polling even if the watch started syncing after the app came back into view.
	const syncing = $derived(data.sync.syncing);
	$effect(() => {
		if (!syncing || celebrating) return;
		let left = 20;
		let timer = setTimeout(poll, 3000);
		async function poll() {
			if (document.visibilityState === 'visible') await refreshAll();
			if (--left > 0) timer = setTimeout(poll, 3000);
		}
		return () => { left = 0; clearTimeout(timer); };
	});
</script>

<svelte:head><title>{t('Aujourd’hui')} · Sentes</title></svelte:head>
<svelte:document onvisibilitychange={() => { if (!document.hidden && !celebrating) void refreshAll(); }} />

<header>
	<div><h1>{t('Aujourd’hui')}</h1><p class="muted">{capitalize(longDate(data.date))}</p></div>
	{#if data.sync.connected}
		<a href="/reglages#garmin" class={['sync small', { error: data.sync.error }]}>
			{#if syncing}{t('Synchronisation…')}
			{:else if data.sync.error}{t('Vérifier {name}', { name: data.sync.name! })}
			{:else if lastSync}<Icon name="check" size={16} /> <span class="brand">{data.sync.name}</span> {lastSync}
			{:else}{data.sync.name}{/if}
		</a>
	{/if}
	<a class="gear" href="/reglages" aria-label={t('Réglages')}><Icon name="settings" size={21} /></a>
</header>

{#if data.sync.error === 'key'}<a class="error" href="/reglages#garmin">{data.sync.brand === 'coros' ? t('COROS refuse l’accès. Reconnecte-toi dans les réglages.') : t('Garmin refuse ta clé. Mets-la à jour dans les réglages.')}</a>{/if}
{#if data.version}<VersionLine news={data.version} />{/if}
{#if celebrating && End}<End reward={celebrating} onclose={() => (celebrating = null)} />{/if}

{#snippet attention()}
	{#if data.proposals || waiting || data.issues.length}
		<section class="card" style="--o: {data.moment === 'day' ? 0 : 2}">
			<h2>{t('À voir')}</h2>
			<div class="rows lines">
				{#if data.proposals}<LinkRow href="/plan" icon="plan" tone="effort" title={t('Ton assistant propose de modifier le plan')} sub={t('À accepter ou à refuser')} />{/if}
				{#if waiting}
					{const r = $derived(waiting)}
					<LinkRow onclick={() => open(r)} icon={r.raceReplay ? 'flag' : 'layers'} tone="rec" title={r.raceReplay ? t('Revivre ma course') : t('Découvrir mon bilan')} sub="{shortDate(r.date)} · {r.title}{r.km ? ` · ${num(r.km, 1)} km` : ''}" />
				{/if}
				{#each data.issues as issue (issue.id)}
					{const last = $derived(issue.log.at(-1))}
					<LinkRow href="/forme#suivi" icon="form" tone="effort" title={issue.label} value={last?.severity != null ? `${exact(last.severity)}/10` : undefined}
						sub={[t('{kind}, jour {n}', { kind: t(ISSUE_LABELS[issue.kind]), n: daysBetween(issue.start, data.date) + 1 }), last?.note].filter(Boolean).join('. ')} />
				{/each}
			</div>
		</section>
	{/if}
{/snippet}
{#snippet weekCard()}
	{#if streak || week.sessions.length || week.km}
		<section class="card week" style="--o: 2">
			<a class="streak" href="/course#paliers">
				{#if data.skills.length}<LevelBars skills={data.skills} />{/if}
				<span>
					<strong>{streak ? tn(streak.count, '{n} jour de série', '{n} jours de série') : t('Cette semaine')}</strong>
					{#if streak}<span class="small muted">{status === 'paused' ? t('Série en pause') : status === 'rest' ? t('Le repos compte aussi') : t('Prochain cap à {n} jours', { n: streak.next })}</span>{/if}
					{#if levels.length}<span class="small muted">{t('Prochain palier : {level}, {day}', { level: levelText(levels[0]), day: levels[0].date === data.date ? t('aujourd’hui') : weekdayDay(levels[0].date) })}</span>{/if}
				</span>
				<Icon name="next" size={19} />
			</a>
			<div class="weekdays">
				{#each strip as d (d.date)}
					<a href={d.href} title={d.label} aria-current={d.date === data.date ? 'date' : undefined}
						aria-label="{longDate(d.date)}, {d.label}{d.done ? `, ${t('terminé')}` : ''}" class={{ done: d.done, planned: d.planned }}>
						{capitalize(weekdayDay(d.date).slice(0, 3))}
						<span>{#if d.done}<Icon name="check" size={18} />{:else}{Number(d.date.slice(-2))}{/if}</span>
					</a>
				{/each}
			</div>
			{#if week.km}<p class="small muted total">{t('Cette semaine')} · {num(week.km, 1)} km · {t('{n} m D+', { n: num(week.gain_m) })}</p>{/if}
		</section>
	{/if}
{/snippet}
{#snippet tell()}
	{#if unrated}<Ask label={t('Raconte ta séance')} text={t('J’ai fini ma séance « {title} ». Pose-moi tes questions, puis note mon ressenti dans Sentes.', { title: unrated.title })} />{/if}
{/snippet}

{#if data.moment === 'morning' && data.hasPlan}
	<Morning {data} session={hero} {attention} />
{:else if data.moment === 'done' && data.latest}
	<Done {data} latest={data.latest} reward={recap} {open} {tell} {weekCard} {attention} />
{:else if data.moment === 'evening' && data.hasPlan}
	<Evening {data} {tell} {attention} />
{:else}
	<div class="cols">
		<div class="col">
			{#if hero}
				{const s = $derived(hero)}
				<section class="hero landscape session">
					<p>{[t('Au programme'), s.type === 'Repos' ? '' : typeLabel(s.type), s.planned_min ? duration(s.planned_min * 60) : ''].filter(Boolean).join(' · ')}</p>
					<h2>{s.title}</h2>
					{#if s.blocks.length > 1}
						<ul>
							{#each s.blocks.slice(0, 4) as b, i (i)}<li><span>{b.label}</span><span>{blockFigures(b)}</span></li>{/each}
							{#if s.blocks.length > 4}<li class="muted">{tn(s.blocks.length - 4, 'et {n} autre bloc', 'et {n} autres blocs')}</li>{/if}
						</ul>
					{:else if s.detail}<p class="detail">{s.detail}</p>{/if}
					{#if s.planned_gh}<p>{t('{n} g/h de glucides', { n: s.planned_gh })}</p>{/if}
					{#if !s.done && data.stakes[s.id]}<p class="stake">{data.stakes[s.id]}</p>{/if}
					{#if s.type !== 'Repos'}<a class="btn" href="/seance/{s.id}">{t('Préparer ma séance')}</a>{/if}
				</section>
			{:else if data.hasPlan}
				<section class="hero landscape"><h2>{t('Rien de prévu aujourd’hui')}</h2><a class="btn" href="/plan">{t('Consulter le plan')}</a></section>
			{:else}
				<section class="hero landscape">
					<h2>{t('Ton plan commence par un message')}</h2>
					<p>{t('Parle de tes objectifs à ton assistant. Il te proposera un plan dans Sentes.')}</p>
					<a class="btn" href="/accueil?etape={data.assistants ? 3 : 2}">{data.assistants ? t('Voir le message') : t('Connecter un assistant')}</a>
				</section>
			{/if}
			{@render tell()}
			{#if others.length || data.extra.length}
				<section class="card">
					<h2>{t('Aussi aujourd’hui')}</h2>
					<div class="rows lines">
						{#each others as s (s.id)}<LinkRow href="/seance/{s.id}" title={s.title} sub={[typeLabel(s.type), s.done ? t('terminé') : ''].filter(Boolean).join(' · ')} value={s.done && s.km ? `${num(s.km, 1)} km` : s.planned_min ? duration(s.planned_min * 60) : undefined} />{/each}
						{#each data.extra as a (a.id)}<LinkRow href="/activite/{a.id}" title={a.name} sub={t('hors plan')} value={duration(a.duration_s)} />{/each}
					</div>
				</section>
			{/if}
			{#if day || data.recovery || week.planned_min}
				<section class="card metrics" style="--o: 1">
					<div class="rings">
						<a href="/forme/recuperation"><Ring value={data.recovery?.score ?? null} label={t('Récup.')} sub={data.recovery?.label ?? t('En attente')} tone="rec" /></a>
						<a href="/forme/sommeil"><Ring value={day?.sleep_score ?? null} label={t('Sommeil')} sub={day?.sleep_s ? duration(day.sleep_s) : t('En attente')} tone="sleep" /></a>
						<a href="/plan"><Ring value={percent} unit={withPercent('')} label={t('Semaine')} sub={percent === null ? t('Sans cible') : `${duration(week.done_min * 60)} / ${duration(week.planned_min * 60)}`} tone="effort" /></a>
					</div>
					{#if summary}<p class="summary">{summary}</p>{/if}
				</section>
			{/if}
			{#if data.coach}
				<a class="card coach" style="--o: 3" href="/seance/{data.coach.id}">
					<div class="head"><h2>{t('Le mot du coach')}</h2><span>{shortDate(data.coach.date)} · {data.coach.title}</span></div>
					<p>{data.coach.coach}</p>
				</a>
			{/if}
		</div>
		<div class="col">
			{@render attention()}
			{@render weekCard()}
		</div>
	</div>
{/if}
<div class="frame" aria-hidden="true"><div class="card"></div><div class="card"></div><div class="card"></div></div>

<style>
	/* The app just opened from its saved copy: only what is always true shows, until today's data is in. */
	.frame { display: none; gap: 12px; }
	.frame .card { min-height: 150px; }
	.frame .card:first-child { min-height: 240px; }
	:global([data-saved]) header :is(p, .sync) { visibility: hidden; }
	:global([data-saved] main > :not(header, .frame)) { display: none; }
	:global([data-saved]) .frame { display: grid; }
	@media (min-width: 1000px) and (min-height: 500px) {
		.frame { grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr); gap: 16px; }
	}
	a { text-decoration: none; }
	header { display: flex; align-items: center; gap: 6px; padding: 0 2px 6px; }
	header > div { flex: 1; min-width: 0; }
	header p { margin-top: 3px; }
	.sync { display: flex; align-items: center; gap: 4px; min-height: 44px; color: var(--muted); white-space: nowrap; }
	.sync.error { color: var(--effort); }
	.sync :global(svg) { color: var(--rec); }
	.gear { display: grid; place-items: center; width: 44px; height: 44px; margin-right: -10px; border-radius: 11px; color: var(--muted); }
	@media (max-width: 379px) { .sync .brand { display: none; } }
	ul { padding: 0; list-style: none; }
	li { display: flex; justify-content: space-between; gap: 16px; padding: 7px 0; border-top: 1px solid light-dark(#1729361c, #ffffff24); }
	li :last-child { text-align: right; }
	.detail { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; line-clamp: 3; overflow: hidden; }
	.stake { font-weight: 640; }
	.rings { display: flex; gap: 6px; }
	.rings a { flex: 1; min-width: 0; }
	.summary { padding-top: 13px; border-top: 1px solid var(--line); }
	.streak { display: flex; align-items: center; gap: 14px; }
	.streak > :global(svg) { flex: none; margin-right: -5px; color: var(--muted); }
	.streak > :nth-last-child(2) { flex: 1; min-width: 0; }
	.streak strong { display: block; font-size: 17px; font-weight: 620; letter-spacing: -0.025em; }
	.streak .small { display: block; }
	.weekdays { display: grid; grid-template-columns: repeat(7, 1fr); margin: 0 -8px; }
	.weekdays a { display: grid; justify-items: center; gap: 5px; padding: 4px 0; font-size: 13px; color: var(--muted); border-radius: 9px; }
	.weekdays span { width: 32px; height: 32px; display: grid; place-items: center; font-size: 15px; font-weight: 550; border-radius: 50%; }
	.planned span { background: var(--soft); color: var(--ink); }
	.done span { background: var(--rec-soft); color: var(--rec); }
	[aria-current] span { box-shadow: 0 0 0 2px var(--accent); }
	.total { text-align: center; }
	@media (max-width: 369px) { .metrics { padding: 14px 10px; } }
	@media (hover: hover) {
		.weekdays a:hover, .rings a:hover { background: var(--bg); border-radius: 10px; }
		.streak:hover strong { color: var(--effort); }
	}
	@media (min-width: 760px) and (min-height: 500px) { .gear { display: none; } }
</style>
