<script lang="ts">
	import { t, tn } from '#lib/i18n/index.js';
	import { afterNavigate } from '$app/navigation';
	import { onDestroy } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { capitalize, dayMonth, longDate, monthYear } from '#lib/dates.js';
	import type { Skill } from '#lib/rewards.js';
	import { usual } from '#lib/map/habits.js';
	import { busiest } from '#lib/map/fog.js';
	import { slice } from '#lib/route.js';
	import type { Activity, ExploredMap, LinePoint, SessionType, Track } from '#lib/types.js';
	import { defaultFigures, figuresOf, figuresOfMap, figuresOfWeek, MOST_FIGURES, type Total } from './figures.js';
	import { isHilly } from '../terrain.js';
	import { hiddenNear, withoutEnds, withoutPlaces } from './privacy.js';
	import { drawStory, HEIGHT, isMap, isSticker, photoDecodeSize, usesPhoto, WIDTH, type Look, type Story } from './story.js';

	interface Props {
		outing?: { activity: Activity; title: string; type: SessionType | null; line: LinePoint[] | null; track: Track | null } | null;
		week?: { start: string; skills: Skill[]; total: Total } | null;
		/** The map that uncovers itself, all of it or one outing's share. */
		explored?: ExploredMap | null;
		/** Where to go back to when the page was opened directly. */
		back: string;
	}
	let { outing = null, week = null, explored = null, back }: Props = $props();
	type Tab = 'story' | 'sticker' | 'levels';

	let canvas: HTMLCanvasElement;
	let picker: HTMLInputElement;
	const thumbnails = $state<Partial<Record<Look, HTMLCanvasElement>>>({});
	const weekTitle = () => {
		const passed = week?.skills.flatMap((s) => s.levels.filter((l) => l.fresh)).length ?? 0;
		return passed ? tn(passed, '{n} palier de plus', '{n} paliers de plus') : t('Mes paliers');
	};
	// svelte-ignore state_referenced_locally -- starting points the runner then edits
	const titles = $state({ outing: outing?.title ?? explored?.outing?.title ?? (explored?.habits ? t('Mes chemins fétiches') : t('Ma carte')), levels: weekTitle() });
	// svelte-ignore state_referenced_locally
	const chosen = $state<{ outing: string[]; levels: string[] }>({
		outing: outing ? defaultFigures(outing.activity) : ['fresh', 'found', 'total', 'passes', 'boulevards'],
		levels: ['sessions', week?.total.distance_m ? 'distance' : 'gain', 'duration']
	});
	// svelte-ignore state_referenced_locally
	let tab = $state<Tab>(outing || explored ? 'story' : 'levels');
	const picked = $state<Partial<Record<Tab, Look>>>({});
	let hideEnds = $state(true);
	let dark = $state(false);
	let photo = $state.raw<ImageBitmap | null>(null);
	let focus = $state.raw<[number, number]>([0.5, 0.5]);
	let file = $state.raw<File | null>(null);
	let missingMap = $state(false);
	let message = $state('');
	let canShare = $state(false);
	let canCopy = $state(false);
	let fromApp = $state(false);
	afterNavigate(({ from }) => (fromApp = from !== null));

	const line = $derived(outing?.line ?? null);
	const parts = (lines: [number, number][][]) => (hideEnds && explored ? lines.flatMap((l) => withoutPlaces(l, explored.ends)) : lines);
	/** What to frame: the runner's usual ground, or the area with the most paths. */
	const ground = () => {
		const usually = explored?.habits ? parts(usual(explored.habits)) : [];
		return usually.length ? usually : parts(busiest(explored!.known));
	};
	const route = $derived<(readonly [number, number, ...unknown[]])[][]>(
		explored ? (explored.outing ? parts([explored.outing.line.map(([lon, lat]) => [lon, lat])]) : ground())
		: !line ? [] : hideEnds ? withoutEnds(line) : [line]
	);
	const mapped = $derived.by((): Story['explored'] => {
		if (!explored) return null;
		const { outing: run, known, places, ends } = explored;
		const hidden = hideEnds ? hiddenNear(ends) : () => false;
		return {
			known: parts(known), fresh: run ? parts(run.fresh.map(([from, to]) => slice(run.line, from, to))) : [],
			trodden: explored.habits && { steps: explored.habits.steps, paths: explored.habits.paths.flatMap((p) => parts([p.line]).map((line) => ({ ...p, line }))) },
			places: (run ? run.places : places).filter((p) => !hidden([p.lon, p.lat]))
		};
	});
	/** Enough up and down to make a skyline. */
	const relief = $derived.by(() => {
		const heights = outing?.track?.points.map((p) => p[1]) ?? [];
		return heights.length > 20 && Math.max(...heights) - Math.min(...heights) >= 15;
	});
	const tabs = $derived<[Tab, string][]>([['story', 'Story'], ['sticker', 'Stickers'], ...(week ? [['levels', t('Paliers')]] as [Tab, string][] : [])]);
	/** A short outing can stay entirely within the hidden area: then there is no map to show. */
	const looks = $derived.by((): [Look, string][] => {
		const routed = route.length > 0;
		if (explored) return ((tab === 'story'
			? [['fog', explored.habits ? t('Carte') : t('Brume'), routed], ['fog-night', t('Nuit'), routed], ['poster', t('Affiche'), routed], ['landscape', t('Paysage'), true], ['photo', t('Photo'), true]]
			: [['sticker', routed ? t('Complet') : t('Ligne'), true], ['sticker-card', t('Étiquette'), true], ['sticker-route', t('Tracé'), routed], ['sticker-figures', t('Chiffres'), true]]
		) as [Look, string, boolean][]).filter(([, , fits]) => fits).map(([key, label]) => [key, label]);
		const list: [Look, string, boolean][] = {
			story: [['map', t('Carte'), routed], ['poster', t('Affiche'), true], ['relief', t('Relief'), relief], ['landscape', t('Paysage'), true], ['night', t('Nuit'), routed], ['photo', t('Photo'), true]],
			sticker: [['sticker', routed ? t('Complet') : t('Ligne'), true], ['sticker-card', t('Étiquette'), true], ['sticker-route', t('Tracé'), routed], ['sticker-figures', t('Chiffres'), true], ['sticker-relief', t('Relief'), relief]],
			levels: [['levels', t('Paysage'), true], ['levels-photo', t('Photo'), true], ['levels-sticker', t('Sticker'), true]]
		}[tab] as [Look, string, boolean][];
		return list.filter(([, , fits]) => fits).map(([key, label]) => [key, label]);
	});
	const shown = $derived(looks.find(([key]) => key === picked[tab])?.[0] ?? looks[0][0]);
	const subject = $derived(tab === 'levels' ? 'levels' : 'outing');
	const available = $derived(tab === 'levels' ? (week ? figuresOfWeek(week.total) : []) : outing ? figuresOf(outing.activity) : explored ? figuresOfMap(explored) : []);
	const figures = $derived(available.filter((f) => chosen[subject].includes(f.key)));
	const titled = $derived(!isSticker(shown) || shown === 'sticker-card');
	const when = $derived(subject === 'levels' && week
		? t('Semaine du {date}', { date: dayMonth(week.start) })
		: outing ? [capitalize(longDate(outing.activity.date)), outing.activity.place].filter(Boolean).join(' · ')
		: explored?.outing ? capitalize(longDate(explored.outing.date))
		: explored?.months.length ? t('Depuis {date}', { date: monthYear(`${explored.months.at(-1)!.month}-01`) }) : '');
	const story = $derived<Omit<Story, 'look'>>({
		title: titles[subject], when, figures, route, explored: mapped, photo, focus, dark, ends: !hideEnds && route.length > 0 && !(explored && !explored.outing),
		track: outing?.track ?? null, hilly: outing ? isHilly(outing.activity) : false, type: outing?.type ?? null, skills: week?.skills ?? []
	});

	$effect(() => {
		const probe = new File([''], 'sentes.png', { type: 'image/png' });
		// On a computer, a file to keep is more useful than the system's share panel.
		canShare = matchMedia('(pointer: coarse)').matches && Boolean(navigator.canShare?.({ files: [probe] }));
		canCopy = typeof ClipboardItem !== 'undefined' && Boolean(navigator.clipboard?.write);
	});

	$effect(() => {
		const wanted = { ...story, look: shown };
		const name = `sentes-${subject === 'levels' ? `${t('paliers')}-${week?.start}` : outing?.activity.date ?? [t('carte'), explored?.outing?.date].filter(Boolean).join('-')}`;
		let stale = false;
		file = null;
		message = '';
		void (async () => {
			try {
				const drawing = await drawStory(canvas, wanted, () => !stale);
				if (!drawing) return;
				missingMap = drawing.missingMap;
				// Ready before the tap: Safari only shares files straight from one.
				const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, drawing.type, 0.92));
				if (stale) return;
				if (!blob) throw new Error('No picture');
				file = new File([blob], `${name}.${drawing.type === 'image/png' ? 'png' : 'jpg'}`, { type: drawing.type });
			} catch (error) {
				console.error(error);
				if (!stale) message = t('L’image n’a pas pu être créée. Recharge la page pour réessayer.');
			}
		})();
		return () => { stale = true; };
	});

	/** The small pictures to choose from, a moment after the last change. */
	let scratch: HTMLCanvasElement | undefined;
	$effect(() => {
		const wanted = story, keys = looks.map(([key]) => key);
		let stale = false;
		const timer = setTimeout(async () => {
			scratch ??= document.createElement('canvas');
			for (const look of keys) {
				const drawn = await drawStory(scratch, { ...wanted, look }, () => !stale, { sketch: true }).catch(() => null);
				const small = thumbnails[look];
				if (stale || !drawn || !small) continue;
				const inset = isSticker(look) ? 10 : 0;
				const scale = Math.min((small.width - 2 * inset) / scratch.width, (small.height - 2 * inset) / scratch.height);
				const [w, h] = [scratch.width * scale, scratch.height * scale];
				const ctx = small.getContext('2d')!;
				ctx.clearRect(0, 0, small.width, small.height);
				ctx.imageSmoothingQuality = 'high';
				ctx.drawImage(scratch, (small.width - w) / 2, (small.height - h) / 2, w, h);
			}
		}, 150);
		return () => { stale = true; clearTimeout(timer); };
	});

	function choose(next: Look) {
		picked[tab] = next;
		if (usesPhoto(next) && !photo) picker.click();
	}
	async function load() {
		const chosenFile = picker.files?.[0];
		picker.value = '';
		if (!chosenFile) return;
		try {
			// Its size alone: decode() here would unpack the whole picture, which is what this avoids.
			const probe = new Image();
			const url = URL.createObjectURL(chosenFile);
			await new Promise((resolve, reject) => {
				probe.onload = resolve;
				probe.onerror = reject;
				probe.src = url;
			}).finally(() => URL.revokeObjectURL(url));
			// Decode at what the canvas needs, not at the full sensor size:
			// a 48 MP photo takes 183 MB in memory, where the picture needs 8 MB.
			const size = photoDecodeSize(probe.naturalWidth, probe.naturalHeight);
			const next = await createImageBitmap(chosenFile, {
				resizeWidth: size.width,
				resizeHeight: size.height,
				resizeQuality: 'high'
			});
			if (left) return next.close();
			photo?.close();
			photo = next;
			focus = [0.5, 0.5];
		} catch {
			message = t('Cette photo ne s’ouvre pas ici. Essaie avec un JPEG ou un PNG.');
		}
	}

	let left = false;
	onDestroy(() => {
		left = true;
		photo?.close();
	});
	const toggle = (key: string) => (chosen[subject] = chosen[subject].includes(key) ? chosen[subject].filter((k) => k !== key) : [...chosen[subject], key]);

	/** Slides the photo under its frame. */
	function drag(event: PointerEvent) {
		if (!usesPhoto(shown) || !photo || !event.buttons) return;
		const scale = Math.max(WIDTH / photo.width, HEIGHT / photo.height);
		const ratio = WIDTH / canvas.clientWidth;
		const move = (at: number, by: number, spare: number) => (spare > 1 ? Math.min(1, Math.max(0, at - (by * ratio) / spare)) : at);
		focus = [move(focus[0], event.movementX, photo.width * scale - WIDTH), move(focus[1], event.movementY, photo.height * scale - HEIGHT)];
	}

	async function share() {
		if (!file) return;
		try {
			await navigator.share({ files: [file] });
		} catch (error) {
			if ((error as Error).name !== 'AbortError') message = t('Le partage n’a pas abouti. Réessaie, ou enregistre l’image.');
		}
	}
	async function copy() {
		if (!file) return;
		try {
			await navigator.clipboard.write([new ClipboardItem({ 'image/png': file })]);
			message = t('Image copiée. Colle-la dans ta story.');
		} catch {
			message = t('La copie n’est pas possible ici. Enregistre l’image à la place.');
		}
	}
	function save() {
		if (!file) return;
		const link = document.createElement('a');
		link.href = URL.createObjectURL(file);
		link.download = file.name;
		link.click();
		setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
	}
</script>

<svelte:head><title>{t('Partager')} · Sentes</title></svelte:head>

<div class="screen">
	<header>
		<a class="icon-btn" href={back} aria-label={t('Retour')} onclick={(e) => { if (fromApp) { e.preventDefault(); history.back(); } }}><Icon name="back" size={20} /></a>
		<h1>{t('Partager')}</h1>
	</header>

	<div class={['stage', { clear: isSticker(shown), bright: dark }]}>
		<canvas
			bind:this={canvas} width={WIDTH} height={HEIGHT} aria-label={t('Aperçu de l’image à partager')}
			class={{ movable: usesPhoto(shown) && photo }} onpointerdown={(e) => e.currentTarget.setPointerCapture(e.pointerId)} onpointermove={drag}
		></canvas>
	</div>

	<main>
		{#if outing || explored}
			<div class="tabs" role="group" aria-label={t('Quoi partager')}>
				{#each tabs as [key, label] (key)}<button type="button" aria-pressed={tab === key} onclick={() => (tab = key)}>{label}</button>{/each}
			</div>
		{/if}
		<div class="looks" role="group" aria-label={t('Style')}>
			{#each looks as [key, label] (key)}
				<button type="button" aria-pressed={shown === key} onclick={() => choose(key)}>
					<canvas class={{ clear: isSticker(key), bright: dark }} bind:this={thumbnails[key]} width="152" height={tab === 'sticker' ? 152 : 270}></canvas>{label}
				</button>
			{/each}
		</div>
		<input bind:this={picker} type="file" accept="image/*" hidden onchange={load} />
		{#if usesPhoto(shown)}
			<div class="line">
				<p class="small muted">{photo ? t('Glisse la photo pour la cadrer.') : t('Choisis une photo de ta sortie. Elle reste sur ton appareil.')}</p>
				<button type="button" class="chip" onclick={() => picker.click()}>{photo ? t('Changer') : t('Choisir')}</button>
			</div>
		{:else if isSticker(shown)}
			<div class="line">
				<p class="small muted">{t('Fond transparent, à poser sur ta vidéo ou ta photo dans Instagram.')}</p>
				<div class="pair" role="group" aria-label={t('Couleur du sticker')}>
					<button type="button" class="chip" aria-pressed={!dark} onclick={() => (dark = false)}>{t('Clair')}</button>
					<button type="button" class="chip" aria-pressed={dark} onclick={() => (dark = true)}>{t('Foncé')}</button>
				</div>
			</div>
		{:else if missingMap && isMap(shown)}
			<p class="small muted" role="status">{t('Le fond de carte n’a pas répondu. Ton tracé reste visible.')}</p>
		{/if}

		{#if titled}
			<label>{t('Titre')}<input bind:value={titles[subject]} maxlength="80" autocomplete="off" /></label>
		{/if}
		{#if shown !== 'sticker-route'}
			<fieldset>
				<legend>{t('Chiffres')} <span class="muted">{t('{n} au maximum', { n: MOST_FIGURES })}</span></legend>
				{#each available as f (f.key)}
					<button type="button" class="chip" aria-pressed={chosen[subject].includes(f.key)} disabled={!chosen[subject].includes(f.key) && figures.length >= MOST_FIGURES} onclick={() => toggle(f.key)}>{f.label}</button>
				{/each}
			</fieldset>
		{/if}
		{#if (line || explored) && tab !== 'levels'}
			<label class="switch">
				<span>{explored && !explored.outing ? t('Masquer les départs et les arrivées') : t('Masquer le départ et l’arrivée')}<span class="small muted">{t('Pour ne pas montrer où tu habites.')}</span></span>
				<input type="checkbox" role="switch" bind:checked={hideEnds} />
			</label>
			{#if !route.length}<p class="small muted">{explored && !explored.outing ? t('Ta carte reste trop près de tes départs pour montrer ses chemins.') : t('Cette sortie reste trop près de son départ pour montrer son tracé.')}</p>{/if}
		{/if}

		<footer>
			<p class="small" role="status">{message}</p>
			<div>
				{#if canShare}<button type="button" class="btn" disabled={!file} onclick={share}>{t('Partager')}</button>
				{:else}<button type="button" class="btn" disabled={!file} onclick={save}>{t('Télécharger l’image')}</button>{/if}
				{#if canCopy && file?.type !== 'image/jpeg'}<button type="button" class="btn plain" disabled={!file} onclick={copy}>{t('Copier')}</button>{/if}
			</div>
		</footer>
	</main>
</div>

<style>
	:global(.page:has(.screen)) { max-width: none; }
	.screen { min-height: 100dvh; display: flex; flex-direction: column; }
	header { display: flex; align-items: center; gap: 4px; padding: calc(8px + env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) 4px max(6px, env(safe-area-inset-left)); }
	header .icon-btn { background: none; }
	h1 { font-size: 20px; }
	.stage { display: grid; place-items: center; height: min(50dvh, 560px); padding: 6px max(16px, env(safe-area-inset-right)) 10px max(16px, env(safe-area-inset-left)); }
	canvas { display: block; }
	.stage canvas { max-width: 100%; max-height: 100%; min-height: 0; border-radius: 18px; box-shadow: 0 0 0 1px #0000000f, 0 10px 34px #172f4726; }
	/* A stand-in for the picture underneath. */
	.clear { background: conic-gradient(#66737d 25%, #73808a 0 50%, #66737d 0 75%, #73808a 0) 0 0 / 22px 22px; }
	.clear.bright { background-image: conic-gradient(#e3e8ec 25%, #f3f5f7 0 50%, #e3e8ec 0 75%, #f3f5f7 0); }
	.stage.clear { background: none; }
	.stage.clear canvas { border-radius: 14px; box-shadow: none; padding: 18px; background: conic-gradient(#66737d 25%, #73808a 0 50%, #66737d 0 75%, #73808a 0) 0 0 / 22px 22px; }
	.stage.clear.bright canvas { background-image: conic-gradient(#dfe5e9 25%, #eff2f4 0 50%, #dfe5e9 0 75%, #eff2f4 0); }
	.movable { cursor: grab; touch-action: none; }
	.movable:active { cursor: grabbing; }
	main {
		--panel-left: max(16px, env(safe-area-inset-left));
		--panel-right: max(16px, env(safe-area-inset-right));
		gap: 18px;
		padding: 8px var(--panel-right) 0 var(--panel-left);
	}
	fieldset { display: flex; flex-wrap: wrap; gap: 8px; min-width: 0; margin: 0; padding: 0; border: 0; }
	legend, label { font-size: 14px; font-weight: 600; }
	legend { padding: 0 0 8px; }
	legend span { font-weight: 450; margin-left: 4px; }
	.tabs { display: flex; gap: 3px; padding: 3px; border-radius: 13px; background: var(--soft); }
	.tabs button { flex: 1; min-height: 44px; border: 0; border-radius: 10px; background: none; color: var(--muted); font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; }
	.tabs [aria-pressed='true'] { background: var(--card); color: var(--ink); box-shadow: 0 1px 4px #0000001c; }
	.looks { flex: none; display: flex; gap: 10px; margin: 0 calc(-1 * var(--panel-right)) 0 calc(-1 * var(--panel-left)); padding: 4px var(--panel-right) 4px var(--panel-left); overflow-x: auto; scrollbar-width: none; }
	.looks button { flex: none; display: grid; justify-items: center; gap: 7px; padding: 0; border: 0; background: none; color: var(--muted); font: inherit; font-size: 12px; cursor: pointer; }
	.looks canvas { width: 66px; max-width: none; max-height: none; border-radius: 11px; box-shadow: inset 0 0 0 1px #0000001a; background-size: 14px 14px; }
	.looks [aria-pressed='true'] { color: var(--ink); font-weight: 650; }
	.looks [aria-pressed='true'] canvas { outline: 2.5px solid var(--accent); outline-offset: 2px; }
	.pair { flex: none; display: flex; gap: 6px; }
	.chip { min-height: 44px; padding: 0 15px; border: 1.5px solid transparent; border-radius: 12px; background: var(--soft); color: var(--ink); font: inherit; font-size: 14px; font-weight: 550; cursor: pointer; }
	.chip[aria-pressed='true'] { border-color: var(--effort); background: var(--effort-soft); color: var(--effort); }
	.chip:disabled { opacity: 0.45; cursor: default; }
	.line { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
	label input:not([type='checkbox']) { margin-top: 8px; font-weight: 450; }
	.switch { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 48px; cursor: pointer; }
	.switch span span { display: block; font-weight: 450; }
	.switch input { appearance: none; flex: none; width: 50px; min-height: 30px; height: 30px; margin: 0; padding: 0; border: 0; border-radius: 15px; background: var(--field); cursor: pointer; transition: background 0.18s; }
	.switch input::after { content: ''; display: block; width: 24px; height: 24px; margin: 3px; border-radius: 50%; background: #fff; transition: transform 0.18s; }
	.switch input:checked { background: var(--rec); }
	.switch input:checked::after { transform: translateX(20px); }
	footer { position: sticky; bottom: 0; z-index: 1; margin: auto calc(-1 * var(--panel-right)) 0 calc(-1 * var(--panel-left)); padding: 10px var(--panel-right) max(14px, env(safe-area-inset-bottom)) var(--panel-left); background: var(--bg); }
	footer p:not(:empty) { padding-bottom: 8px; }
	footer div { display: flex; gap: 8px; }
	footer .btn { flex: 1; }
	footer .btn.plain { flex: 0 0 auto; }

	@media (min-width: 860px), (orientation: landscape) and (max-height: 500px) {
		.screen { display: grid; grid-template: auto minmax(0, 1fr) / minmax(0, 1fr) min(420px, 46%); height: 100dvh; }
		header { grid-area: 1 / 2; padding: 20px max(24px, env(safe-area-inset-right)) 8px 12px; background: var(--card); }
		h1 { font-size: 26px; }
		.stage { grid-area: 1 / 1 / 3 / 2; height: 100dvh; padding: 36px 36px max(36px, env(safe-area-inset-bottom)) max(36px, env(safe-area-inset-left)); }
		main { --panel-left: 24px; --panel-right: max(24px, env(safe-area-inset-right)); grid-area: 2 / 2; overflow-y: auto; gap: 22px; padding-top: 14px; background: var(--card); }
		.looks { flex-wrap: wrap; margin: 0; padding: 0; gap: 12px 9px; overflow: visible; }
		.looks canvas { width: 54px; }
		footer { padding-block: 12px max(24px, env(safe-area-inset-bottom)); background: var(--card); }
	}
	@media (prefers-reduced-motion: reduce) { .switch input, .switch input::after { transition: none; } }
</style>
