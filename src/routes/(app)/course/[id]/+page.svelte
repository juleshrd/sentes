<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { dayMonth, fullDate } from '#lib/dates.js';
	import { clock, duration, exact, num, raceTime } from '#lib/format.js';
	import { t, tn } from '#lib/i18n/index.js';
	import { keepOffline } from '#lib/offline.js';
	import { HALF_KM } from '#lib/terrain.js';
	import Ask from '#lib/components/Ask.svelte';
	import Header from '#lib/components/Header.svelte';
	import RaceCurves from '#lib/components/RaceCurves.svelte';
	import RaceProfile from '#lib/components/RaceProfile.svelte';
	import RouteMap from '#lib/components/RouteMap.svelte';
	import Stats from '#lib/components/Stats.svelte';

	let { data, form } = $props();
	const race = $derived(data.race);
	const route = $derived(data.route);
	const fuel = $derived(data.fuel);
	type Point = (typeof data.points)[number];
	type Moment = NonNullable<Point['arrive']>;

	const KINDS = $derived({ aid: t('Ravito'), water: t('Point d’eau'), crew: t('Assistance'), check: '' });
	const min = (minutes: number) => duration(minutes * 60);
	const at = ({ time, day }: Moment) => (day ? t('{time}, +{n} j', { time, n: day }) : time);
	const quantity = (item: { product: string; quantity: number }) => `${exact(item.quantity)} × ${item.product}`;
	/** Numbered as on the profile. */
	const marks = $derived(data.points.flatMap((p, i) => (p.role === 'point' ? [{ n: i, km: p.km }] : [])));
	const gain = $derived(race.gain_m ?? route?.gain_m ?? null);
	const road = $derived(data.road);
	const stats = $derived(road ? [
		...(data.length_km ? [{ value: num(data.length_km, data.length_km % 1 >= 0.05 ? 1 : 0), unit: 'km', label: t('distance') }] : []),
		...(data.goal_min ? [{ value: raceTime(data.goal_min), label: data.times_from === 'target' ? t('visées') : t('aujourd’hui, environ') }] : []),
		...(data.pace_s ? [{ value: clock(data.pace_s), unit: '/km', label: t('à tenir') }] : [])
	] : [
		...(data.length_km ? [{ value: num(data.length_km, data.length_km % 1 >= 0.05 ? 1 : 0), unit: 'km', label: t('distance') }] : []),
		...(gain ? [{ value: num(gain), unit: 'm', label: t('D+') }] : []),
		...(data.start ? [{ value: data.start, label: t('départ') }] : []),
		...(race.time_limit_min ? [{ value: min(race.time_limit_min), label: t('barrière') }] : [])
	]);
	const climbs = $derived((route?.climbs ?? []).map((c) => ({ ...c, hr: null, duration_s: 0 })));
	const tested = $derived(fuel.tested && t('Ton meilleur test : {n} g/h pendant {time}, le {date}.', { n: fuel.tested.gh, time: min(fuel.tested.minutes), date: dayMonth(fuel.tested.date) }));
	/** A rate held for an hour says little about the seventh. */
	const beyond = $derived(fuel.tested && data.goal_min && data.goal_min > fuel.tested.longest_min * 2 ? t('Ta course est prévue pour {time} : au-delà de ce test, c’est l’inconnu.', { time: min(data.goal_min) }) : '');

	const estimate = $derived(data.estimate);
	const VERDICTS = $derived({
		too_fast: { tone: 'effort', label: t('trop rapide aujourd’hui') }, bold: { tone: 'food', label: t('ambitieux') },
		realistic: { tone: 'rec', label: t('réaliste') }, safe: { tone: 'rec', label: t('prudent') }
	});
	/** To the second when the race is short enough for it to count. */
	const passing = (minutes: number) => (data.goal_min! < 150 ? clock(minutes * 60) : duration(minutes * 60));
	const signed = (minutes: number) => `${minutes > 0 ? '+' : '−'}${min(Math.abs(minutes))}`;

	/** In the week of the race, its passing times and cues matter more than what could still be changed. */
	const soon = $derived(data.prepared && data.in_days >= 0 && data.in_days <= 7);
	/** A long page: its parts, in the order they come. */
	const sections = $derived(([
		['temps', t('Temps'), estimate || race.target_min || road], ['parcours', t('Parcours'), route],
		['passages', t('Passages'), road ? data.passages.length : true], ['nutrition', t('Nutrition'), true],
		['consignes', t('Consignes'), data.advice.length], ['sac', road ? t('À emporter') : t('Le sac'), data.gear.length]
	] as [string, string, unknown][]).filter(([, , there]) => there).sort((a, b) => (soon ? RACE_WEEK.indexOf(a[0]) - RACE_WEEK.indexOf(b[0]) : 0)));
	const RACE_WEEK = ['passages', 'consignes', 'parcours', 'nutrition', 'sac', 'temps'];

	let input: HTMLInputElement;
	let sending = $state(false);
	let kept = $state(false);
	onMount(async () => {
		kept = await keepOffline([`/course/${race.id}`]);
	});
</script>

{#snippet deposit(label: string, style: string)}
	<form method="post" action="?/gpx" enctype="multipart/form-data" {@attach enhance(() => {
		sending = true;
		return async ({ update }) => {
			await update();
			sending = false;
			// The copy kept for the race must hold the new course.
			kept = await keepOffline([`/course/${race.id}`]);
		};
	})}>
		<label class={['btn', style]}>
			{sending ? t('Lecture du tracé…') : label}
			<!-- No accept filter: phones do not know the GPX type, and would grey the file out. -->
			<input bind:this={input} class="hidden" name="file" type="file" disabled={sending} onchange={() => input.files?.length && input.form?.requestSubmit()} />
		</label>
		{#if form && 'message' in form}<p class="error" role="alert">{form.message}</p>{/if}
		{#if form && 'others' in form && form.others}<p class="small muted" role="status">{t('Ce fichier contient plusieurs parcours : le plus proche de la distance de ta course a été gardé.')}</p>{/if}
	</form>
{/snippet}

<Header title={race.name} sub={[fullDate(race.date), race.place].filter(Boolean).join(', ')} back="/course" />

{#snippet passages()}
		{#if data.passages.length}
			<section class="card" id="passages" style="--o: {soon ? 1 : 3}">
				<div class="head"><h2>{t('Tes passages')}</h2><span>{data.start ? t('départ à {time}', { time: data.start }) : ''}</span></div>
				{#if data.times_from === 'estimate'}<p class="muted">{t('Calculés sur ton temps le plus probable, {time}, tant que tu n’as pas de temps visé.', { time: raceTime(data.goal_min!) })}</p>{/if}
				<div class="rows">
					{#each data.passages as p (`${p.km} ${p.name}`)}
						<div class="passage">
							<span class="strong">{p.name ?? (Math.abs(p.km - HALF_KM) < 0.01 ? t('Semi') : `${p.km} km`)}</span>
							<span class="small muted">{[...p.take, p.cutoff ? t('Barrière {time}', { time: p.cutoff }) : ''].filter(Boolean).join(', ')}</span>
							<span class="strong">{passing(p.min)}</span>
						</div>
					{/each}
				</div>
			</section>
		{/if}
		{#if road && !data.prepared}
			<section class="card" style="--o: 4">
				<h2>{t('Préparer cette course')}</h2>
				<p>{t('Ton assistant y ajoute tes gels d’après tes tests nutrition, et deux ou trois consignes pour le jour J.')}</p>
				<Ask label={t('Demander ma fiche')} text={t('Prépare ma fiche de course pour « {race} » dans Sentes : allure, gels d’après mes tests et consignes.', { race: race.name })} />
			</section>
		{/if}
{/snippet}

{#if data.prepared && sections.length > 2}
	<nav class="toc phone-only" aria-label={t('Dans cette fiche')}>{#each sections as [id, label] (id)}<a href="#{id}">{label}</a>{/each}</nav>
{/if}
<div class="cols">
	<div class="col">
		<section class="card" style="--o: 1">
			{#if stats.length}<Stats items={stats} />{/if}
			{#if race.goal}<p>{race.goal}</p>{/if}
			{#if race.note}<p class="muted">{race.note}</p>{/if}
			{#if kept && data.prepared}<p class="small muted">{t('Fiche gardée sur cet appareil : elle s’ouvre aussi sans réseau.')}</p>{/if}
		</section>

		{#if estimate || race.target_min || road}
			<section class="card" id="temps" style="--o: {soon ? 7 : 2}">
				{#if estimate}
					<div class="head"><h2>{t('Ton temps aujourd’hui')}</h2><a href="/course/temps">{t('Toutes mes courses')}</a></div>
					<p class="big">{t('{low} à {high}', { low: raceTime(estimate.low), high: raceTime(estimate.high) })}</p>
					<p class="muted">{estimate.stops_min ? t('Le plus probable : environ {time}, dont {stops} d’arrêts.', { time: raceTime(estimate.mid), stops: min(estimate.stops_min) }) : t('Le plus probable : environ {time}.', { time: raceTime(estimate.mid) })}</p>
					{#if estimate.from}<p class="small muted">{t('D’après « {name} », {km} km en {time} le {date}, et ton volume des dix dernières semaines. Tes footings ne disent pas ta vitesse.', { name: estimate.from.name, km: num(estimate.from.km, estimate.from.km % 1 >= 0.05 ? 1 : 0), time: clock(estimate.from.min * 60), date: dayMonth(estimate.from.date) })}</p>{/if}
					{#if !estimate.gain_known && !road}<p class="pill effort">{t('D+ inconnu : compté à plat, donc trop optimiste')}</p>{/if}
					{#if data.curve.line.length > 1}
						<RaceCurves lines={[{ tone: 'effort', points: data.curve.line.map((p) => ({ date: p.date, value: p.mid, low: p.low, high: p.high })) }]} to={data.curve.to} format={raceTime} step={[0.5, 1, 2, 5, 10, 30, 60, 120, 180, 300, 600]} label={t('Ton temps estimé pour cette course sur six mois')} />
					{/if}
					{#if estimate.moved.length}
						<h3>{t('Ce qui a compté depuis 4 semaines')}</h3>
						<div class="rows lines">
							{#each estimate.moved as o (o.id)}<div class="row"><span><span class="strong">{o.name}</span><span class="small muted">{dayMonth(o.date)} · {num(o.km, 1)} km</span></span><span class="shift">{signed(o.min)}</span></div>{/each}
						</div>
					{/if}
				{/if}
				<form method="post" action="?/target" {@attach enhance(() => async ({ update }) => {
					await update({ reset: false });
					kept = await keepOffline([`/course/${race.id}`]);
				})}>
					<div class="head"><label for="target">{t('Mon temps visé')}</label>{#if data.target}<span class="pill {VERDICTS[data.target].tone}">{VERDICTS[data.target].label}</span>{/if}</div>
					<div class="aim"><input id="target" name="target" autocomplete="off" placeholder={raceTime(estimate?.mid ?? 450)} value={race.target_min ? raceTime(race.target_min) : ''} /><button class="btn plain">{t('Enregistrer')}</button></div>
					{#if form && 'target' in form}<p class="error" role="alert">{form.target}</p>{/if}
				</form>
			</section>
		{/if}

		{#if road}<!-- Its passages stand in the other column. -->
		{:else if data.prepared}
			<section class="card" id="passages" style="--o: {soon ? 1 : 3}">
				<div class="head"><h2>{t('Passages et ravitos')}</h2>{#if data.times_from && data.length_km}<span>{data.stops_min ? t('dont {time} d’arrêts', { time: min(data.stops_min) }) : t('sans arrêt prévu')}</span>{/if}</div>
				{#if !data.times_from}<p class="muted">{t('Choisis un temps visé avec ton assistant pour voir tes heures de passage.')}</p>{:else if data.times_from === 'estimate'}<p class="muted">{t('Calculés sur ton temps le plus probable, {time}, tant que tu n’as pas de temps visé.', { time: min(data.goal_min!) })}</p>{/if}
				<ol>
					{#each data.points as p, i (i)}
						<li class={p.role === 'point' ? undefined : 'end'}>
							<span class="dot">{p.role === 'point' ? i : ''}</span>
							<div class="point">
								<div class="what">
									<span class="name">{p.name}</span>
									<span class="small muted">{[`km ${num(p.km, p.km % 1 ? 1 : 0)}`, p.role === 'point' ? KINDS[p.kind] : '', p.stop_min ? t('{n} min d’arrêt', { n: exact(p.stop_min) }) : ''].filter(Boolean).join(' · ')}</span>
								</div>
								{#if p.role === 'start'}{#if data.start}<span class="time">{data.start}</span>{/if}
								{:else if p.arrive}<span class="time">{at(p.arrive)}</span>
								{:else if p.arrive_min !== null}<span class="time">{min(p.arrive_min)}</span>{/if}
							</div>
							{#if p.cutoff || p.cutoff_min !== null}
								<p class={['pill', p.margin_min !== null && (p.margin_min < 20 ? 'effort' : 'rec')]}>
									{t('Barrière {time}', { time: p.cutoff ? at(p.cutoff) : min(p.cutoff_min!) })}{p.margin_min === null ? '' : p.margin_min < 0 ? ` · ${t('{time} trop tard', { time: min(-p.margin_min) })}` : ` · ${t('{time} d’avance', { time: min(p.margin_min) })}`}
								</p>
							{/if}
							{#if p.offers}<p class="small muted">{t('Sur place : {list}', { list: p.offers })}</p>{/if}
							{#if p.note}<p class="small">{p.note}</p>{/if}
							{#if p.leg}
								<div class="leg">
									<p class="small muted">{[`${num(p.leg.km, p.leg.km % 1 ? 1 : 0)} km`, p.leg.gain_m ? t('{n} m D+', { n: num(p.leg.gain_m) }) : '', p.leg.min !== null ? min(p.leg.min) : ''].filter(Boolean).join(' · ')}</p>
									{#if p.leg.take.length}
										<p class="take">{p.leg.take.map(quantity).join(', ')}</p>
									{/if}
									{#if p.leg.carbs_g !== null || p.leg.aim_g !== null || p.leg.fluid_ml}
										<p class="small food-text">{[
											p.leg.carbs_g !== null ? t('{n} g de glucides', { n: num(p.leg.carbs_g) }) : p.leg.aim_g !== null ? t('{n} g de glucides à prendre', { n: num(p.leg.aim_g) }) : '',
											p.leg.gh !== null ? `${p.leg.gh} g/h` : '',
											p.leg.fluid_ml ? t('{n} ml à boire', { n: num(p.leg.fluid_ml) }) : ''
										].filter(Boolean).join(' · ')}</p>
									{/if}
								</div>
							{/if}
						</li>
					{/each}
				</ol>
				{#if data.times_from && data.length_km}
					<p class="small muted">{[
						route?.profile.length ? t('Heures estimées d’après les pentes du tracé.') : t('Sans relief connu, les heures sont estimées comme sur du plat.'),
						data.fade_pct ? t('Allure prévue {n} % plus lente à la fin qu’au départ.', { n: exact(data.fade_pct) }) : t('Effort supposé égal du début à la fin.')
					].join(' ')}</p>
				{/if}
			</section>
		{:else}
			<section class="card" style="--o: 3">
				<h2>{t('Préparer cette course')}</h2>
				<p>{route
					? t('Le tracé est là. Demande maintenant ta fiche à ton assistant : heures de passage, ravitos, barrières, et quoi manger d’après tes tests.')
					: t('Dépose le GPX de la course, ou envoie-le à ton assistant. Il en tire tes heures de passage, tes ravitos et tes barrières, d’après tes tests nutrition.')}</p>
				{#if !route}{@render deposit(t('Déposer le GPX'), '')}{/if}
				<Ask label={t('Demander ma fiche')} text={route
					? t('Le GPX de « {race} » est dans Sentes. Analyse le tracé et prépare ma fiche de course, avec mes ravitos d’après mes tests.', { race: race.name })
					: t('Voici le GPX de « {race} ». Analyse le tracé et prépare ma fiche de course dans Sentes, avec mes ravitos d’après mes tests.', { race: race.name })} />
			</section>
		{/if}
	</div>

	<div class="col">
		{#if road}{@render passages()}{/if}
		{#if route}
			<section class="card" id="parcours" style="--o: 2">
				<div class="head"><h2>{t('Le parcours')}</h2><span>{route.climbs.length ? tn(route.climbs.length, '{n} montée', '{n} montées') : ''}</span></div>
				{#if route.profile.length}<RaceProfile {route} {marks} />{:else}<p class="muted">{t('Ce tracé ne contient pas l’altitude.')}</p>{/if}
				<div class="map"><RouteMap line={route.line} {climbs} /></div>
				{@render deposit(t('Changer de tracé'), 'plain')}
			</section>
		{/if}
		{#if data.prepared}
			<section class="card food" id="nutrition" style="--o: 4">
				<div class="head"><h2>{t('Nutrition')}</h2>{#if fuel.verdict === 'tested'}<span class="pill food">{t('testé')}</span>{:else if fuel.verdict}<span class="pill effort">{fuel.verdict === 'above' ? t('au-dessus de tes tests') : t('jamais testé')}</span>{/if}</div>
				{#if fuel.planned_gh}<p class="rate"><strong>{exact(fuel.planned_gh)}</strong> g/h</p>{/if}
				<p class="muted">{tested ?? (fuel.planned_gh
					? t('Aucun test nutrition réussi pour l’instant : rien ne confirme ce débit.')
					: t('Aucun test nutrition réussi pour l’instant, donc pas de débit conseillé. Teste d’abord en sortie longue.'))} {beyond}</p>
				{#if fuel.products.length}
					<div class="rows lines">
						{#each fuel.products as item (item.product)}
							<div class="row">
								<span><span class="strong">{quantity(item)}</span><span class="small muted">{[item.serving ?? '', item.stock !== null && item.stock < item.quantity ? t('il t’en reste {n}', { n: exact(item.stock) }) : ''].filter(Boolean).join(', ')}</span></span>
								{#if item.saved}<span class="pill {item.tests ? 'food' : 'effort'}">{item.gut !== null ? t('ventre {n}', { n: exact(item.gut) }) : item.tests ? t('testé') : t('jamais testé')}</span>{/if}
							</div>
						{/each}
					</div>
				{/if}
				{#if fuel.total_g !== null}<p class="small muted">{t('{n} g de glucides en tout, soit {rate} g/h.', { n: num(fuel.total_g), rate: fuel.real_gh ?? '–' })}</p>{/if}
			</section>
		{/if}
		{#if data.advice.length}
			<section class="card" id="consignes" style="--o: {soon ? 1 : 5}"><h2>{t('Consignes')}</h2><ul>{#each data.advice as line (line)}<li>{line}</li>{/each}</ul></section>
		{/if}
		{#if data.gear.length}
			<section class="card" id="sac" style="--o: 6"><h2>{road ? t('À emporter') : t('Dans le sac')}</h2><ul>{#each data.gear as line (line)}<li>{line}</li>{/each}</ul></section>
		{/if}
		{#if data.prepared}
			<div style="--o: 7"><Ask label={t('Ajuster ma fiche')} text={t('Revois ma fiche de course pour « {race} » dans Sentes : voici ce que je veux changer.', { race: race.name })} /></div>
			{#if !route && !road}<div style="--o: 8">{@render deposit(t('Déposer le GPX'), 'plain')}</div>{/if}
		{/if}
	</div>
</div>

<style>
	.passage { display: grid; grid-template-columns: 84px minmax(0, 1fr) auto; align-items: baseline; gap: 12px; padding: 12px 0; font-variant-numeric: tabular-nums; }
	.toc { display: flex; gap: 8px; margin: 0 -16px; padding: 3px 16px; overflow-x: auto; scrollbar-width: none; }
	.toc::-webkit-scrollbar { display: none; }
	.toc a { flex: none; display: grid; place-items: center; min-height: 44px; padding: 0 14px; border-radius: 12px; background: var(--card); box-shadow: var(--surface); font-weight: 550; text-decoration: none; }
	.head a { padding-block: 10px; margin-block: -10px; }
	.big { font-size: 30px; line-height: 1.15; font-weight: 680; letter-spacing: -0.045em; }
	h3 { font-size: 15px; font-weight: 600; }
	.shift { font-weight: 620; }
	.aim { display: flex; gap: 8px; margin-top: 8px; }
	.aim input { flex: 1; min-width: 0; }
	.head label { font-weight: 600; }
	.hidden { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
	label.btn { position: relative; }
	label.btn:focus-within { outline: 3px solid var(--sleep); outline-offset: 2px; }
	.map { height: 210px; border-radius: 12px; overflow: hidden; }
	ol { list-style: none; padding: 0; }
	ol > li { position: relative; display: flex; flex-direction: column; gap: 6px; padding: 0 0 20px 38px; }
	ol > li:not(:last-child)::before { content: ''; position: absolute; left: 12px; top: 26px; bottom: -2px; border-left: 2px solid var(--line); }
	ol > li:last-child { padding-bottom: 0; }
	.dot { position: absolute; left: 0; top: 0; display: grid; place-items: center; width: 26px; height: 26px; border-radius: 50%; background: var(--ink); color: var(--card); font-size: 13px; font-weight: 650; }
	.end > .dot { left: 5px; top: 5px; width: 16px; height: 16px; background: var(--card); border: 4px solid var(--effort); }
	.point { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
	.what { min-width: 0; }
	.what > * { display: block; }
	.name { font-size: 17px; font-weight: 620; letter-spacing: -0.025em; line-height: 1.45; }
	.time { flex: none; font-size: 22px; line-height: 1.2; font-weight: 660; letter-spacing: -0.035em; }
	.leg { margin-top: 4px; padding: 10px 14px; border-radius: 12px; background: var(--soft); }
	.take { font-weight: 600; }
	.food-text { color: var(--food); font-weight: 550; }
	.rate strong { font-size: 30px; line-height: 1; font-weight: 680; letter-spacing: -0.045em; }
	.rate { color: var(--muted); }
	.rate strong { color: var(--ink); }
	ul { padding-left: 18px; }
	ul li + li { margin-top: 8px; }
	@media (min-width: 1000px) and (min-height: 500px) { .map { height: 260px; } }
</style>
