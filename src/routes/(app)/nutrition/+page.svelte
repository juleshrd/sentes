<script lang="ts">
	import { t, tn } from '#lib/i18n/index.js';
	import { capitalize, longDate, shortDate } from '#lib/dates.js';
	import { exact as n, num } from '#lib/format.js';
	import { PRODUCT_LABELS, symptomLabel } from '#lib/labels.js';
	import Ask from '#lib/components/Ask.svelte';
	import Bars from '#lib/components/Bars.svelte';
	import Header from '#lib/components/Header.svelte';

	let { data } = $props();
	const recent = $derived(data.done.filter((test) => test.gh !== null).slice(0, 6).reverse());
	/** What comes back in several tests, and at which rates. */
	const symptoms = $derived.by(() => {
		const told = data.done.filter((test) => test.symptoms !== null);
		return [...Map.groupBy(told.flatMap((test) => [...new Set(test.symptoms)].map((symptom) => ({ symptom, gh: test.gh }))), (s) => s.symptom)]
			.filter(([, tests]) => tests.length > 1).sort((a, b) => b[1].length - a[1].length)
			.map(([symptom, tests]) => ({ symptom, tests: tests.length, of: told.length, rates: tests.flatMap((s) => s.gh ?? []).sort((a, b) => a - b) }));
	});
	const grams = $derived(data.upcoming?.planned_min ? Math.round((data.upcoming.planned_gh! * data.upcoming.planned_min) / 60) : null);
</script>

<Header title={t('Nutrition')} sub={t('Entraîner le ventre comme les jambes')} back="/course" />

<div class="cols even">
	<div class="col">
		<section class="card food">
			<div class="level">
				<div><span class="big">{data.best ?? '–'}</span> g/h<span class="small muted">{t('meilleur débit bien passé')}</span></div>
				<div><span class="big">{data.goal}</span> g/h<span class="small muted">{t('objectif')}</span></div>
			</div>
			<div class="meter"><span style:width="{Math.min(100, (100 * (data.best ?? 0)) / data.goal)}%"></span></div>
			<p><strong>{t('Prochain palier : {n} g/h.', { n: data.next.gh })}</strong> {data.next.why}</p>
		</section>
		<section class="card" style="--o: 4">
			<div class="head"><h2>{t('Tests passés')}</h2><span>{data.done.length || ''}</span></div>
			{#if recent.length > 1}
				<Bars tone="food" max={Math.max(data.goal, ...recent.map((test) => test.gh ?? 0))} bars={recent.map((test) => ({ label: shortDate(test.date), value: test.gh, text: String(test.gh), strong: (test.gut ?? 0) >= 6 }))} />
				<p class="small muted">{t('En g/h. Couleur pleine : ventre à 6/10 ou plus.')}</p>
			{/if}
			{#each symptoms as s (s.symptom)}
				<p class="again"><strong>{capitalize(symptomLabel(s.symptom))}</strong> {t('dans {n} tests sur {total}', { n: s.tests, total: s.of })}{s.rates.length > 1 ? `, ${s.rates[0] === s.rates.at(-1) ? t('à {n} g/h', { n: s.rates[0] }) : t('entre {low} et {high} g/h', { low: s.rates[0], high: s.rates.at(-1)! })}` : ''}</p>
			{/each}
			<div class="rows">
				{#each data.done as test (test.session_id)}
					<a class="row" href="/seance/{test.session_id}">
						<span><span class="strong">{test.gh !== null ? `${test.gh} g/h` : t('débit non noté')}{test.planned_gh ? `, ${t('visé {n}', { n: n(test.planned_gh) })}` : ''}</span><span class="small muted">{shortDate(test.date)}, {test.title}{test.symptoms?.length ? `. ${capitalize(test.symptoms.map(symptomLabel).join(', '))}` : ''}</span></span>
						<span class="pill {test.gut === null ? '' : test.gut >= 6 ? 'rec' : 'effort'}">{test.gut !== null ? t('ventre {n}', { n: n(test.gut) }) : t('sans note')}</span>
					</a>
				{:else}<p class="muted" style="padding-top: 14px">{t('Après ta prochaine sortie longue, raconte à ton assistant ce que tu as pris et comment ton ventre a suivi.')}</p>{/each}
			</div>
		</section>
	</div>
	<div class="col">
		{#if data.upcoming}
			<a class="card" style="text-decoration: none; --o: 1" href="/seance/{data.upcoming.session_id}">
				<div class="head"><h2>{t('Prochain test')}</h2><span>{capitalize(longDate(data.upcoming.date))}</span></div>
				<p>{t('{title}, à', { title: data.upcoming.title })} <strong>{n(data.upcoming.planned_gh!)} g/h</strong>{grams ? `, ${t('soit {n} g à emporter', { n: grams })}` : ''}.</p>
				{#if data.upcoming.plan}<p class="muted">{data.upcoming.plan}</p>{/if}
			</a>
		{/if}
		<section class="card" style="--o: 3">
			<div class="head"><h2>{t('Mes produits')}</h2><span>{data.products.length || ''}</span></div>
			{#if data.products.length}
				<div class="rows">
					{#each data.products as p (p.id)}
						<details>
							<summary class="row">
								<span><span class="strong">{p.name}</span><span class="small muted">{[t(PRODUCT_LABELS[p.kind]), p.brand, p.carbs_g !== null ? t('{n} g de glucides', { n: n(p.carbs_g) }) : p.kind === 'electrolytes' ? '' : t('glucides à compléter')].filter(Boolean).join(', ')}</span></span>
								<span class="right">
									{#if p.gut !== null}<span class="pill food">{t('ventre {n}', { n: n(p.gut) })}</span>{:else}<span class="pill">{p.tests ? t('testé') : t('à tester')}</span>{/if}
									{#if p.stock !== null}<span class="small muted">{p.stock ? t('reste {n}', { n: num(p.stock, p.stock % 1 ? 1 : 0) }) : t('épuisé')}</span>{/if}
								</span>
							</summary>
							<p class="small muted more">
								{[
									p.serving ? t('Portion : {text}', { text: p.serving }) : '',
									p.ratio ? t('glucose/fructose {ratio}', { ratio: p.ratio }) : '',
									p.sodium_mg !== null ? t('{n} mg de sodium', { n: num(p.sodium_mg) }) : '',
									p.caffeine_mg ? t('{n} mg de caféine', { n: num(p.caffeine_mg) }) : '',
									p.tests ? tn(p.tests, '{n} test, dernier le {date}', '{n} tests, dernier le {date}', { date: shortDate(p.last!) }) : t('Jamais testé en sortie'),
									p.symptom_counts.length ? t('symptômes : {list}', { list: p.symptom_counts.map(({ symptom, tests }) => (tests > 1 ? t('{symptom} ({n} tests)', { symptom: symptomLabel(symptom), n: tests }) : symptomLabel(symptom))).join(', ') }) : ''
								].filter(Boolean).join('. ')}.
								{p.note ?? ''}
							</p>
						</details>
					{/each}
				</div>
			{/if}
			<Ask label={t('Ajouter un produit')} text={t('Voici la photo d’un produit nutrition. Ajoute-le dans Sentes avec ses glucides et mon stock.')} />
		</section>
	</div>
</div>

<style>
	.again { padding: 10px 12px; border-radius: 12px; background: var(--soft); }
	.level { display: flex; justify-content: space-between; gap: 12px; color: var(--muted); }
	.level > :last-child { text-align: right; }
	.level .small { display: block; }
	.big { font-size: 44px; line-height: 1; font-weight: 700; letter-spacing: -0.04em; color: var(--ink); }
	summary { list-style: none; cursor: pointer; }
	summary::-webkit-details-marker { display: none; }
	.right { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; }
	.right .pill { align-self: flex-end; }
	.more { padding-bottom: 12px; }
</style>
