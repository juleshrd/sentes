/**
 * Loads the map library, only when a map comes on screen. It is served as published,
 * under its own name, so that the service worker can leave it out of the installation.
 */
import mainUrl from 'maplibre-gl/dist/maplibre-gl.mjs?url';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

export async function loadMapLibre(): Promise<typeof import('maplibre-gl')> {
	const [engine] = await Promise.all([import(/* @vite-ignore */ mainUrl), import('maplibre-gl/dist/maplibre-gl.css')]);
	engine.setWorkerUrl(workerUrl);
	return engine;
}
