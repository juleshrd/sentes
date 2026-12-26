<script lang="ts">
	import { t, type Message } from '#lib/i18n/index.js';
	import Fold from './Fold.svelte';

	let { publicKey }: { publicKey: string } = $props();
	let status = $state<'checking' | 'install' | 'unsupported' | 'blocked' | 'off' | 'on'>('checking');
	let busy = $state(false);
	let note = $state<{ text: Message; ok: boolean } | null>(null);
	let registration: ServiceWorkerRegistration | undefined;
	let subscription: PushSubscription | null = null;

	const send = (path: string, method: string, body: unknown) =>
		fetch(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((response) => {
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			return response;
		});
	const encode = (key: ArrayBuffer | null) =>
		btoa(String.fromCharCode(...new Uint8Array(key ?? []))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
	const decode = (key: string) => Uint8Array.from(atob(key.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

	$effect(() => void look().catch(() => (status = 'off')));

	async function look() {
		if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) {
			// An iPad calls itself a Mac, but no Mac has a touch screen.
			const apple = /iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
			status = apple ? 'install' : 'unsupported';
			return;
		}
		registration = await navigator.serviceWorker.ready;
		subscription = await registration.pushManager.getSubscription();
		if (Notification.permission === 'denied') status = 'blocked';
		else if (!subscription) status = 'off';
		else if (encode(subscription.options.applicationServerKey) !== publicKey) {
			// Made for another installation of Sentes: its messages would be refused.
			await subscription.unsubscribe();
			status = 'off';
		} else {
			await send('/notifications', 'POST', subscription);
			status = 'on';
		}
	}

	async function act(job: () => Promise<void>, problem: Message) {
		busy = true;
		note = null;
		try {
			await job();
		} catch {
			if (Notification.permission === 'denied') status = 'blocked';
			else note = { text: problem, ok: false };
		}
		busy = false;
	}

	const turnOn = () => act(async () => {
		// First thing after the tap: Safari only asks for permission then.
		subscription = await registration!.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: decode(publicKey) });
		await send('/notifications', 'POST', subscription);
		status = 'on';
	}, 'Impossible de les activer pour le moment. Réessaie dans un instant.');

	const turnOff = () => act(async () => {
		await send('/notifications', 'DELETE', { endpoint: subscription!.endpoint });
		await subscription!.unsubscribe();
		status = 'off';
	}, 'L’app n’a pas pu répondre. Réessaie dans un instant.');

	const test = () => act(async () => {
		const { outcome } = await (await send('/notifications/essai', 'POST', { endpoint: subscription!.endpoint })).json();
		if (outcome === 'sent') note = { text: 'Essai envoyé. Il arrive dans quelques secondes.', ok: true };
		else if (outcome === 'failed') note = { text: 'L’essai n’est pas parti. Réessaie dans un instant.', ok: false };
		else {
			await subscription!.unsubscribe();
			status = 'off';
			note = { text: 'Cet appareil ne reçoit plus les notifications. Active-les à nouveau.', ok: false };
		}
	}, 'L’essai n’est pas parti. Réessaie dans un instant.');
</script>

<Fold id="notifications" title={t('Notifications')} note={status === 'on' ? t('activées ici') : ''}>
	<p class="muted">{t('Un message dès qu’une activité arrive de ta montre, pour voir tes paliers et la raconter à chaud. Sentes regarde toutes les 5 minutes de 6 h à 22 h, toutes les heures la nuit. Et un seul message si ta montre n’est plus reliée.')}</p>
	{#if status === 'install'}<p>{t('Sur iPhone et iPad, ouvre Sentes dans Safari, touche Partager puis « Sur l’écran d’accueil ». Ouvre l’app depuis son icône et reviens ici.')}</p>
	{:else if status === 'unsupported'}<p>{t('Ce navigateur ne sait pas recevoir de notifications.')}</p>
	{:else if status === 'blocked'}<p class="error">{t('Les notifications de Sentes sont bloquées. Autorise-les dans les réglages de ton appareil ou du navigateur, puis reviens ici.')}</p>
	{:else if status === 'on'}
		<button type="button" class="btn" disabled={busy} onclick={test}>{t('Envoyer un essai')}</button>
		<button type="button" class="btn plain" disabled={busy} onclick={turnOff}>{t('Désactiver')}</button>
	{:else}<button type="button" class="btn" disabled={busy || status === 'checking'} onclick={turnOn}>{t('Activer sur cet appareil')}</button>{/if}
	{#if note}<p class={note.ok ? 'strong' : 'error'} role="status">{t(note.text)}</p>{/if}
</Fold>
