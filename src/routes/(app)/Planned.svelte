<script lang="ts">
	import { t, tn } from '#lib/i18n/index.js';
	import { duration } from '#lib/format.js';
	import { blockFigures, typeLabel } from '#lib/labels-base.js';
	import type { Session } from '#lib/types.js';
	/** A session to come, in short. `quiet` when it is not the main action of the screen. */
	interface Props { label: string; session: Pick<Session, 'id' | 'type' | 'title' | 'detail' | 'planned_min' | 'blocks'>; quiet?: boolean; /** The levels it can pass. */ stake?: string }
	let { label, session: s, quiet = false, stake }: Props = $props();
	const SHOWN = 4;
</script>

<section class="card">
	<div class="head"><h2>{label}</h2><span>{[s.type === 'Repos' ? '' : typeLabel(s.type), s.planned_min ? duration(s.planned_min * 60) : ''].filter(Boolean).join(' · ')}</span></div>
	<p class="title">{s.title}</p>
	{#if s.blocks.length > 1}
		<ul>
			{#each s.blocks.slice(0, SHOWN) as b, i (i)}<li><span>{b.label}</span><span>{blockFigures(b)}</span></li>{/each}
			{#if s.blocks.length > SHOWN}<li class="muted">{tn(s.blocks.length - SHOWN, 'et {n} autre bloc', 'et {n} autres blocs')}</li>{/if}
		</ul>
	{:else if s.detail}<p class="detail muted">{s.detail}</p>{/if}
	{#if stake}<p class="stake">{stake}</p>{/if}
	{#if s.type !== 'Repos'}<a class={['btn', { plain: quiet }]} href="/seance/{s.id}">{quiet ? t('Voir la séance') : t('Préparer ma séance')}</a>{/if}
</section>

<style>
	.card { gap: 10px; }
	.title { font-size: 22px; line-height: 1.2; font-weight: 640; letter-spacing: -0.035em; }
	.stake { font-weight: 640; color: var(--effort); }
	ul { padding: 0; list-style: none; }
	li { display: flex; justify-content: space-between; gap: 16px; padding: 7px 0; border-top: 1px solid var(--line); }
	li :last-child { text-align: right; }
	.detail { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; line-clamp: 3; overflow: hidden; }
	.btn { margin-top: 6px; }
</style>
