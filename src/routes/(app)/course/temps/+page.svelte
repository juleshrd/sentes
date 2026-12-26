<script lang="ts">
	import { shortDate } from '#lib/dates.js';
	import { clock, duration, num } from '#lib/format.js';
	import { t } from '#lib/i18n/index.js';
	import Header from '#lib/components/Header.svelte';
	import LinkRow from '#lib/components/LinkRow.svelte';
	import RaceCurves from '#lib/components/RaceCurves.svelte';

	let { data } = $props();
	const TONES = ['effort', 'sleep', 'rec', 'food'] as const;
	const min = (minutes: number) => duration(minutes * 60);
	let hidden = $state<number[]>([]);
	const drawn = $derived(data.races.filter((r) => r.estimate).map((r, i) => ({ ...r, n: i + 1, tone: TONES[i % TONES.length] })));
	const others = $derived(data.races.filter((r) => !r.estimate));
	const shown = $derived(drawn.filter((r) => !hidden.includes(r.id) && r.line.length));
	const toggle = (id: number) => (hidden = hidden.includes(id) ? hidden.filter((h) => h !== id) : [...hidden, id]);
	/** Faster is less time. */
	const change = (by: number | null) => {
		if (by === null) return '';
		return Math.abs(by) < 3 ? t('stable en 4 semaines') : by < 0 ? t('{time} de moins en 4 semaines', { time: min(-by) }) : t('{time} de plus en 4 semaines', { time: min(by) });
	};
	const WHY = $derived({
		distance: t('Distance inconnue : donne-la à ton assistant.'),
		short: t('Moins d’une heure et demie d’effort : tes sorties tranquilles ne disent pas à quelle allure tu la courras.'),
		outings: t('Pas encore assez de sorties : il en faut cinq de 40 minutes ou plus en quatre mois.')
	});
</script>

<Header title={t('Mes temps de course')} sub={t('Ce que tu ferais aujourd’hui, d’après tes sorties')} back="/course" />

<div class="cols">
	<div class="col">
		{#if drawn.length}
			<section class="card" style="--o: 1">
				<nav class="views" aria-label={t('Période')}>
					{#each [{ key: 'mois', label: t('4 semaines') }, { key: 'semestre', label: t('6 mois') }, { key: 'annee', label: t('1 an') }] as v (v.key)}
						<a href="?vue={v.key}" aria-current={v.key === data.view ? 'true' : undefined} data-sveltekit-noscroll data-sveltekit-replacestate data-sveltekit-keepfocus>{v.label}</a>
					{/each}
				</nav>
				<div class="head"><h2>{t('Allure estimée')}</h2><span>{t('par km, arrêts compris')}</span></div>
				{#if shown.length}
					<RaceCurves lines={shown.map((r) => ({ n: r.n, tone: r.tone, points: r.line.map((p) => ({ date: p.date, value: p.pace_s })) }))}
						to={data.date} format={clock} step={[10, 15, 30, 60, 120, 300]}
						label={t('Allure estimée de tes courses au fil du temps')} />
				{:else}<p class="muted">{t('Choisis au moins une course.')}</p>{/if}
				<div class="chips">
					{#each drawn as r (r.id)}<button type="button" class={r.tone} aria-pressed={!hidden.includes(r.id)} onclick={() => toggle(r.id)}><span>{r.n}</span>{r.name}</button>{/each}
				</div>
			</section>
		{/if}
	</div>
	<div class="col">
		{#if data.races.length}
			<section class="card" style="--o: 2">
				<h2>{t('Mes courses prévues')}</h2>
				<div class="rows lines" data-sveltekit-reload>
					{#each drawn as r (r.id)}
						<a class="race" href="/course/{r.id}">
							<span class="strong">{r.name}</span>
							<span class="range">{t('{low} à {high}', { low: min(r.estimate!.low), high: min(r.estimate!.high) })}</span>
							<span class="small muted">{[shortDate(r.date), `${num(r.km!)} km`, r.gain_m === null ? t('D+ inconnu, compté à plat') : t('{n} m D+', { n: num(r.gain_m) }), change(r.estimate!.change_min)].filter(Boolean).join(' · ')}</span>
						</a>
					{/each}
					{#each others as r (r.id)}<LinkRow href="/course/{r.id}" title={r.name} sub={WHY[r.missing!]} />{/each}
				</div>
			</section>
		{:else}
			<section class="card" style="--o: 2"><p class="muted">{t('Aucune course à venir')}</p></section>
		{/if}
		<section class="card" style="--o: 3">
			<h2>{t('D’où viennent ces temps')}</h2>
			<p class="muted">{t('Chaque sortie de 40 minutes ou plus est ramenée à la distance et au dénivelé de ta course. Les plus longues, les plus récentes et tes courses comptent davantage. La fourchette se resserre quand tes sorties s’approchent de la longueur de la course.')}</p>
			<p class="muted">{t('La fourchette est faite pour contenir ton temps réel quatre fois sur cinq. La chaleur, la boue, la nuit et un départ trop rapide n’y sont pas comptés.')}</p>
		</section>
	</div>
</div>

<style>
	.views { display: grid; grid-template-columns: repeat(3, 1fr); padding: 3px; border-radius: 13px; background: var(--soft); }
	.views a { display: grid; place-items: center; min-height: 44px; border-radius: 10px; color: var(--muted); font-weight: 550; text-decoration: none; }
	.views [aria-current] { background: var(--card); color: var(--ink); box-shadow: var(--surface); }
	.chips { display: flex; flex-wrap: wrap; gap: 8px; }
	.chips button { display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 6px 14px 6px 8px; border: 0; border-radius: 22px; background: var(--soft); color: var(--muted); font: inherit; font-size: 15px; font-weight: 550; letter-spacing: inherit; text-align: left; cursor: pointer; }
	.chips span { flex: none; display: grid; place-items: center; width: 24px; height: 24px; border-radius: 50%; border: 2px solid var(--c); font-size: 13px; font-weight: 650; }
	.chips [aria-pressed='true'] { color: var(--ink); }
	.chips [aria-pressed='true'] span { background: var(--c); color: var(--card); }
	.race { display: block; padding: 12px 0; color: inherit; text-decoration: none; }
	.race > * { display: block; }
	.range { font-size: 22px; font-weight: 650; letter-spacing: -0.035em; line-height: 1.35; }
	@media (hover: hover) { .race:hover .strong { color: var(--effort); } }
</style>
