<script lang="ts">
	import { t, type Message } from '#lib/i18n/index.js';
	import { drawPoster, type Poster } from '#lib/share/wrapped.js';
	import type { Wrapped, WrappedMap } from '#lib/types.js';

	let { data, map }: { data: Wrapped; map: WrappedMap | null } = $props();
	const LOOKS: [Poster, Message][] = [['year', 'Bilan'], ['days', 'Calendrier'], ['paths', 'Chemins']];
	const looks = $derived(LOOKS.filter(([key]) => key !== 'paths' || map));
	let kind = $state<Poster>('year');
	let canvas: HTMLCanvasElement;
	let file = $state.raw<File | null>(null);
	let failed = $state(false);
	let canShare = $state(false);

	$effect(() => {
		const probe = new File([''], 'sentes.png', { type: 'image/png' });
		canShare = matchMedia('(pointer: coarse)').matches && Boolean(navigator.canShare?.({ files: [probe] }));
	});
	$effect(() => {
		const [wanted, year, paths] = [kind, data, map];
		let stale = false;
		file = null;
		failed = false;
		void (async () => {
			try {
				if (!(await drawPoster(canvas, wanted, year, paths, () => !stale))) return;
				// Ready before the tap: Safari only shares files straight from one.
				const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
				if (!stale && blob) file = new File([blob], `sentes-wrapped-${year.year}-${wanted}.png`, { type: 'image/png' });
			} catch (error) {
				console.error(error);
				if (!stale) failed = true;
			}
		})();
		return () => { stale = true; };
	});

	async function send() {
		if (!file) return;
		if (canShare) return void navigator.share({ files: [file] }).catch(() => {});
		const link = document.createElement('a');
		link.href = URL.createObjectURL(file);
		link.download = file.name;
		link.click();
		setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
	}
</script>

<canvas bind:this={canvas} width="1080" height="1920" aria-label={t('Aperçu de l’image à partager')}></canvas>
<div class="side">
	<div class="looks" role="group" aria-label={t('Style')}>
		{#each looks as [key, label] (key)}<button type="button" aria-pressed={kind === key} onclick={() => (kind = key)}>{t(label)}</button>{/each}
	</div>
	<button type="button" class="send" disabled={!file} onclick={send}>{canShare ? t('Partager') : t('Télécharger l’image')}</button>
	<p class="small" role="status">{failed ? t('L’image n’a pas pu être créée. Recharge la page pour réessayer.') : t('Départs et arrivées masqués, aucun nom de lieu.')}</p>
</div>

<style>
	canvas { display: block; justify-self: center; max-width: 100%; max-height: 100%; min-height: 0; border-radius: 18px; box-shadow: 0 10px 40px #0006; }
	.side { display: flex; flex-direction: column; align-items: center; gap: 12px; }
	.looks { display: flex; gap: 6px; }
	button { min-height: 44px; padding: 0 16px; border: 0; border-radius: 12px; background: #ffffff1f; color: inherit; font: inherit; font-weight: 600; cursor: pointer; }
	.looks [aria-pressed='true'] { background: #fff; color: #14100e; }
	.send { min-width: 240px; min-height: 50px; background: #ff915c; color: #1d0b03; }
	.send:disabled { opacity: 0.6; }
	p { opacity: 0.7; text-align: center; }
</style>
