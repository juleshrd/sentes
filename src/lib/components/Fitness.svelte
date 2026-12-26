<script lang="ts">
	import { locale, t, tn } from '#lib/i18n/index.js';
	import { monthYear, shortDate, shortDateYear } from '#lib/dates.js';
	import { bucketLabel, DAILY_VIEWS, ticksOf, TRAINING_VIEWS } from '#lib/history.js';
	import { change, clock, duration, exact, list as listed, num, percent } from '#lib/format.js';
	import { BODY_PART_LABELS, ISSUE_LABELS, SIDE_LABELS, TAG_LABELS, TAG_TONES, typeLabel } from '#lib/labels.js';
	import { MEASURES, type Measure } from '#lib/measures.js';
	import type { fitness, openMeasure } from '#lib/server/fitness.js';
	import type { Issue } from '#lib/types.js';
	import Ask from './Ask.svelte';
	import Header from './Header.svelte';
	import Icon from './Icon.svelte';
	import HistoryChart from './HistoryChart.svelte';
	import LineChart from './LineChart.svelte';
	import LinkRow from './LinkRow.svelte';
	import PeriodNav from './PeriodNav.svelte';
	import Reading from './Reading.svelte';
	import Spark from './Spark.svelte';
	import EasyPace from './training/EasyPace.svelte';
	import Strength from './training/Strength.svelte';
	import Volume from './training/Volume.svelte';

	/** The list alone on a phone's home screen, one measure alone on its own, both side by side on a computer. */
	let { data, home = false }: { data: ReturnType<typeof fitness> & ReturnType<typeof openMeasure>; home?: boolean } = $props();
	const today = $derived(data.days.find((d) => d.date === data.date));
	const recent = $derived(data.days.slice(-14));
	const train = $derived(data.training);
	const band = $derived(data.days.findLast((d) => d.hrv_low && d.hrv_high));
	const vo2 = $derived(data.days.filter((d) => d.vo2max !== null));
	const steps = $derived(data.movement.bars.at(-1) ?? null);
	const parts = $derived(Object.fromEntries((data.recovery?.parts ?? []).map((p) => [p.key, p])));
	const mean = (n: number | null | undefined) => (n == null ? '' : t('Moyenne : {n}', { n: num(n) }));
	const where = (hrv: number, low: number, high: number) =>
		hrv < low ? t('Sous ta plage habituelle') : hrv > high ? t('Au-dessus de ta plage habituelle') : t('Dans ta plage habituelle');

	interface Line { key: string; title: string; sub: string; value: string; tone: 'rec' | 'sleep' | 'effort'; spark: (number | null)[] }
	const all = $derived([
		{ name: t('Corps'), training: false, lines: [
			{ key: 'recuperation', title: t('Score de récupération'), sub: data.recovery?.label ?? t('pas de score'), value: data.recovery ? num(data.recovery.score) : '–', tone: 'rec', spark: [] },
			{ key: 'sommeil', title: t('Sommeil'), sub: data.sleep ? t('{time} par nuit', { time: duration(data.sleep) }) : '', value: today?.sleep_score ? num(today.sleep_score) : '–', tone: 'sleep', spark: recent.map((d) => d.sleep_score) },
			{ key: 'vfc', title: t('VFC nocturne'), sub: today?.hrv && band ? where(today.hrv, band.hrv_low!, band.hrv_high!) : '', value: today?.hrv ? `${today.hrv} ms` : '–', tone: 'sleep', spark: recent.map((d) => d.hrv) },
			{ key: 'fc-repos', title: t('FC au repos'), sub: mean(parts.rhr?.mean), value: today?.rhr ? `${today.rhr} bpm` : '–', tone: 'rec', spark: recent.map((d) => d.rhr) },
			{ key: 'vo2max', title: t('VO2max'), sub: vo2.length ? t('le {date}', { date: shortDate(vo2.at(-1)!.date) }) : '', value: vo2.length ? num(vo2.at(-1)!.vo2max!, 1) : '–', tone: 'effort', spark: data.days.map((d) => d.vo2max) }
		] },
		{ name: t('Entraînement'), training: true, lines: [
			{ key: 'kilometres', title: t('Kilomètres'), sub: train.km_week === null ? t('Cette semaine') : t('{n} km par semaine', { n: num(train.km_week) }), value: `${num(train.km, 1)} km`, tone: 'effort', spark: train.km_bars },
			{ key: 'endurance-facile', title: t('Endurance facile'), sub: train.at === null ? t('Pas encore assez de données.') : t('Allure à {n} bpm', { n: train.at }), value: train.pace === null ? '–' : `${clock(train.pace)} /km`, tone: 'rec', spark: train.pace_line.map((p) => -p) },
			{ key: 'renfo', title: t('Renfo'), sub: train.legs === null ? t('Ce mois-ci') : t('Ce mois-ci, jambes : {n}', { n: train.legs }), value: tn(train.strength, '{n} séance', '{n} séances'), tone: 'effort', spark: [] }
		] },
		{ name: t('Au quotidien'), training: false, lines: [
			{ key: 'pas', title: t('Pas et distance'), sub: data.walked_m ? t('{n} km à pied en 12 mois', { n: num(data.walked_m / 1000) }) : mean(data.movement.steps), value: steps === null ? '–' : num(steps), tone: 'rec', spark: data.movement.bars }
		] }
	] satisfies { name: string; training: boolean; lines: Line[] }[]);
	/** A watch may not measure everything, or not be worn at night: a column of dashes would hide what is known. */
	const missing = $derived(new Set([
		...(data.recovery || data.days.some((d) => d.hrv) ? [] : ['recuperation']),
		...(data.sleep || data.days.some((d) => d.sleep_score) ? [] : ['sommeil']),
		...(data.days.some((d) => d.hrv) ? [] : ['vfc']), ...(data.days.some((d) => d.rhr) ? [] : ['fc-repos']), ...(vo2.length ? [] : ['vo2max'])
	]));
	const groups = $derived(all.map((g) => ({ ...g, lines: g.lines.filter((l) => !missing.has(l.key)) })).filter((g) => g.lines.length));
	const unmeasured = $derived(all.flatMap((g) => g.lines).filter((l) => missing.has(l.key)).map((l) => l.title));
	const ongoing = $derived(data.issues.filter((i) => !i.end));
	const over = $derived(data.issues.filter((i) => i.end));
	/** What it is and where, without saying again what its name says. */
	const area = (issue: Issue) => {
		const part = issue.body_part && t(BODY_PART_LABELS[issue.body_part]);
		const named = part && issue.label.toLowerCase().includes(part.toLowerCase());
		return named ? t(ISSUE_LABELS[issue.kind]) : [part || t(ISSUE_LABELS[issue.kind]), issue.side && t(SIDE_LABELS[issue.side])].filter(Boolean).join(', ');
	};

	const measure = $derived(MEASURES[data.measure]);
	const history = $derived(data.history);
	const period = $derived(data.history ?? data.volume ?? data.easy ?? data.strength);
	let selected = $derived.by<number | null>(() => { void [history?.span, data.measure]; return null; });
	const last = $derived(history ? history.bars.findLastIndex((b) => b.from <= history.date) : 0);
	const bar = $derived(history && selected !== null ? history.bars[selected] : null);
	const unit = $derived({ vfc: 'ms', 'fc-repos': 'bpm' }[data.measure as string] ?? '');
	const digits = $derived(data.measure === 'vo2max' ? 1 : 0);
	const PARTS = { hrv: t('VFC'), sleep: t('Sommeil'), rhr: t('FC repos') };
	const shown = (key: Measure | string) => !home || key === data.measure;
</script>

{#snippet list()}
	{#if ongoing.length}
		<section class="card" id="suivi">
			<h2>{t('À surveiller')}</h2>
			{@render followed(ongoing)}
		</section>
	{/if}
	{#each groups as group (group.name)}
		<section class="card">
			<h2>{group.name}</h2>
			<div class="rows lines">
				{#each group.lines as line (line.key)}
					<LinkRow href="/forme/{line.key}" title={line.title} sub={line.sub} value={line.value} current={shown(line.key) && line.key === data.measure}><Spark values={line.spark} tone={line.tone} /></LinkRow>
				{/each}
			</div>
		</section>
		{#if group.training && data.feelings.length}
			<section class="card">
				<div class="head"><h2>{t('Tes sensations')}</h2><span>{t('en six semaines')}</span></div>
				<div class="rows lines">
					{#each data.feelings as { tag, count, where, weeks } (tag)}
						<LinkRow href="/seances?note={tag}" title={t(TAG_LABELS[tag])} value={t('{n} fois', { n: count })}
							sub={where ? t('{type} : {n} sur {of}', { type: typeLabel(where.type), n: where.count, of: where.of }) : t('Sur plusieurs types de séances')}>
							<span class={['weeks', TAG_TONES[tag]]} aria-hidden="true">{#each weeks as said, i (i)}<i class={{ said }}></i>{/each}</span>
						</LinkRow>
					{/each}
				</div>
				<p class="small muted">{t('Une case par semaine, pleine quand tu l’as dit à ton assistant.')}</p>
			</section>
		{/if}
	{/each}
	{#if over.length}
		<section class="card" id={ongoing.length ? undefined : 'suivi'}>
			<details>
				<summary class="fold"><h2>{t('Douleurs et maladies passées')}</h2><span class="small muted">{over.length}</span><span class="arrow"><Icon name="next" size={19} /></span></summary>
				{@render followed(over)}
			</details>
		</section>
	{/if}
	{#if unmeasured.length}<p class="small muted waiting">{t('Dès que ta montre les donnera : {list}.', { list: listed(unmeasured) })}</p>{/if}
{/snippet}

{#snippet followed(issues: Issue[])}
	<div class="rows lines">
		{#each issues as issue (issue.id)}
			{const last = $derived(issue.log.findLast((l) => l.severity !== null))}
			<details>
				<summary class="row">
					<span>
						<span class="strong">{issue.label}</span>
						<span class="small muted">{[area(issue), issue.end ? t('du {from} au {to}', { from: shortDateYear(issue.start), to: shortDateYear(issue.end) }) : t('depuis le {date}', { date: shortDate(issue.start) })].filter(Boolean).join(', ')}</span>
						{#if !issue.end && issue.earlier.length}<span class="small again">{tn(issue.earlier.length, 'Déjà suivie une fois, en {date}', 'Déjà suivie {n} fois, la dernière en {date}', { date: monthYear(issue.earlier.at(-1)!.start) })}</span>{/if}
					</span>
					<span class="end">{#if last && !issue.end}<strong>{exact(last.severity!)}/10</strong>{/if}<span class="arrow"><Icon name="next" size={19} /></span></span>
				</summary>
				<ul class="small muted">{#each issue.log as l (l.date)}<li>{shortDate(l.date)}{l.severity !== null ? `, ${exact(l.severity)}/10` : ''}{l.note ? `${locale() === 'fr' ? '\u00a0:' : ':'} ${l.note}` : ''}</li>{/each}</ul>
			</details>
		{/each}
	</div>
{/snippet}

{#snippet detail()}
	{#if period}<PeriodNav view={period.view} views={history ? DAILY_VIEWS : TRAINING_VIEWS} span={period.span} older={period.older} newer={period.newer} />{/if}
	{#if data.volume}<Volume volume={data.volume} />
	{:else if data.easy}<EasyPace easy={data.easy} issues={data.issues} />
	{:else if data.strength}<Strength strength={data.strength} />
	{:else}{@render daily()}{/if}
	<Ask label={t('En parler à ton assistant')} text={t('Regarde l’évolution de ma forme dans Sentes : {name}. Qu’en penses-tu ?', { name: t(measure.name) })} />
{/snippet}

{#snippet daily()}
	<section class="card">
		<h2 class="wide-only">{t(measure.name)}</h2>
		{#if history}
			{#if bar}<Reading label={bucketLabel(history.view, bar)} value={bar.value === null ? '–' : num(bar.value, digits)} {unit} />
			{:else}
				<Reading label={t('En moyenne')} value={history.mean === null ? '–' : num(history.mean, digits)} {unit}>
					{#if data.measure === 'recuperation' && data.recovery}{t('Aujourd’hui : {n}', { n: num(data.recovery.score) })}, {data.recovery.label.toLowerCase()}
					{:else if data.measure === 'vfc' && band}{t('Plage habituelle de {low} à {high} ms', { low: band.hrv_low!, high: band.hrv_high! })}{/if}
					{#if history.trend !== null}<br />{change(history.trend)}{/if}
				</Reading>
			{/if}
			{#if data.measure === 'recuperation'}
				<HistoryChart
					bind:selected {last} tone="rec" label={t('Score de récupération')} max={100} lines={[{ at: 50, label: '50' }, { at: 100, label: '100' }]}
					describe={(i) => `${bucketLabel(history.view, history.bars[i])}, ${history.bars[i].value === null ? t('pas de donnée') : num(history.bars[i].value!)}`}
					bars={history.bars.map((b, i) => ({ tick: ticksOf(history.view, history.bars)[i], parts: b.value === null ? [] : [{ from: 0, to: b.value }] }))}
				/>
			{:else}
				<LineChart values={history.bars.slice(0, last + 1).map((b) => b.value)} tone={measure.tone} height={150} band={data.measure === 'vfc' && band ? [band.hrv_low!, band.hrv_high!] : null} label={t(measure.name)} from={shortDate(history.span.from)} to={shortDate(history.bars[last]?.to ?? history.span.to)} />
			{/if}
		{/if}
	</section>
	{#if data.measure === 'recuperation'}
		<section class="card">
			<div class="head"><h2>{t('Ce qui fait ton score')}</h2><span>{t('Aujourd’hui')}</span></div>
			{#each data.recovery?.parts ?? [] as part (part.key)}
				<div class={part.key === 'rhr' ? 'rec' : 'sleep'}>
					<div class="head"><span><strong>{PARTS[part.key]}</strong> <span class="small muted">{part.key === 'hrv' ? `${part.value} ms` : part.key === 'rhr' ? `${part.value} bpm` : ''}{part.mean !== null ? `, ${t('moyenne {n}', { n: part.mean })}` : ''}</span></span><span>{t('{share} du score', { share: percent(Math.round(part.weight * 100)) })}</span><strong class="score">{part.score}</strong></div>
					<div class="meter"><span style:width="{part.score}%"></span></div>
				</div>
			{:else}<p class="muted">{t('Il faut une nuit avec la montre, et au moins sept nuits d’historique.')}</p>{/each}
			<p class="small muted">{t('Ta nuit comparée à tes 30 jours précédents. Une nuit dans ta moyenne donne environ 65.')}</p>
		</section>
	{/if}
{/snippet}

<div class={{ 'wide-only': !home }}><Header title={t('Forme')} sub={t('Ton corps, puis ton entraînement')} gear /></div>
{#if !home}<div class="phone-only"><Header title={t(measure.name)} back="/forme" /></div>{/if}

<div class="cols list">
	<div class={['col', { 'wide-only': !home }]}>{@render list()}</div>
	<div class={['col', { 'wide-only': home }]}>{@render detail()}</div>
</div>

<style>
	.score { font-size: 15px; color: var(--ink); }
	.head > .score { color: var(--ink); font-size: 15px; }
	.head > span:first-child { flex: 1; }
	.head > span:nth-child(2) { font-size: 13px; color: var(--muted); }
	.meter { margin: 7px 0 0; }
	summary { list-style: none; cursor: pointer; }
	summary::-webkit-details-marker { display: none; }
	.again { color: var(--effort); font-weight: 550; }
	.end { display: flex; align-items: center; gap: 12px; }
	.end strong { font-size: 17px; font-weight: 620; letter-spacing: -0.025em; }
	.arrow { flex: none; margin-right: -5px; color: var(--muted); }
	[open] > summary .arrow { rotate: 90deg; }
	.fold { display: flex; align-items: center; gap: 12px; min-height: 44px; margin-block: -10px; }
	.fold h2 { flex: 1; }
	.fold + .rows { margin-top: 12px; }
	.weeks { flex: none; display: flex; gap: 3px; }
	.weeks i { width: 9px; height: 18px; border-radius: 3px; background: var(--soft); }
	.weeks .said { background: var(--c, var(--muted)); }
	@media (max-width: 359px) { .weeks { display: none; } }
	.waiting { padding: 0 4px; }
	ul { padding: 0 0 12px 18px; }
</style>
