<script lang="ts">
	/** Before training: how the night went, then what is planned. */
	import type { Snippet } from 'svelte';
	import { t } from '#lib/i18n/index.js';
	import { duration, num } from '#lib/format.js';
	import Ring from '#lib/components/Ring.svelte';
	import Planned from './Planned.svelte';
	import type { PageData } from './$types.js';
	let { data, session, attention }: { data: PageData; session?: PageData['sessions'][number]; attention: Snippet } = $props();
	const day = $derived(data.day!);
	const stages = $derived([
		{ label: t('Profond'), seconds: day.deep_s ?? 0 }, { label: t('Paradoxal'), seconds: day.rem_s ?? 0 }, { label: t('Léger'), seconds: day.light_s ?? 0 }
	]);
	const known = $derived(stages.some((s) => s.seconds));
	const others = $derived(data.sessions.filter((s) => s !== session));
	const figures = $derived([
		{ label: t('VFC'), value: day.hrv, unit: 'ms' }, { label: t('FC repos'), value: day.rhr, unit: 'bpm' }, { label: t('Score de la nuit'), value: day.sleep_score, unit: '' }
	].filter((f) => f.value !== null));
</script>

<div class="cols">
	<div class="col">
		<a class="hero landscape dawn" href="/forme/sommeil">
			<p>{day.bed && day.wake ? t('Ta nuit, de {from} à {to}', { from: day.bed, to: day.wake }) : t('Ta nuit')}</p>
			<p class="huge">{duration(day.sleep_s!)}</p>
			{#if known}
				<div class="stages" aria-hidden="true">{#each stages as s, i (i)}{#if s.seconds}<span class="s{i}" style:flex={s.seconds}></span>{/if}{/each}</div>
				<p class="legend small">{#each stages as s, i (i)}<span><i class="s{i}"></i>{s.label} {duration(s.seconds)}</span>{/each}</p>
			{/if}
		</a>
		{#if session}<Planned label={t('Au programme')} {session} stake={session.done ? undefined : data.stakes[session.id]} />{/if}
		{#each others as other (other.id)}<Planned label={t('Aussi aujourd’hui')} session={other} quiet stake={other.done ? undefined : data.stakes[other.id]} />{/each}
	</div>
	<div class="col">
		{#if data.recovery || figures.length || day.brief}
			<a class="card" href="/forme/recuperation" style="--o: 1">
				<h2>{t('Ta forme ce matin')}</h2>
				<div class="ready">
					<div class="score"><Ring value={data.recovery?.score ?? null} label={t('Récup.')} sub={data.recovery?.label ?? t('En attente')} tone="rec" /></div>
					<dl>{#each figures as f (f.label)}<div><dt>{f.label}</dt><dd>{num(f.value!)}{#if f.unit}{' '}<small>{f.unit}</small>{/if}</dd></div>{/each}</dl>
				</div>
				{#if day.brief}<p class="brief">{day.brief}</p>{/if}
			</a>
		{/if}
		{@render attention()}
	</div>
</div>

<style>
	a { text-decoration: none; }
	.stages { display: flex; gap: 3px; height: 10px; margin-top: 8px; }
	.stages span { border-radius: 4px; }
	.s0 { background: var(--sleep); }
	.s1 { background: color-mix(in srgb, var(--sleep) 62%, var(--sky-wash)); }
	.s2 { background: color-mix(in srgb, var(--sleep) 32%, var(--sky-wash)); }
	.legend { display: flex; flex-wrap: wrap; gap: 2px 14px; }
	.legend i { display: inline-block; width: 8px; height: 8px; margin-right: 5px; border-radius: 3px; }
	/* On a phone the session must fit under the night. The sleep screen has these figures. */
	@media (max-width: 759.98px) { .legend { display: none; } }
	.ready { display: flex; align-items: center; gap: 18px; }
	.score { flex: none; width: 104px; }
	dl { flex: 1; }
	dl > div { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; padding: 8px 0; border-top: 1px solid var(--line); }
	dl > :first-child { border-top: 0; }
	dt { color: var(--muted); }
	dd { font-size: 17px; font-weight: 640; letter-spacing: -0.025em; white-space: nowrap; }
	small { font-size: 13px; font-weight: 550; color: var(--muted); }
	.brief { padding-top: 13px; border-top: 1px solid var(--line); }
</style>
