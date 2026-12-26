<script lang="ts">
	import { t, tn } from '#lib/i18n/index.js';
	import { dayMonth, shortDate } from '#lib/dates.js';
	import { duration, num } from '#lib/format.js';
	import { countdown } from '#lib/labels-base.js';
	import Ask from '#lib/components/Ask.svelte';
	import CalendarTabs from '#lib/components/CalendarTabs.svelte';
	import Header from '#lib/components/Header.svelte';
	import LinkRow from '#lib/components/LinkRow.svelte';
	import Season from '#lib/components/Season.svelte';
	let { data } = $props();
	const coming = $derived(data.races.filter((r) => r.in_days >= 0));
</script>

<Header title={t('Calendrier')} gear />
<CalendarTabs />

{#if data.weeks.length}<Season weeks={data.weeks} races={data.races} today={data.today} />
{:else}<section class="card"><h2>{t('Pas encore de plan')}</h2><p class="muted">{t('Parle de tes objectifs à ton assistant. Il te proposera un plan dans Sentes.')}</p></section>{/if}

<div class="cols even">
	<div class="col">
		{#if data.phases.length}
			<section class="card">
				<h2>{t('Les phases')}</h2>
				<div class="rows lines">
					{#each data.phases as phase (phase.from)}
						<LinkRow href="/plan?semaine={phase.from}" title={phase.name} value={tn(phase.weeks, '{n} semaine', '{n} semaines')}
							sub={t('{from} au {to}, jusqu’à {time} par semaine', { from: shortDate(phase.from), to: shortDate(phase.to), time: duration(phase.peak * 60) })} />
					{/each}
				</div>
			</section>
		{/if}
	</div>
	<div class="col">
		{#if coming.length}
			<section class="card">
				<h2>{t('Courses à venir')}</h2>
				<div class="rows lines">
					{#each coming as race (race.id)}
						<LinkRow href="/course" icon="flag" tone={race.main ? 'effort' : undefined} title={race.name} value={countdown(race.in_days)} sub="{dayMonth(race.date)}{race.distance_km ? `, ${num(race.distance_km)} km` : ''}" />
					{/each}
				</div>
			</section>
		{/if}
		<Ask label={t('Ajouter une course')} text={t('J’ai une nouvelle course à ajouter dans Sentes, voici le lien ou la date :')} />
	</div>
</div>
