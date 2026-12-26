<script lang="ts">
	import { t, tn } from '#lib/i18n/index.js';
	import { refreshAll } from '$app/navigation';
	import { addDays, capitalize, longDate, weekdayDay } from '#lib/dates.js';
	import { duration, num } from '#lib/format.js';
	import { countdown } from '#lib/labels-base.js';
	import { levelText, SKILL_LABELS, upcoming, type DayStatus, type Reward } from '#lib/rewards.js';
	import Icon from '#lib/components/Icon.svelte';
	import Counter from './Counter.svelte';
	import Levels from './Levels.svelte';
	import { unlock } from './audio.js';
	import { chime, fanfare, knock, setSoundEnabled, soundEnabled } from './sound.js';

	let { reward, onclose }: { reward: Reward; onclose: () => void } = $props();
	let dialog: HTMLDialogElement;
	let progress = $state(false);
	let sound = $state(soundEnabled());
	let replay = $state(0);
	let reduced = $state(false);
	/** The levels this session passed are claimed by holding the button. */
	let claimed = $state(false);
	let claim = $state(0);
	let holding = false;
	let shown = $state(0);
	const streak = $derived(reward.streak);
	const race = $derived(reward.raceReplay);
	const won = $derived(reward.skills.flatMap((s) => s.levels.filter((l) => l.fresh)));
	/** What the coming week can bring: the reason to go out again. */
	const ahead = $derived(upcoming(reward.skills).filter((l) => l.date <= addDays(reward.date, 7)));
	const waiting = $derived(progress && won.length > 0 && !claimed);
	const highlights = $derived(race?.highlights.length ? race.highlights :
		reward.facts.map(f => ({ label: f.title, value: f.value, detail: f.detail })));
	const profile = $derived.by(() => {
		const alt = reward.profile;
		if (!alt || alt.length < 2) return null;
		const min = Math.min(...alt);
		const range = Math.max(...alt) - min || 1;
		return alt.map((h, i) => `${(i * 400 / (alt.length - 1)).toFixed(1)} ${(78 - (h - min) * 70 / range).toFixed(1)}`).join('L');
	});
	const LABELS: Record<DayStatus, string> = {
		done: t('séance faite'), rest: t('repos prévu'), paused: t('pause'), joker: t('joker'), missed: t('manquée'), pending: t('à faire')
	};

	$effect(() => {
		const motion = matchMedia('(prefers-reduced-motion: reduce)');
		const update = () => { reduced = motion.matches; };
		update();
		motion.addEventListener('change', update);
		dialog.showModal();
		return () => { motion.removeEventListener('change', update); dialog.close(); };
	});

	$effect(() => {
		if (progress) return;
		const timer = setTimeout(() => chime(0), 350);
		return () => clearTimeout(timer);
	});

	$effect(() => {
		if (!progress || waiting || !(won.length || reward.week.complete || streak?.milestone)) return;
		const timer = setTimeout(fanfare, 250);
		return () => clearTimeout(timer);
	});

	// Then the levels of the week ahead light up, one after the other.
	$effect(() => {
		if (!progress || waiting || !ahead.length) return;
		const timers = ahead.map((_, i) => setTimeout(() => { shown = i + 1; chime(i); }, reduced ? 0 : (won.length ? 1500 : 1000) + i * 420));
		return () => timers.forEach(clearTimeout);
	});

	function close() {
		const body = JSON.stringify({ key: reward.key, kinds: race?.highlights.length ? [] : reward.facts.map(f => f.kind) });
		// If offline the recap is simply offered again.
		fetch('/recompense', { method: 'POST', body, keepalive: true }).then(r => { if (r.ok) return refreshAll(); }, () => undefined);
		dialog.close();
		onclose();
	}

	function advance() {
		if (progress || !streak && !reward.skills.length) return close();
		progress = true;
		dialog.scrollTop = 0;
	}

	const HOLD_MS = 900;
	function hold() {
		if (holding || !waiting) return;
		holding = true;
		let last = performance.now();
		let ticks = 0;
		const step = (now: number) => {
			// Released too early, it goes back down.
			claim = Math.max(0, claim + ((now - last) / HOLD_MS) * (holding ? 1 : -2));
			last = now;
			if (holding && ++ticks % 9 === 0) chime(Math.floor(claim * 5));
			if (claim >= 1) return pass();
			if (holding || claim > 0) requestAnimationFrame(step);
		};
		requestAnimationFrame(step);
	}
	function pass() {
		holding = false;
		if (claimed) return;
		claimed = true;
		knock();
		if (!reduced) navigator.vibrate?.(18);
	}
	const press = (event: KeyboardEvent) => {
		if (event.key !== 'Enter' && event.key !== ' ') return;
		event.preventDefault();
		if (!event.repeat) pass();
	};

	function toggleSound() {
		sound = !sound;
		setSoundEnabled(sound);
		if (sound) unlock();
	}
</script>

<dialog bind:this={dialog} aria-label={t('Bilan de séance')} oncancel={(event) => { event.preventDefault(); close(); }}>
	<div class="frame">
		<header>
			<button type="button" aria-pressed={sound} onclick={toggleSound}>{sound ? t('Son activé') : t('Son coupé')}</button>
			{#if streak || reward.skills.length}<span>{progress ? '2' : '1'} / 2</span>{/if}
			<button type="button" onclick={close}>{t('Fermer')}</button>
		</header>
		<div aria-live="polite">
			{#if !progress}
				<section class="recap">
					<div class="half">
						<div class="hero">
							<p>{capitalize(longDate(reward.date))}{!reward.type ? ` · ${t('Hors plan')}` : ''}</p>
							<h2>{reward.title}</h2>
							{#if race?.path}
								<button type="button" class="route" disabled={reduced} aria-label={t(reduced ? 'Tracé de {name}' : 'Rejouer le tracé de {name}', { name: reward.title })} onclick={() => replay++}>
									{#key replay}
										<svg viewBox="0 0 160 110" aria-hidden="true">
											<path d={race.path} opacity=".18" />
											<path d={race.path} class="ink" pathLength="1" />
											{#if race.summit}
												<path class="summit" transform="translate({race.summit[0]} {race.summit[1]})" d="M-4 0 0-7 4 0Z" />
											{/if}
											{#if race.finish}<circle cx={race.finish[0]} cy={race.finish[1]} r="3" />{/if}
										</svg>
									{/key}
									<span>{t('Rejouer')}</span>
								</button>
							{/if}
							<dl>
								{#if reward.km}<div><dt>{t('Distance')}</dt><dd><Counter value={reward.km} decimals={reward.km < 10 ? 2 : 1} duration={700} /> <small>km</small></dd></div>{/if}
								{#if reward.minutes}<div><dt>{t('Durée')}</dt><dd>{duration(reward.minutes * 60)}</dd></div>{/if}
								{#if reward.gain_m}<div><dt>{t('Dénivelé')}</dt><dd>+{num(reward.gain_m)} <small>m</small></dd></div>
								{:else if reward.hr}<div><dt>{t('FC moyenne')}</dt><dd>{num(reward.hr)} <small>bpm</small></dd></div>{/if}
							</dl>
							{#if profile && !race?.path}
								<svg class="profile" viewBox="0 0 400 94" preserveAspectRatio="none" role="img" aria-label={t('Profil de dénivelé')}>
									<path d="M0 94L{profile}L400 94Z" fill="#436d73" />
									<path class="ink" d="M{profile}" pathLength="1" />
								</svg>
							{/if}
						</div>
						{#if reward.activityId}<a class="btn plain" href="/activite/{reward.activityId}/partage"><Icon name="share" size={19} />{t('Partager en story')}</a>{/if}
						{#if reward.coach}
							<aside><h3>{t('Le mot du coach')}</h3><p>{reward.coach}</p></aside>
						{/if}
					</div>
					<div class="half">
						<h3>{race?.highlights.length ? t('Les moments forts') : t('Ce que tu as accompli')}</h3>
						<ul class="card">
							{#each highlights as fact, i (i)}
								<li style:--i={i}>
									<strong>{fact.value}</strong>
									<div><h4>{fact.label}</h4><p>{fact.detail}</p></div>
								</li>
							{/each}
						</ul>
						{#if reward.tip}<p class="muted">{reward.tip}</p>{/if}
						{#if !reward.coach && !reward.rated}
							<aside>
								<h3>{t('Avec ton assistant')}</h3>
								<p>{race ? t('Raconte-lui le passage qui t’a marqué et comment tu as vécu l’arrivée.') : t('Dis-lui comment tu t’es senti et quelle note tu donnerais à cette séance.')} {t('Son débrief apparaîtra ici.')}</p>
							</aside>
						{/if}
					</div>
				</section>
			{:else}
				<section class={['progress', { split: reward.skills.length && (streak || ahead.length) }]}>
					{#if reward.skills.length}
						<div class="half">
							<div class="caption" aria-live="polite">
								<h2>{waiting ? tn(won.length, 'Palier atteint', '{n} paliers atteints') : won.length ? tn(won.length, 'Palier validé', '{n} paliers validés') : reward.week.complete ? t('Semaine complète') : t('Un pas de plus')}</h2>
								<p>{won.length ? won.map(levelText).join(', ') : t('{done} sur {total} séances cette semaine.', { done: reward.week.done, total: reward.week.target })}{#if reward.race && reward.race.in_days > 0}<br />{reward.race.name} · {countdown(reward.race.in_days)}{/if}</p>
							</div>
							<div class="ladder"><Levels skills={reward.skills} before={reward.before} {claimed} {claim} lit={ahead.slice(0, shown).map((l) => l.skill)} /></div>
						</div>
					{/if}
					<div class="half">
						{#if ahead.length && !waiting}
							<div class="card ahead">
								<h3>{t('À ta portée cette semaine')}</h3>
								<ul>
									{#each ahead as l, i (l.skill)}
										<li class={{ shown: i < shown }}><span>{t(SKILL_LABELS[l.skill])}</span><strong>{levelText(l)}</strong><span>{capitalize(weekdayDay(l.date))}</span></li>
									{/each}
								</ul>
							</div>
						{/if}
						{#if won.length && !waiting}<a class="btn plain" href="/paliers/{reward.week.start}"><Icon name="share" size={19} />{t('Partager mes paliers')}</a>{/if}
						{#if streak}
							<div class="card">
								<h3><strong><Counter value={streak.count} duration={420} /></strong> {tn(streak.count, 'jour de série', 'jours de série')}</h3>
								<ol>
									{#each streak.days as { date, status } (date)}
										<li>{capitalize(weekdayDay(date).slice(0, 3))}<span class={status} role="img" aria-label={LABELS[status]}></span></li>
									{/each}
								</ol>
								<p>{streak.milestone ? `${t('Cap franchi !')} ` : ''}{t('Prochain cap à {n} jours. Le repos prévu compte aussi.', { n: streak.next })}</p>
								{#if streak.jokers}<p>{tn(streak.jokers, '{n} joker ce mois-ci.', '{n} jokers ce mois-ci.')}</p>{/if}
							</div>
						{/if}
					</div>
				</section>
			{/if}
		</div>
		<footer>
			{#if waiting}
				<button type="button" class="btn hold" style:--claim={claim} onpointerdown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); hold(); }}
					onpointerup={() => (holding = false)} onpointercancel={() => (holding = false)} onkeydown={press}
					onclick={(e) => { if (e.detail === 0 || reduced) pass(); }} oncontextmenu={(e) => e.preventDefault()}>
					<span>{reduced ? t('Valider') : t('Maintiens pour valider')}</span>
				</button>
			{:else}
				<button type="button" class="btn" onclick={advance}>
					{progress ? t('Terminer') : won.length ? tn(won.length, 'Valider mon palier', 'Valider mes paliers') : reward.skills.length ? t('Voir mes paliers') : streak ? t('Voir ma série') : t('Terminer')}
				</button>
			{/if}
		</footer>
	</div>
</dialog>

<style>
	dialog {
		width: 100%; max-width: 520px; max-height: 100dvh; margin: auto; padding: 0;
		border: none; background: var(--bg); color: var(--ink); overscroll-behavior: contain;
	}
	dialog::backdrop { background: #10191e80; }
	.frame { display: flex; flex-direction: column; padding: env(safe-area-inset-top) 18px 0; min-height: 100dvh; }
	@media (min-width: 550px) {
		dialog { max-height: 92dvh; border-radius: 22px; }
		.frame { min-height: min(680px, 92dvh); padding-inline: 24px; }
	}
	/* On a phone the halves melt into one column. */
	.half { display: contents; }
	@media (min-width: 1000px) and (min-height: 500px) {
		dialog { max-width: 960px; }
		.frame { min-height: min(620px, 92dvh); padding-inline: 32px; }
		.recap, .split { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 28px; align-items: start; }
		.half { display: grid; gap: 14px; }
		/* Room for the week ahead, so that claiming a level moves nothing. */
		.split { min-height: 570px; }
		.progress:not(.split) { max-width: 460px; margin-inline: auto; }
		footer .btn { max-width: 420px; margin-inline: auto; }
	}
	header { display: flex; align-items: center; justify-content: space-between; margin: 4px -10px; font-size: 13px; color: var(--muted); }
	header button { cursor: pointer; border: 0; min-height: 44px; padding: 0 10px; background: none; font: inherit; color: var(--ink); }
	section { display: grid; gap: 14px; padding-bottom: 12px; }
	.hero { color: #fff; background: #193644; padding: 20px; border-radius: 16px; overflow: hidden; }
	/* The heroes of the app leave room for the ridges, not this one. */
	.hero > * { max-width: none; }
	.hero p { color: #c3d6df; font-size: 13px; margin-bottom: 4px; }
	h2 { font-size: 26px; line-height: 1.18; font-weight: 630; letter-spacing: -0.035em; }
	h3, h4 { margin: 0; font-size: 17px; font-weight: 620; letter-spacing: -0.025em; }
	h4 { font-size: 15px; }
	.recap h3 { margin-top: 6px; }
	.route { position: relative; display: block; cursor: pointer; margin: 12px auto; padding: 0; width: 100%; height: clamp(110px, 20dvh, 204px); background: transparent; color: #fff; border: 0; }
	.route:disabled { cursor: default; }
	.route svg { width: 100%; height: 100%; }
	.route span { position: absolute; right: 0; bottom: 0; font: 12px 'Inter Variable', sans-serif; text-decoration: underline; text-underline-offset: 3px; }
	.route .summit, .route circle { fill: #fff; stroke: #193644; stroke-width: 1; animation: appear 180ms 1.4s backwards; }
	.route .summit { fill: #a7f4d5; animation-delay: 850ms; }
	@keyframes appear { from { opacity: 0; } }
	.route path, .ink { fill: none; stroke: #ffa46e; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
	.ink { stroke-dasharray: 1; animation: draw 1.45s ease-out; }
	.profile { width: calc(100% + 40px); max-width: none; height: 74px; margin: 16px -20px -20px; }
	.profile .ink { stroke: #b6efda; vector-effect: non-scaling-stroke; }
	dl { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-top: 20px; }
	dl div { display: flex; flex-direction: column-reverse; }
	dt { color: #c3d6df; font-size: 12px; }
	dd { font-size: clamp(18px, 5vw, 23px); font-weight: 620; letter-spacing: -0.035em; white-space: nowrap; }
	small { font-size: 14px; }
	aside, .recap .half > p { padding: 4px; font-size: 14px; }
	aside p { margin-top: 5px; }
	ul, ol { list-style: none; }
	ul.card { gap: 0; padding: 0 clamp(16px, 4.6vw, 20px); }
	ul li { display: grid; overflow-wrap: anywhere; align-items: center; gap: 3px 14px; padding-block: 14px; animation: rise 340ms calc(130ms + var(--i) * 100ms) backwards; }
	ul li + li { border-top: 1px solid var(--line); }
	ul li strong { color: var(--rec); font-size: 22px; font-weight: 640; letter-spacing: -0.035em; }
	ul li:first-child strong { font-size: 30px; }
	li p, .progress p { color: var(--muted); font-size: 14px; }
	@media (min-width: 380px) {
		ul.card li:not(:first-child) { grid-template-columns: minmax(0, 1fr) minmax(0, 1.75fr); }
	}
	.progress { text-align: center; }
	.caption { margin-top: 6px; }
	.caption p { margin-top: 4px; }
	.ladder { height: clamp(290px, 44dvh, 380px); }
	.ahead ul { padding: 0; }
	.ahead li { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr) 58px; align-items: baseline; gap: 10px; padding-block: 9px; text-align: left; font-size: 15px; opacity: 0; transform: translateX(-10px); transition: opacity 260ms, transform 260ms; animation: none; }
	.ahead li.shown { opacity: 1; transform: none; }
	.ahead li span { color: var(--muted); }
	.ahead li span:last-child { text-align: right; }
	.ahead li strong, .ahead li:first-child strong { font-size: 17px; letter-spacing: -0.025em; color: var(--effort); }
	.hold { position: relative; overflow: hidden; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
	.hold::before { content: ''; position: absolute; inset: 0; background: var(--rec); transform: scaleX(var(--claim)); transform-origin: left; }
	.hold span { position: relative; }
	.progress .card { gap: 8px; }
	.progress strong { font-size: 30px; color: var(--effort); letter-spacing: -0.045em; }
	ol { padding: 0; display: flex; justify-content: space-evenly; gap: 4px; margin-bottom: 4px; }
	ol li { display: grid; justify-items: center; gap: 5px; font-size: 12px; color: var(--muted); }
	ol span { width: 25px; height: 25px; border-radius: 50%; border: 2px solid var(--line); }
	.done { background: var(--effort); border-color: var(--effort); }
	.rest { border-color: var(--effort); background: var(--effort-soft); }
	.paused { border-style: dashed; }
	.joker { border-color: var(--ink); background: radial-gradient(circle, var(--ink) 0 4px, transparent 5px); }
	footer { position: sticky; box-shadow: 0 -12px 10px -6px var(--bg); bottom: 0; margin-top: auto; padding: 10px 0 max(env(safe-area-inset-bottom), 16px); background: var(--bg); }
	.btn { width: 100%; }
	@keyframes rise { from { opacity: 0; transform: translateY(8px); } }
	@keyframes draw { from { stroke-dashoffset: 1; } }
	@media (prefers-reduced-motion: reduce) {
		.ink, ul li, .route .summit, .route circle { animation: none; }
		.route span { display: none; }
		.ahead li { transition: none; }
	}
</style>
