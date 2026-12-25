<script lang="ts">
	/** The levels at a glance: one bar per skill, filled by what is passed. */
	import type { Skill } from '#lib/rewards.js';
	let { skills }: { skills: Skill[] } = $props();
</script>

<span class="bars" aria-hidden="true">
	{#each skills as s (s.key)}<span style:--part="{(100 * (s.passed + s.fill * 0.9)) / s.levels.length}%"></span>{/each}
</span>

<style>
	.bars { display: flex; gap: 4px; width: 58px; height: 46px; }
	.bars span { flex: 1; border-radius: 4px; background: linear-gradient(to top, var(--rec) var(--part), var(--soft) var(--part)); }
</style>
