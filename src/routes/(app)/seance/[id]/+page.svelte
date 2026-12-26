<script lang="ts">
	import { region, t, tn } from '#lib/i18n/index.js';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { capitalize, longDate, shortDate } from '#lib/dates.js';
	import { duration, exact as n, num } from '#lib/format.js';
	import { blockFigures, typeLabel } from '#lib/labels-base.js';
	import { EFFORT_LABELS, symptomLabel, TAG_LABELS, TAG_TONES } from '#lib/labels.js';
	import Ask from '#lib/components/Ask.svelte';
	import Header from '#lib/components/Header.svelte';
	import LinkRow from '#lib/components/LinkRow.svelte';
	import Recording from '#lib/components/Recording.svelte';
	import Reps from '#lib/components/Reps.svelte';
	import SessionEnd from '#lib/components/rewards/SessionEnd.svelte';
	import { unlock } from '#lib/components/rewards/audio.js';
	import Stats from '#lib/components/Stats.svelte';
	import Zones from '#lib/components/Zones.svelte';

	let { data } = $props();
	/** Straight after the strength circuits, the end of the session opens by itself. */
	let celebrating = $state(page.url.searchParams.has('fin'));
	function closeEnd() {
		celebrating = false;
		if (page.url.searchParams.has('fin')) void goto(page.url.pathname, { replace: true, shallow: true });
	}
	function relive() {
		unlock();
		celebrating = true;
	}
	const s = $derived(data.session);
	const fuel = $derived(data.fuel);
	const target = $derived(fuel?.planned_gh && s.planned_min ? Math.round((fuel.planned_gh * s.planned_min) / 60) : null);
	const fuelMinutes = $derived(fuel?.minutes ?? s.actual_min);
	const rate = $derived(fuel?.carbs_g != null && fuelMinutes ? Math.round((fuel.carbs_g / fuelMinutes) * 60) : null);
	/** "With Léa and Tom", where each name opens what was done together. */
	const together = $derived.by((): { value: string; href?: string }[] => {
		const [before, after] = t('Avec {names}', { names: '|' }).split('|');
		const names = new Intl.ListFormat(region()).formatToParts(s.companions);
		return [{ value: before }, ...names.map(({ type, value }) => ({ value, href: type === 'element' ? `/seances?avec=${encodeURIComponent(value)}` : undefined })), { value: after }];
	});
	/** Nothing is described yet: what to take along is then the main thing to read. */
	const bare = $derived(!s.done && !s.blocks.length && !s.detail && !data.circuits.length);
	/** What kind of session it is belongs under its name, unless its name already says so. */
	const sub = $derived([
		capitalize(longDate(s.date)), s.title.startsWith(typeLabel(s.type)) ? '' : typeLabel(s.type), s.planned_min ? t('prévu {time}', { time: duration(s.planned_min * 60) }) : ''
	].filter(Boolean).join(' · '));
	/** Told without the watch: the figures come from the runner. */
	const figures = $derived([
		...(s.km ? [{ value: num(s.km, 1), unit: 'km', label: t('distance') }] : []),
		...(s.actual_min ? [{ value: duration(s.actual_min * 60), label: t('durée') }] : []),
		...(s.gain_m ? [{ value: num(s.gain_m), unit: 'm', label: t('D+') }] : [])
	]);
	/** The circuits, listed below with their rounds, already say all of it. */
	const steps = $derived(data.circuits.length === s.blocks.length && !s.blocks.some((b) => b.note || b.done_note || b.done_minutes !== undefined) ? [] : s.blocks);
	const described = $derived(steps.length > 0 || !!s.detail || !!s.original || !!s.reason);
	/** Done, the plan steps back behind what happened, unless it holds the only account of it. */
	const planLast = $derived(!!s.done && s.type !== 'Renfo' && !s.blocks.some((b) => b.done_reps !== undefined || b.done_minutes !== undefined || b.done_note));
	const last = $derived(data.before?.last);
	const eaten = $derived(fuel !== null && (fuel.carbs_g !== null || fuel.gut !== null || fuel.items.length > 0));
</script>

{#snippet nutrition()}
	{#if fuel}
			<section class="card food" style="--o: {s.done ? 4 : bare ? 0 : 2}">
				<div class="head"><h2>{eaten || s.done ? t('Nutrition') : t('À emporter')}</h2><span>{fuel.planned_gh ? t('cible {n} g/h', { n: n(fuel.planned_gh) }) : ''}</span></div>
				{#if eaten}
					<Stats items={[
						{ value: rate !== null ? n(rate) : '–', unit: 'g/h', label: t('pris') },
						{ value: fuel.gut !== null ? n(fuel.gut) : '–', unit: '/10', label: t('ventre') },
						{ value: fuel.carbs_g !== null ? num(fuel.carbs_g) : '–', unit: 'g', label: t('de glucides') }
					]} />
					{#if fuel.items.length}<p>{fuel.items.map((i) => `${n(i.quantity)} × ${i.product}`).join(', ')}</p>{/if}
					<p class="muted">
						{fuel.symptoms === null ? '' : fuel.symptoms.length ? `${t('Symptômes : {list}.', { list: fuel.symptoms.map(symptomLabel).join(', ') })} ` : `${t('Aucun symptôme.')} `}
						{data.sodium_mg !== null ? `${t('Sodium : {n} mg.', { n: num(data.sodium_mg) })} ` : ''}
						{fuel.fluid_ml ? `${t('{n} ml bus.', { n: num(fuel.fluid_ml) })} ` : ''}{fuel.electrolytes ? `${t('Électrolytes : {text}.', { text: fuel.electrolytes })} ` : ''}{fuel.meal_before ? `${t('Avant : {text}.', { text: fuel.meal_before })} ` : ''}{fuel.note ?? ''}
					</p>
				{:else}
					{#if target}
						<p><strong>{t('{n} g de glucides', { n: target })}</strong> {t('sur la séance, soit environ {n} g toutes les 15 min.', { n: Math.round((fuel.planned_gh ?? 0) / 4) })}</p>
						{#if data.products.length}
							<ul class="small muted">
								{#each data.products.slice(0, 5) as p (p.id)}<li>{tn(target / p.carbs_g!, '{product} : {n} portion si tu n’utilises que ça', '{product} : {n} portions si tu n’utilises que ça', { product: p.name, n: num(target / p.carbs_g!, 1) })}</li>{/each}
							</ul>
						{/if}
					{/if}
					{#if fuel.plan}<p class="muted">{fuel.plan}</p>{/if}
					{#if data.tried}<p class="tried"><strong>{t('Au dernier essai :')}</strong> {[`${data.tried.gh} g/h`, t('ventre {n}', { n: `${n(data.tried.gut)}/10` }), ...data.tried.symptoms.map(symptomLabel)].join(', ')}.</p>{/if}
				{/if}
			</section>
		{/if}
{/snippet}

<Header title={s.title} {sub} back="/plan?semaine={s.date}" />

{#snippet plan()}
	{#if described}
		<section class="card" style="--o: {planLast ? 7 : s.done ? 3 : 0}">
			{#if steps.length || s.done}<h2>{s.done ? t('Ce qui était prévu') : t('Déroulé')}</h2>{/if}
			{#if steps.length}
				<ol class="rows">
					{#each steps as b, i (i)}
						<li>
							<span class="strong">{b.label}</span><span class="figures">{blockFigures(b)}</span>
							{#if b.note}<span class="wide small muted">{b.note}</span>{/if}
							{#if b.done_reps !== undefined || b.done_minutes !== undefined || b.done_note}
								<span class="wide small done">{t('Fait : {list}', { list: [b.done_reps !== undefined ? (b.reps ? t('{done} sur {total}', { done: b.done_reps, total: b.reps }) : b.done_reps) : '', b.done_minutes !== undefined ? `${n(b.done_minutes)} min` : '', b.done_note ?? ''].filter((x) => x !== '').join(', ') })}</span>
							{/if}
						</li>
					{/each}
				</ol>
			{/if}
			{#if s.detail}<p class={{ muted: steps.length || s.done }}>{s.detail}</p>{/if}
			{#if s.original || s.reason}
				<div class="adapted small">
					<strong>{t('Séance adaptée')}</strong>
					{#if s.original}<span>{t('Prévu au départ : {title}', { title: s.original.title })}{s.original.planned_min ? `, ${duration(s.original.planned_min * 60)}` : ''}{s.original.date !== s.date ? `, ${t('le {date}', { date: shortDate(s.original.date) })}` : ''}</span>{/if}
					{#if s.reason}<span>{t('Raison : {text}', { text: s.reason })}</span>{/if}
				</div>
			{/if}
		</section>
	{/if}
{/snippet}

{#snippet felt()}
	<section class="card" style="--o: 1">
		<div class="head"><h2>{t('Ton ressenti')}</h2><span>{s.logged_by ? t('noté par {name}', { name: s.logged_by }) : ''}</span></div>
		{#if s.rating !== null || s.feeling}
			<div class="felt">
				{#if s.rating !== null}<span class="score">{n(s.rating)}<small>{' '}/10</small></span>{/if}
				{#if s.feeling}<p>{s.feeling}</p>{/if}
			</div>
		{/if}
		{#if s.effort || s.tags.length}
			<p class="tags">
				{#if s.effort}<span class="pill">{t('Effort : {level}', { level: t(EFFORT_LABELS[s.effort]) })}</span>{/if}
				{#each s.tags as tag (tag)}<a class={['pill', TAG_TONES[tag]]} href="/seances?note={tag}">{t(TAG_LABELS[tag])}</a>{/each}
			</p>
		{/if}
		{#if s.rating === null && !s.feeling}<Ask label={t('Raconte ta séance')} text={t('J’ai fini ma séance « {title} ». Pose-moi tes questions, puis note mon ressenti dans Sentes.', { title: `${s.title}, ${longDate(s.date)}` })} />{/if}
		{#if s.companions.length}
			<p class="company">{#each together as { value, href }, i (i)}{#if href}<a {href}>{value}</a>{:else}{value}{/if}{/each}</p>
		{/if}
		{#if s.context}<p class="muted">{s.context}</p>{/if}
		{#if s.coach}<div class="adapted"><strong class="small">{t('Le mot du coach')}</strong><span>{s.coach}</span></div>{/if}
		{#if data.reward && !data.reward.raceReplay}<button type="button" class="btn plain" onclick={relive}>{t('Revoir mon bilan')}</button>{/if}
	</section>
{/snippet}

{#if data.reward && celebrating}<SessionEnd reward={data.reward} onclose={closeEnd} />{/if}
<div class="cols">
	<div class="col">
		{#if data.reward?.raceReplay}<button type="button" class="btn" onclick={relive}>{t('Revivre ma course')}</button>{/if}
		{#each s.activities as a, i (a.id)}<Recording activity={a} track={data.tracks[i]} line={null} part="figures" />{/each}
		{#if s.done && !s.activities.length && figures.length}<section class="card"><Stats items={figures} /></section>{/if}
		{#each data.reps as set (set.block)}<div class="stack" style="--o: 2"><Reps {set} block={s.blocks[set.block]} /></div>{/each}
		{#if !planLast}{@render plan()}{/if}
		{#each data.circuits as { index, circuit, rounds, done } (index)}
			<section class="card sleep" style="--o: {s.done ? 4 : 0}">
				<div class="head"><h2>{circuit.name}</h2><span>{done !== null ? tn(done, '{done} tour sur {total}', '{done} tours sur {total}', { done, total: rounds }) : `${tn(rounds, '{n} tour', '{n} tours')}, ${t('{n} s de pause', { n: circuit.rest_s })}`}</span></div>
				<ul class="rows plain">
					{#each circuit.exercises as e, i (i)}<li class="row"><span>{e.name}</span><span class="muted">{e.seconds ? `${e.seconds} s` : (e.reps ?? '')}{e.per_side ? ` ${t('par côté')}` : ''}</span></li>{/each}
				</ul>
				{#if circuit.note}<p class="muted">{circuit.note}</p>{/if}
			</section>
		{/each}
		{#if data.circuits.length && data.circuits.some((c) => c.done === null)}<a class={['btn', { plain: s.done }]} style="--o: {s.done ? 4 : 0}" href="/seance/{s.id}/renfo">{t('Suivre le renfo')}</a>{/if}
		{#if bare}{@render nutrition()}{/if}
		{#if s.activities.length}
			<div class="stack" style="--o: 5">{#each s.activities as a, i (a.id)}<Recording activity={a} track={data.tracks[i]} line={data.lines[i]} part="rest" />{/each}</div>
		{/if}
	</div>
	<div class="col">
		{#if s.done}{@render felt()}{/if}
		{#if data.before && last}
			<section class="card" style="--o: 1">
				<h2>{t('La dernière fois')}</h2>
				<div class="rows lines">
					<LinkRow href="/seance/{last.id}" title={last.title} sub={[shortDate(last.date), last.effort ? t('effort {level}', { level: t(EFFORT_LABELS[last.effort]) }) : ''].filter(Boolean).join(' · ')} value={last.rating !== null ? `${n(last.rating)}/10` : undefined} />
					{#each data.before.watch as { tag, count } (tag)}
						<LinkRow href="/seances?note={tag}" title={t(TAG_LABELS[tag])} sub={t('Dernières séances du même type')} value={t('{done} sur {total}', { done: count, total: data.before.of })} />
					{/each}
				</div>
			</section>
		{/if}
		{#if !bare}{@render nutrition()}{/if}
		{#if s.zones}<div class="stack" style="--o: 6"><Zones zones={s.zones} easy={s.easy} bounds={data.bounds} /></div>{/if}
		{#if planLast}{@render plan()}{/if}
		{#if !s.done && s.type !== 'Repos'}
			{const what = $derived(`${s.title}, ${longDate(s.date)}`)}
			<div class="stack" style="--o: 3">
				<Ask label={t('Adapter cette séance')} text={t('Je veux adapter ma séance Sentes « {title} ». Voici pourquoi :', { title: what })} />
				{#if !s.blocks.length}<Ask label={t('Détailler cette séance')} text={t('Détaille ma séance Sentes « {title} » bloc par bloc, avec les allures ou la fréquence cardiaque.', { title: what })} />{/if}
			</div>
		{/if}
	</div>
</div>

<style>
	ol { list-style: none; padding: 0; }
	ol li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 14px; padding: 11px 0; }
	.figures { text-align: right; color: var(--muted); max-width: 190px; }
	.wide { grid-column: 1 / -1; }
	.done { color: var(--rec); font-weight: 550; }
	.adapted { display: flex; flex-direction: column; gap: 3px; background: var(--soft); border-radius: 14px; padding: 12px 14px; }
	.felt { display: flex; align-items: center; gap: 16px; }
	.tags { display: flex; flex-wrap: wrap; gap: 6px; }
	.tried { padding-top: 12px; border-top: 1px solid var(--line); }
	.tags .pill { padding-block: 8px; text-decoration: none; }
	.company { font-weight: 550; }
	.company a { padding-block: 12px; text-underline-offset: 3px; }
	.score { flex: none; font-size: 44px; line-height: 1; font-weight: 700; letter-spacing: -0.04em; }
	.score small { font-size: 17px; color: var(--muted); letter-spacing: 0; }
	ul { padding-left: 18px; }
	.plain { list-style: none; padding: 0; }
	.plain .row { min-height: 44px; }
</style>
