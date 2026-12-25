<script lang="ts">
	import { t } from '#lib/i18n/index.js';
	let { text, label }: { text: string; label: string } = $props();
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

<button type="button" class="btn soft" onclick={copy} aria-live="polite">
	{state === 'done' ? t('Copié') : state === 'failed' ? t('Copie refusée, sélectionne le texte') : label}
</button>
