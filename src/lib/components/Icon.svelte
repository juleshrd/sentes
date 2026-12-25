<script module lang="ts">
	const PATHS = {
		day: '<path d="M3 19h18M5 15a7 7 0 0 1 14 0M12 2v2M3 6l1.5 1.5M21 6l-1.5 1.5M2 14h1M21 14h1"/>',
		more: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3.5"/>',
		close: '<path d="m6 6 12 12M6 18 18 6"/>',
		flag: '<path d="M5 21V4c6-4 8 4 15 0v10c-7 4-9-4-15 0"/>',
		plan: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/>',
		food: '<path d="M9 3h6v3l1.5 3v9.5a2.5 2.5 0 0 1-2.5 2.5h-4a2.5 2.5 0 0 1-2.5-2.5V9L9 6Z"/><path d="M7.5 13h9"/>',
		form: '<path d="M3 13h4l3-7 4 12 3-5h4"/>',
		race: '<path d="M3 19 9.5 8l4 6 2.5-4L21 19Z"/>',
		route: '<circle cx="6" cy="18.5" r="2"/><circle cx="18" cy="5.5" r="2"/><path d="M8 18.5h7.5a3.2 3.2 0 0 0 0-6.4h-7a3.3 3.3 0 0 1 0-6.6H16"/>',
		session: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 1.8M9.5 2.5h5M12 2.5V6M18 6.5l1.2 1.2"/>',
		strength: '<path d="M8 12h8M5.5 7.5v9M8 6v12M16 6v12M18.5 7.5v9M3 10.5v3M21 10.5v3"/>',
		treadmill: '<path d="M3 19.5h18M4 16.5l12.5-1.8L19 5h-3.5"/><circle cx="10.5" cy="4" r="1.3"/><path d="m7 13 2.2-2.2L9.8 7l-2.7 1.2M9.2 10.8l2.6 2M9.8 7l2.6 2.2"/>',
		run: '<circle cx="14.5" cy="4.5" r="1.7"/><path d="m5 20 3.8-4.2 1.4-2.6M16 20l-1.6-4.6-3.2-2.7 1.6-5.2-4.3 1.3-1.6 3M12.8 7.5l2.4 3.2 3.3.6"/>',
		stairs: '<path d="M3 20h4.5v-4.5H12V11h4.5V6.5H21"/>',
		swim: '<path d="M3 15c2-1.8 4-1.8 6 0s4 1.8 6 0 4-1.8 6 0M3 19.5c2-1.8 4-1.8 6 0s4 1.8 6 0 4-1.8 6 0"/><circle cx="17.5" cy="9" r="1.8"/><path d="m5.5 11.5 5-5 4.5 5"/>',
		bike: '<circle cx="6" cy="16" r="3.5"/><circle cx="18" cy="16" r="3.5"/><path d="m6 16 3.5-7h5.5l3 7M9.5 9l3 7L15 9M8 6.5h3M15 9l-.8-3H17"/>',
		back: '<path d="m14 6-6 6 6 6"/>',
		next: '<path d="m10 6 6 6-6 6"/>',
		check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
		share: '<path d="M12 15V4M8 7.5 12 3.5l4 4"/><path d="M8 11H7a2 2 0 0 0-2 2v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5a2 2 0 0 0-2-2h-1"/>',
		layers: '<path d="m12 4 9 5-9 5-9-5Z"/><path d="m3.5 13.5 8.5 4.7 8.5-4.7"/>',
		frame: '<path d="M4 9V6a2 2 0 0 1 2-2h3M15 4h3a2 2 0 0 1 2 2v3M20 15v3a2 2 0 0 1-2 2h-3M9 20H6a2 2 0 0 1-2-2v-3"/>',
		settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'
	};
	export type IconName = keyof typeof PATHS;
</script>

<script lang="ts">
	let { name, size = 24 }: { name: IconName; size?: number } = $props();
</script>

<svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
	<!-- eslint-disable-next-line svelte/no-at-html-tags -- fixed strings from this file -->
	{@html PATHS[name]}
</svg>
