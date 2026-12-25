<script lang="ts">
	import { t, tn } from '#lib/i18n/index.js';
	import { refreshAll } from '$app/navigation';
	import { capitalize, longDate, weekdayDay } from '#lib/dates.js';
	import { duration, num } from '#lib/format.js';
	import { countdown } from '#lib/labels.js';
	import type { DayStatus, Reward } from '#lib/rewards.js';
	import Icon from '#lib/components/Icon.svelte';
	import Cairn from './Cairn.svelte';
	import Counter from './Counter.svelte';
	import RacePath from './RacePath.svelte';
	import { unlock } from './audio.js';
	import { chime, fanfare, knock, setSoundEnabled, soundEnabled } from './sound.js';

	const FALL_MS = 460;
	let { reward, onclose }: { reward: Reward; onclose: () => void } = $props();
	let dialog: HTMLDialogElement;
	let progress = $state(false);
	let sound = $state(soundEnabled());
	let replay = $state(0);
	let reduced = $state(false);
	let landed = $state(false);
	const streak = $derived(reward.streak);
	const race = $derived(reward.raceReplay);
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
		if (!progress || !reward.stone || landed) return;
		const timer = setTimeout(land, reduced ? 0 : 350 + FALL_MS);
		return () => clearTimeout(timer);
	});

	$effect(() => {
		if (progress) return;
		const timer = setTimeout(() => chime(0), 350);
		return () => clearTimeout(timer);
	});

	$effect(() => {
		if (!progress || (reward.stone && !landed) || !(reward.completed || streak?.milestone)) return;
		const timer = setTimeout(fanfare, 400);
		return () => clearTimeout(timer);
	});

	function close() {
		const body = JSON.stringify({ key: reward.key, kinds: race?.highlights.length ? [] : reward.facts.map(f => f.kind) });
		// If offline the recap is simply offered again.
		fetch('/recompense', { method: 'POST', body, keepalive: true }).then(r => { if (r.ok) return refreshAll(); }, () => undefined);
		dialog.close();
		onclose();
	}

	function advance() {
		if (progress || !streak && !reward.stone) return close();
		progress = true;
		dialog.scrollTop = 0;
	}

	function land() {
		landed = true;
		knock(reward.stone?.size);
		if (!reduced) navigator.vibrate?.(18);
	}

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
			{#if streak}<span>{progress ? '2' : '1'} / 2</span>{/if}
			<button type="button" onclick={close}>{t('Fermer')}</button>
		</header>
		<div aria-live="polite">
			{#if !progress}
				<section class="recap">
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
				</section>
			{:else}
				<section class="progress">
					{#if reward.stone}
						<div class="pile"><Cairn cairn={reward.cairn} drop {landed} /></div>
						<div class={{ caption: true, landed }}>
							<h2>{reward.completed ? t('Cairn débloqué') : t('Une pierre de plus')}</h2>
							<p>{reward.completed ? t('Cette semaine rejoint ta collection dans Course.') : t('{done} sur {total} séances cette semaine.', { done: reward.cairn.stones.length, total: reward.cairn.target })}</p>
							<a class="btn plain" href="/cairn/{reward.cairn.start}"><Icon name="share" size={19} />{t('Partager mon cairn')}</a>
						</div>
					{/if}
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
						{#if reward.path.race && reward.path.weeks.length && reward.path.race.in_days > 0}
							<div class="card">
								<div class="head"><h3>{reward.path.race.name}</h3><span>{countdown(reward.path.race.in_days)}</span></div>
								<RacePath path={reward.path} />
							</div>
						{/if}
					{/if}
				</section>
			{/if}
		</div>
		<footer>
			<button type="button" class="btn" onclick={advance}>
				{progress ? t('Terminer') : reward.stone ? t('Poser ma pierre') : streak ? t('Voir ma série') : t('Terminer')}
			</button>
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
	header { display: flex; align-items: center; justify-content: space-between; margin: 4px -10px; font-size: 13px; color: var(--muted); }
	header button { cursor: pointer; border: 0; min-height: 44px; padding: 0 10px; background: none; font: inherit; color: var(--ink); }
	section { display: grid; gap: 14px; padding-bottom: 12px; }
	.hero { color: #fff; background: #193644; padding: 20px; border-radius: 16px; overflow: hidden; }
	.hero p { color: #c3d6df; font-size: 13px; margin-bottom: 4px; }
	h2 { font-size: 26px; line-height: 1.18; font-weight: 630; letter-spacing: -0.035em; }
	h3, h4 { margin: 0; font-size: 17px; font-weight: 620; letter-spacing: -0.025em; }
	h4 { font-size: 15px; }
	.recap > h3 { margin-top: 6px; }
	.route { position: relative; display: block; cursor: pointer; margin: 12px auto; padding: 0; width: 100%; height: clamp(110px, 20dvh, 204px); background: transparent; color: #fff; border: 0; }
	.route:disabled { cursor: default; }
	.route svg { width: 100%; height: 100%; }
	.route span { position: absolute; right: 0; bottom: 0; font: 12px 'Inter Variable', sans-serif; text-decoration: underline; text-underline-offset: 3px; }
	.route .summit, .route circle { fill: #fff; stroke: #193644; stroke-width: 1; animation: appear 180ms 1.4s backwards; }
	.route .summit { fill: #a7f4d5; animation-delay: 850ms; }
	@keyframes appear { from { opacity: 0; } }
	.route path, .ink { fill: none; stroke: #ffa46e; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
	.ink { stroke-dasharray: 1; animation: draw 1.45s ease-out; }
	.profile { width: calc(100% + 40px); height: 74px; margin: 16px -20px -20px; }
	.profile .ink { stroke: #b6efda; vector-effect: non-scaling-stroke; }
	dl { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-top: 20px; }
	dl div { display: flex; flex-direction: column-reverse; }
	dt { color: #c3d6df; font-size: 12px; }
	dd { font-size: clamp(18px, 5vw, 23px); font-weight: 620; letter-spacing: -0.035em; white-space: nowrap; }
	small { font-size: 14px; }
	aside, .recap > p { padding: 4px; font-size: 14px; }
	aside p { margin-top: 5px; }
	ul, ol { list-style: none; }
	ul.card { gap: 0; padding: 0 clamp(16px, 4.6vw, 20px); }
	ul li { display: grid; overflow-wrap: anywhere; align-items: center; gap: 3px 14px; padding-block: 14px; animation: rise 340ms calc(130ms + var(--i) * 100ms) backwards; }
	ul li + li { border-top: 1px solid var(--line); }
	ul li strong { color: var(--rec); font-size: 22px; font-weight: 640; letter-spacing: -0.035em; }
	ul li:first-child strong { font-size: 30px; }
	li p, .progress p { color: var(--muted); font-size: 14px; }
	@media (min-width: 380px) {
		ul li:not(:first-child) { grid-template-columns: minmax(0, 1fr) minmax(0, 1.75fr); }
	}
	.progress { text-align: center; }
	.pile { height: clamp(130px, 24dvh, 244px); }
	.pile :global(.falling) { animation: fall var(--fall) 350ms cubic-bezier(0.55, 0, 0.9, 0.5) backwards; }
	.pile :global(.landed .falling) { animation: settle 380ms ease-out; }
	.pile :global(.landed .pile) { animation: thump 320ms ease-out; }
	.pile :global(.cheer .stone) { animation: hop 520ms calc(380ms + var(--i) * 70ms) cubic-bezier(0.3, 0, 0.3, 1); }
	.pile :global(.dust) {
		fill: var(--ink);
		opacity: 0;
		animation: dust 520ms ease-out;
	}
	@keyframes fall {
		from { transform: translateY(var(--from)) rotate(-14deg); }
	}
	@keyframes settle {
		0% { transform: scale(1.07, 0.84); }
		35% { transform: translateY(-5px) rotate(2.5deg); }
		70% { transform: rotate(-1.2deg); }
	}
	@keyframes thump {
		0% { transform: scale(1.02, 0.965); }
		45% { transform: scale(0.995, 1.01); }
	}
	@keyframes hop {
		40% { transform: translateY(-13px) rotate(3deg); }
	}
	@keyframes dust {
		0% { opacity: 0.35; }
		100% { opacity: 0; transform: translate(var(--dx), var(--dy)); }
	}
	.caption { margin: 0 0 6px; opacity: 0; transform: translateY(6px); transition: opacity 240ms, transform 240ms; }
	.caption.landed { opacity: 1; transform: none; }
	.caption p { margin-top: 4px; }
	.caption .btn { margin-top: 12px; }
	.progress .card { gap: 8px; }
	.progress strong { font-size: 30px; color: var(--effort); letter-spacing: -0.045em; }
	.progress .head { text-align: left; }
	.head span { white-space: nowrap; }
	ol { padding: 0; display: flex; justify-content: space-evenly; gap: 4px; margin-bottom: 4px; }
	ol li { display: grid; justify-items: center; gap: 5px; font-size: 12px; color: var(--muted); }
	ol span { width: 25px; height: 25px; border-radius: 50%; border: 2px solid var(--line); }
	.done { background: var(--effort); border-color: var(--effort); }
	.rest { border-color: var(--effort); background: var(--effort-soft); }
	.paused { border-style: dashed; }
	.joker { border-color: var(--ink); background: radial-gradient(circle, var(--ink) 0 4px, transparent 5px); }
	footer { position: sticky; box-shadow: 0 -12px 10px -6px var(--bg); bottom: 0; margin-top: auto; padding: 10px 0 max(env(safe-area-inset-bottom), 16px); background: var(--bg); }
	.btn { width: 100%; gap: 8px; }
	@keyframes rise { from { opacity: 0; transform: translateY(8px); } }
	@keyframes draw { from { stroke-dashoffset: 1; } }
	@media (prefers-reduced-motion: reduce) {
		.pile :global(*) { animation: none !important; }
		.ink, ul li, .route .summit, .route circle { animation: none; }
		.route span { display: none; }
		.caption { transition: none; }
	}
</style>
