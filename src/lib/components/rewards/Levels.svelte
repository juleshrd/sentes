<script lang="ts">
	/** The skills a race asks for, side by side, with the levels to pass from the ground up. */
	import { t } from '#lib/i18n/index.js';
	import { levelsInView, levelText, SKILL_LABELS, type Skill, type SkillKey } from '#lib/rewards.js';

	interface Props {
		skills: Skill[];
		/** How full the next levels were before: they fill up from there. */
		before?: Partial<Record<SkillKey, number>>;
		/** False while the levels marked `fresh` are still to be claimed. */
		claimed?: boolean;
		/** From 0 to 1, how far the claim is. */
		claim?: number;
		/** Skills whose next level lights up. */
		lit?: SkillKey[];
	}
	let { skills, before, claimed = true, claim = 0, lit = [] }: Props = $props();
	let settled = $state(false);
	$effect(() => {
		const timer = setTimeout(() => (settled = true), 350);
		return () => clearTimeout(timer);
	});

	const columns = $derived(skills.map((skill) => {
		const { key, levels, fill } = skill;
		const view = levelsInView(skill);
		const next = levels.find((l) => !l.passed);
		const pending = !claimed && levels.some((l) => l.fresh);
		return {
			key, passed: skill.passed, total: levels.length, above: view.above,
			cells: view.levels.map((l) => {
				const claiming = Boolean(l.fresh) && !claimed;
				const now = claiming || (l === next && !pending);
				return {
					...l, now, done: l.passed && !claiming, won: Boolean(l.fresh) && claimed && before !== undefined,
					fill: claiming ? Math.max(before?.[key] ?? 0, claim) : now ? (settled || !before ? fill : (levels.some((x) => x.fresh) ? 0 : (before[key] ?? 0))) : 0
				};
			})
		};
	}));
	const summary = $derived(columns.map((c) => {
		const next = c.cells.find((l) => l.now);
		return `${t(SKILL_LABELS[c.key])}, ${t('{done} paliers sur {total}', { done: c.passed, total: c.total })}${next ? `, ${t('prochain : {level}', { level: levelText(next) })}` : ''}`;
	}).join('. '));
</script>

<div class="levels" role="img" aria-label={summary}>
	{#each columns as c (c.key)}
		<div class="column">
			<span class="name">{t(SKILL_LABELS[c.key])}</span>
			{#each c.cells as l (l.id)}
				<div class={['level', { done: l.done, now: l.now, won: l.won, lit: l.now && lit.includes(c.key) }]} style:--fill={l.fill}>
					<span><b>{l.label}</b>{#if l.unit}<i>{l.unit}</i>{/if}</span>
				</div>
			{/each}
			<span class="above">{c.above ? `+${c.above}` : ''}</span>
		</div>
	{/each}
</div>

<style>
	.levels { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 6px; height: 100%; min-height: 264px; text-align: center; }
	.column { display: flex; flex-direction: column-reverse; gap: 5px; min-width: 0; container-type: inline-size; }
	.name { display: grid; place-items: start center; height: 34px; padding-top: 3px; font-size: 13px; line-height: 1.15; font-weight: 600; }
	.above { height: 16px; font-size: 13px; line-height: 16px; color: var(--muted); }
	.level {
		position: relative; flex: 1; display: grid; place-items: center; min-height: 40px; padding: 3px 5%; overflow: hidden;
		border-radius: 11px; background: var(--soft); color: var(--muted); font-size: 13px; line-height: 1.12; letter-spacing: -0.015em;
	}
	/* A narrow phone: long labels keep off the edges. */
	@container (max-width: 72px) {
		.level { font-size: 12px; letter-spacing: -0.03em; }
	}
	.level::before { content: ''; position: absolute; inset: 0; background: var(--effort-soft); transform: scaleY(var(--fill)); transform-origin: bottom; transition: transform 900ms cubic-bezier(0.2, 0.8, 0.3, 1); }
	.level span { position: relative; max-width: 100%; }
	b { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; padding-bottom: 1px; font-weight: 640; overflow-wrap: anywhere; }
	i { display: block; font-style: normal; }
	.now { background: var(--card); color: var(--effort); }
	.now::after { content: ''; position: absolute; inset: 0; border: 2px solid var(--accent); border-radius: inherit; }
	.done { background: var(--rec); color: var(--card); }
	.done::before { display: none; }
	.won { animation: won 620ms cubic-bezier(0.2, 1.7, 0.4, 1); }
	.lit { animation: lit 700ms ease-out; }
	@keyframes won { 0% { transform: scale(0.9); } 35% { transform: scale(1.17); } }
	@keyframes lit { 30% { transform: scale(1.09); box-shadow: 0 0 0 7px color-mix(in srgb, var(--accent) 34%, transparent); } }
	@media (prefers-reduced-motion: reduce) {
		.won, .lit { animation: none; }
		.level::before { transition: none; }
	}
</style>
