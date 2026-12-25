<script lang="ts">
	import { t } from '#lib/i18n/index.js';
	/** Sentes is used with an assistant: a sentence ready to paste there, instead of an instruction to write one. */
	let { label, text }: { label: string; text: string } = $props();
	let state = $state<'idle' | 'done' | 'failed'>('idle');
	async function copy() {
		try {
			await navigator.clipboard.writeText(text);
			state = 'done';
		} catch {
			state = 'failed';
		}
		setTimeout(() => (state = 'idle'), 2500);
	}
</script>

<button type="button" onclick={copy}>
	<span class="text"><span class="label">{label}</span><span class="small muted">{state === 'failed' ? t('Copie refusée, sélectionne le texte') : t('« {text} »', { text })}</span></span>
	<span class="copy small" aria-live="polite">{state === 'done' ? t('Copié') : t('Copier')}</span>
</button>

<style>
	button { display: flex; align-items: center; gap: 12px; width: 100%; padding: 12px 12px 12px 16px; border: 1px dashed var(--field); border-radius: 14px; background: none; color: inherit; font: inherit; letter-spacing: inherit; text-align: left; cursor: pointer; }
	.text { flex: 1; min-width: 0; user-select: text; -webkit-user-select: text; }
	.text > * { display: block; }
	.label { font-weight: 600; }
	.copy { flex: none; display: grid; place-items: center; min-height: 36px; padding: 0 13px; border-radius: 9px; background: var(--soft); font-weight: 580; }
	@media (hover: hover) { button:hover .copy { background: var(--ink); color: var(--card); } }
</style>
