<script lang="ts">
	import { t, tn } from '#lib/i18n/index.js';
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { findExercise } from '#lib/exercises.js';
	import Figure from '#lib/components/Figure.svelte';
	import Header from '#lib/components/Header.svelte';
	import { unlock } from '#lib/components/rewards/audio.js';

	let { data } = $props();
	const steps = $derived(
		data.circuits.flatMap(({ index, rounds, circuit }) =>
			Array.from({ length: rounds }, (_, r) =>
				circuit.exercises.flatMap((exercise, e) =>
					// A hold is timed one side at a time.
					(exercise.seconds && exercise.per_side ? (['left', 'right'] as const) : ([null] as const)).map((side) => ({
						index, exercise, side, round: r + 1, rounds, name: circuit.name, rest: circuit.rest_s, lastOfRound: e === circuit.exercises.length - 1 && side !== 'left'
					}))
				)
			).flat()
		)
	);
	let position = $state(0);
	let mode = $state<'ready' | 'hold' | 'rest'>('ready');
	let endsAt = $state(0);
	let now = $state(0);
	let ending = $state(false);
	const step = $derived(steps[position]);
	const side = $derived(step?.side ? t(step.side === 'left' ? 'côté gauche' : 'côté droit') : '');
	const known = $derived(step && findExercise(step.exercise.name));
	const left = $derived(Math.max(0, Math.ceil((endsAt - now) / 1000)));
	const key = $derived(`renfo-${data.id}`);
	const roundsDone = (index: number) => steps.slice(0, position).filter((s) => s.index === index && s.lastOfRound).length;

	function start(kind: 'hold' | 'rest', seconds: number) {
		mode = kind;
		now = Date.now();
		endsAt = now + seconds * 1000;
	}
	function advance() {
		const rest = step.side === 'left' ? 5 : step.rest;
		position += 1;
		localStorage.setItem(key, String(position));
		if (rest && position < steps.length) start('rest', rest);
		else mode = 'ready';
	}
	function main() {
		if (mode === 'rest') mode = 'ready';
		else if (mode === 'ready' && step.exercise.seconds) start('hold', step.exercise.seconds);
		else advance();
	}

	onMount(() => {
		const saved = Number(localStorage.getItem(key));
		if (saved > 0 && saved < steps.length) position = saved;
		const timer = setInterval(() => {
			now = Date.now();
			if (mode === 'ready' || now < endsAt) return;
			navigator.vibrate?.(200);
			if (mode === 'hold') advance();
			else mode = 'ready';
		}, 200);
		// Keeps the screen on, where the browser can.
		let lock: WakeLockSentinel | undefined;
		const keepAwake = async () => {
			if (document.visibilityState === 'visible') lock = await navigator.wakeLock?.request('screen').catch(() => undefined);
		};
		void keepAwake();
		document.addEventListener('visibilitychange', keepAwake);
		return () => {
			clearInterval(timer);
			document.removeEventListener('visibilitychange', keepAwake);
			void lock?.release();
		};
	});
</script>

<Header title={step && !ending ? step.exercise.name : t('Terminé ?')} sub={step && !ending ? t('{name}, tour {n} sur {total}', { name: step.name, n: step.round, total: step.rounds }) : data.title} back="/seance/{data.id}" />

<div class="effort"><div class="meter" role="progressbar" aria-label={t('Avancement')} aria-valuenow={position} aria-valuemin="0" aria-valuemax={steps.length}><span style:width="{(100 * position) / steps.length}%"></span></div></div>

{#if step && !ending}
	<section class="card step">
		{#if known}<Figure exercise={known} />{/if}
		<div class="dose">
			{#if mode === 'rest'}<span class="big">{left}</span><span class="muted">{t('s de pause, puis {exercise}', { exercise: step.exercise.name.toLowerCase() })} {side}</span>
			{:else if mode === 'hold'}<span class="big">{left}</span><span class="muted">s {side}</span>
			{:else}<span class="big">{step.exercise.seconds ?? step.exercise.reps ?? ''}</span><span class="muted">{step.exercise.seconds ? 's' : step.exercise.reps ? t('répétitions') : t('à ton rythme')} {side || (step.exercise.per_side ? t('par côté') : '')}</span>{/if}
		</div>
		{#if known}<ul class="muted">{#each known.cues as cue (cue)}<li>{t(cue)}</li>{/each}</ul>{/if}
		{#if step.exercise.note}<p class="muted">{step.exercise.note}</p>{/if}
	</section>
	<button class="btn go" onclick={main}>{mode === 'rest' ? t('Passer la pause') : mode === 'hold' ? t('Finir maintenant') : step.exercise.seconds ? t('Lancer le chrono') : t('Fait')}</button>
	<button class="btn plain" onclick={() => (ending = true)}>{t('Arrêter ici')}</button>
{:else}
	<form class="card" method="post" {@attach enhance(() => { unlock(); localStorage.removeItem(key); })}>
		<p>{t('Combien de tours complets ?')}</p>
		{#each data.circuits as c (c.index)}
			<label for="r{c.index}">{tn(c.rounds, '{name}, {n} prévu', '{name}, {n} prévus', { name: c.circuit.name })}</label>
			<input id="r{c.index}" name="rounds-{c.index}" type="number" inputmode="numeric" min="0" max="50" value={roundsDone(c.index)} />
		{/each}
		<button class="btn">{t('Enregistrer')}</button>
		{#if step}<button type="button" class="btn plain" onclick={() => (ending = false)}>{t('Reprendre la séance')}</button>{/if}
		<p class="small muted">{t('Ton ressenti, lui, se dit à ton assistant.')}</p>
	</form>
{/if}

<style>
	.dose { display: flex; align-items: baseline; gap: 8px; }
	.big { font-size: 56px; line-height: 1; font-weight: 700; letter-spacing: -0.04em; }
	.go { min-height: 64px; font-size: 18px; }
	ul { padding-left: 18px; }
	@media (min-width: 760px) and (min-height: 500px) {
		.step { gap: 20px; padding: 28px; }
		.step:has(> :global(svg)) { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); grid-template-rows: 1fr auto auto auto 1fr; column-gap: 32px; }
		.step > :global(svg) { grid-area: 1 / 1 / -1; align-self: center; }
		.step > :global(svg ~ *) { grid-column: 2; }
		.step > :global(svg + *) { grid-row: 2; }
		.step > :global(svg + * + *) { grid-row: 3; }
		.step > :global(svg + * + * + *) { grid-row: 4; }
		.big { font-size: 88px; }
	}
</style>
