<script lang="ts">
	import { capitalize, daysBetween, longDate, shortDate, shortMonth } from '#lib/dates.js';
	import { clock } from '#lib/format.js';
	import { t, tn } from '#lib/i18n/index.js';
	import type { fitness } from '#lib/server/fitness.js';
	import type { Issue } from '#lib/types.js';
	import Legend from '../Legend.svelte';
	import LinkRow from '../LinkRow.svelte';
	import Reading from '../Reading.svelte';

	/** The pace at one and the same heart rate over twelve weeks, then each recent easy run against the ceiling. */
	let { easy, issues, today }: { easy: ReturnType<typeof fitness>['easy']; issues: Issue[]; today: string } = $props();
	const points = $derived(easy.line.flatMap((p) => (p.pace === null ? [] : [{ date: p.date, pace: p.pace }])));
	/** One outlier must not flatten the curve: a run out of the frame sits on its edge. */
	const frame = $derived.by(() => {
		const paces = points.map((p) => p.pace);
		const [low, high] = [Math.floor((Math.min(...paces) - 25) / 30) * 30, Math.ceil((Math.max(...paces) + 25) / 30) * 30];
		return { low, high, lines: Array.from({ length: (high - low) / 30 + 1 }, (_, i) => low + i * 30).filter((s) => high - low <= 120 || s % 60 === 0) };
	});
	const total = $derived(daysBetween(easy.from, today) || 1);
	const x = (date: string) => Math.max(0, Math.min(100, (daysBetween(easy.from, date) / total) * 100));
	/** Faster is higher. */
	const y = (pace: number) => Math.max(1, Math.min(99, ((pace - frame.low) / (frame.high - frame.low)) * 100));
	const ill = $derived(issues.filter((i) => i.kind === 'illness' && (i.end ?? today) >= easy.from));
	const months = $derived.by(() => {
		const list: { date: string; label: string }[] = [];
		for (let m = `${easy.from.slice(0, 7)}-01`; m <= today; m = nextMonth(m)) if (m >= easy.from && x(m) < 92) list.push({ date: m, label: shortMonth(m) });
		return list;
	});
	const nextMonth = (date: string) => { const [y, m] = date.split('-').map(Number); return `${m === 12 ? y + 1 : y}-${String((m % 12) + 1).padStart(2, '0')}-01`; };
	const gap = $derived(easy.now !== null && easy.before !== null ? Math.round(easy.now - easy.before) : null);
	const verdict = $derived(gap === null ? '' : Math.abs(gap) < 4 ? t('Stable depuis 8 semaines') : gap < 0
		? t('{n} s de moins par km qu’il y a 8 semaines : tu progresses', { n: -gap }) : t('{n} s de plus par km qu’il y a 8 semaines', { n: gap }));

	const ceiling = $derived(easy.ceiling);
	const under = $derived(ceiling === null ? 0 : easy.recent.filter((r) => r.hr <= ceiling).length);
	const over = $derived(ceiling === null ? [] : easy.recent.filter((r) => r.hr > ceiling).sort((a, b) => b.hr - a.hr).slice(0, 3));
	const reach = $derived(ceiling === null ? 10 : Math.max(10, ...easy.recent.map((r) => Math.abs(r.hr - ceiling))) + 2);
</script>

<section class="card">
	<h2 class="wide-only">{t('Endurance facile')}</h2>
	{#if easy.at !== null && points.length}
		<Reading label={t('Ton allure à {n} bpm', { n: easy.at })} value={easy.now === null ? '–' : clock(easy.now)} unit="/km">{verdict || t('Il faut encore quelques semaines pour comparer.')}</Reading>
		<div class="field rec" role="img" aria-label={points.map((p) => `${shortDate(p.date)}, ${clock(p.pace)} /km`).join('. ')}>
			{#each frame.lines as line (line)}<span class="grid" style:top="{((line - frame.low) / (frame.high - frame.low)) * 100}%"><small>{clock(line)}</small></span>{/each}
			<div class="plot">
				{#each ill as i (i.id)}<span class="ill" style:left="{x(i.start)}%" style:width="{Math.max(1, x(i.end ?? today) - x(i.start))}%"></span>{/each}
				{#each easy.runs as run, i (i)}<span class="run" style:left="{x(run.date)}%" style:top="{y(run.pace)}%"></span>{/each}
				<svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M{points.map((p) => `${x(p.date).toFixed(1)} ${y(p.pace).toFixed(1)}`).join('L')}" /></svg>
				<span class="last" style:left="{x(points.at(-1)!.date)}%" style:top="{y(points.at(-1)!.pace)}%"></span>
			</div>
		</div>
		<div class="months small muted" aria-hidden="true">{#each months as m (m.date)}<span style:left="{x(m.date)}%">{m.label}</span>{/each}</div>
		<Legend tone="rec" items={[{ shade: 0, label: t('Médiane sur 4 semaines') }, { shade: 2, label: t('Un footing') }]} />
		<p class="small muted">{t('Plus la courbe monte, plus tu vas vite pour le même effort. Le tapis, les séances rapides et les parcours très vallonnés ne comptent pas.')}{#if ill.length}{' '}{t('En gris : quand tu étais malade.')}{/if}</p>
	{:else}<p class="muted">{t('Il faut trois footings de 20 minutes avec la fréquence cardiaque pour tracer ta courbe.')}</p>{/if}
</section>

{#if ceiling !== null && easy.recent.length}
	<section class="card">
		<h2>{t('Faciles pour de vrai ?')}</h2>
		<Reading label={t('4 dernières semaines')} value={String(under)} unit={tn(easy.recent.length, 'footing sur {n} sous {bpm} bpm', 'footings sur {n} sous {bpm} bpm', { bpm: ceiling })} />
		<div class="beats" role="img" aria-label={easy.recent.map((r) => `${shortDate(r.date)}, ${r.hr} bpm`).join('. ')}>
			<div class="stems">
				{#each easy.recent as run, i (i)}
					{const part = $derived((Math.abs(run.hr - ceiling) / reach) * 50)}
					<span class={['stem', run.hr > ceiling ? 'effort up' : 'rec']} style:height="{part}%" style:top="{run.hr > ceiling ? 50 - part : 50}%" style:left="{((i + 0.5) / easy.recent.length) * 100}%"></span>
				{/each}
			</div>
			<span class="limit"><small>{ceiling}</small></span>
		</div>
		<p class="small muted">{t('Fréquence moyenne de chaque footing. {n} bpm est le haut de la zone 2 réglée dans ta montre.', { n: ceiling })}{#if under < easy.recent.length / 2}{' '}{t('Si tu parles sans effort sur ces sorties, tes zones sont peut-être mal réglées dans la montre : vérifie avant de ralentir.')}{/if}</p>
	</section>
	{#if over.length}
		<section class="card">
			<h2>{t('Ceux qui ont le plus débordé')}</h2>
			<div class="rows lines">{#each over as run (run.href + run.hr)}<LinkRow href={run.href} title={run.title} sub={[capitalize(longDate(run.date)), run.note].filter(Boolean).join('. ')} value="{run.hr} bpm" />{/each}</div>
		</section>
	{/if}
{/if}

<style>
	.field { position: relative; height: 190px; margin-top: 8px; }
	.plot { position: absolute; inset: 0 48px 0 0; }
	.grid { position: absolute; left: 0; right: 0; border-top: 1px solid var(--line); }
	small { position: absolute; right: 0; top: -9px; padding-left: 6px; background: var(--card); font-size: 13px; line-height: 18px; color: var(--muted); }
	.grid small { width: 42px; }
	svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
	path { fill: none; stroke: var(--c); stroke-width: 2.6; stroke-linejoin: round; stroke-linecap: round; vector-effect: non-scaling-stroke; }
	.ill { position: absolute; top: 0; bottom: 0; border-radius: 3px; background: var(--soft); }
	.run, .last { position: absolute; border-radius: 50%; translate: -50% -50%; background: var(--c); }
	.run { width: 7px; height: 7px; opacity: 0.3; }
	.last { width: 13px; height: 13px; border: 2.5px solid var(--card); }
	.months { position: relative; height: 18px; margin: -6px 48px 0 0; }
	.months span { position: absolute; }
	.beats { position: relative; height: 130px; }
	.stems { position: absolute; inset: 0 40px 0 0; }
	.limit { position: absolute; top: 50%; left: 0; right: 0; border-top: 1.5px dashed var(--field); }
	.limit small { width: 34px; }
	.stem { position: absolute; width: 2px; margin-left: -1px; background: color-mix(in oklab, var(--c) 50%, var(--card)); }
	.stem::after { content: ''; position: absolute; left: -4px; bottom: -5px; width: 10px; height: 10px; border-radius: 50%; background: var(--c); }
	.stem.up::after { top: -5px; bottom: auto; }
</style>
