/** The map's look: OpenStreetMap data drawn in the app's colours, or the French survey's own map. */
import { locale } from '../i18n/index.js';
import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl';
import { bounds, pointAt, slice } from '../route.js';
import type { Climb, LinePoint } from '../types.js';

export type Base = 'plan' | 'ign';
export interface View {
	base: Base;
	dark: boolean;
	line: LinePoint[];
	climbs: Climb[];
	/** The climb to bring out, if any. */
	focus: Climb | null;
	detailed: boolean;
}

const LIGHT = {
	ground: '#f1efea', wood: '#d9e4d0', grass: '#e6ebdc', town: '#ebe8e2', water: '#c3d9e6', building: '#e2ded6',
	road: '#ffffff', edge: '#dcd8cf', path: '#a8977b', rail: '#cdc9c1', text: '#65656d', halo: '#f7f6f3',
	ink: '#17171a', casing: '#ffffff', climb: '#e0561b', start: '#12805a'
};
const DARK: typeof LIGHT = {
	ground: '#141416', wood: '#17241d', grass: '#1a211c', town: '#1a1a1d', water: '#15293a', building: '#222226',
	road: '#2d2d33', edge: '#1b1b1e', path: '#6b604e', rail: '#2c2c31', text: '#9c9ca6', halo: '#141416',
	ink: '#f3f3f5', casing: '#0c0c0e', climb: '#ff8a55', start: '#4cc596'
};

const FONT = ['Noto Sans Regular'], BOLD = ['Noto Sans Bold'];
const name = (): ExpressionSpecification => ['coalesce', ['get', `name:${locale()}`], ['get', 'name']];
const zoom = (...stops: number[]) => ['interpolate', ['exponential', 1.5], ['zoom'], ...stops] as unknown as ExpressionSpecification;
const among = (key: string, ...values: string[]): ExpressionSpecification => ['match', ['get', key], values, true, false];

function plan(c: typeof LIGHT): LayerSpecification[] {
	const from = (layer: string) => ({ source: 'osm', 'source-layer': layer });
	const text = { 'text-color': c.text, 'text-halo-color': c.halo, 'text-halo-width': 1.4 };
	const surface: ExpressionSpecification = ['all', ['!=', ['get', 'brunnel'], 'tunnel'], ['==', ['geometry-type'], 'LineString']];
	return [
		{ id: 'town', type: 'fill', ...from('landuse'), filter: among('class', 'residential', 'commercial', 'industrial', 'retail'), paint: { 'fill-color': c.town } },
		{ id: 'grass', type: 'fill', ...from('landcover'), filter: among('class', 'grass', 'wetland'), paint: { 'fill-color': c.grass } },
		{ id: 'wood', type: 'fill', ...from('landcover'), filter: among('class', 'wood'), paint: { 'fill-color': c.wood } },
		{ id: 'pitch', type: 'fill', ...from('landuse'), filter: among('class', 'pitch', 'stadium', 'cemetery'), paint: { 'fill-color': c.grass } },
		{ id: 'water', type: 'fill', ...from('water'), filter: ['!=', ['get', 'brunnel'], 'tunnel'], paint: { 'fill-color': c.water } },
		{ id: 'stream', type: 'line', ...from('waterway'), filter: ['!=', ['get', 'brunnel'], 'tunnel'], paint: { 'line-color': c.water, 'line-width': zoom(10, 0.6, 16, 3) } },
		{ id: 'building', type: 'fill', ...from('building'), minzoom: 14, paint: { 'fill-color': c.building } },
		{ id: 'rail', type: 'line', ...from('transportation'), minzoom: 11, filter: ['all', surface, among('class', 'rail', 'transit')], paint: { 'line-color': c.rail, 'line-width': zoom(11, 0.6, 17, 2.5) } },
		// Paths and tracks matter more than roads here: dashed, and visible early.
		{ id: 'path', type: 'line', ...from('transportation'), minzoom: 12.5, filter: ['all', surface, among('class', 'path')], paint: { 'line-color': c.path, 'line-width': zoom(12.5, 0.6, 17, 2), 'line-dasharray': [2.5, 1.5], 'line-opacity': 0.8 } },
		{ id: 'track', type: 'line', ...from('transportation'), minzoom: 12, filter: ['all', surface, among('class', 'track')], paint: { 'line-color': c.path, 'line-width': zoom(12, 0.6, 17, 2.6), 'line-opacity': 0.65 } },
		{ id: 'minor-edge', type: 'line', ...from('transportation'), minzoom: 13, filter: ['all', surface, among('class', 'minor', 'service')], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.edge, 'line-width': zoom(13, 1.6, 17, 11) } },
		{ id: 'major-edge', type: 'line', ...from('transportation'), minzoom: 9, filter: ['all', surface, among('class', 'motorway', 'trunk', 'primary', 'secondary', 'tertiary')], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.edge, 'line-width': zoom(9, 1.4, 13, 4.5, 17, 17) } },
		{ id: 'minor', type: 'line', ...from('transportation'), minzoom: 12, filter: ['all', surface, among('class', 'minor', 'service')], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.road, 'line-width': zoom(12, 0.5, 13, 1, 17, 9) } },
		{ id: 'major', type: 'line', ...from('transportation'), minzoom: 6, filter: ['all', surface, among('class', 'motorway', 'trunk', 'primary', 'secondary', 'tertiary')], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.road, 'line-width': zoom(6, 0.5, 13, 3, 17, 14) } },
		{ id: 'border', type: 'line', ...from('boundary'), filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]], paint: { 'line-color': c.text, 'line-width': 1, 'line-dasharray': [4, 3], 'line-opacity': 0.5 } },
		{ id: 'road-name', type: 'symbol', ...from('transportation_name'), minzoom: 14, layout: { 'symbol-placement': 'line', 'text-field': name(), 'text-font': FONT, 'text-size': 11 }, paint: text },
		{ id: 'water-name', type: 'symbol', ...from('water_name'), minzoom: 11, filter: ['==', ['geometry-type'], 'Point'], layout: { 'text-field': name(), 'text-font': FONT, 'text-size': 11, 'text-max-width': 7 }, paint: text },
		{ id: 'peak', type: 'symbol', ...from('mountain_peak'), minzoom: 11, filter: ['has', 'ele'], layout: { 'text-field': ['concat', '▲ ', name(), '\n', ['to-string', ['get', 'ele']], ' m'], 'text-font': FONT, 'text-size': 11, 'text-max-width': 8 }, paint: text },
		{ id: 'place-small', type: 'symbol', ...from('place'), minzoom: 11, filter: among('class', 'village', 'suburb', 'hamlet', 'quarter', 'neighbourhood'), layout: { 'text-field': name(), 'text-font': FONT, 'text-size': 12, 'text-max-width': 8, 'symbol-sort-key': ['get', 'rank'] }, paint: text },
		{ id: 'place', type: 'symbol', ...from('place'), minzoom: 5, filter: among('class', 'city', 'town'), layout: { 'text-field': name(), 'text-font': BOLD, 'text-size': zoom(6, 11, 14, 16), 'text-max-width': 8, 'symbol-sort-key': ['get', 'rank'] }, paint: text }
	];
}

type Feature = { type: 'Feature'; properties: Record<string, string>; geometry: { type: 'LineString'; coordinates: [number, number][] } | { type: 'Point'; coordinates: [number, number] } };
const collection = (features: Feature[]) => ({ type: 'geojson' as const, data: { type: 'FeatureCollection' as const, features } });
const lineOf = (coordinates: [number, number][]): Feature => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } });
const pointOf = (coordinates: [number, number], properties: Record<string, string> = {}): Feature => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates } });

/** One mark every 1, 2, 5, 10 or 20 km: a dozen at most. */
function kilometres(line: LinePoint[]): Feature[] {
	const end = line.at(-1)![2] / 1000;
	const step = [1, 2, 5, 10].find((s) => end / s <= 12) ?? 20;
	// The last one is left out when the finish is right there.
	return Array.from({ length: Math.max(0, Math.floor(end / step - 0.2)) }, (_, i) => pointOf(pointAt(line, (i + 1) * step * 1000), { km: String((i + 1) * step) }));
}

function route(v: View, c: typeof LIGHT): LayerSpecification[] {
	const rounded = { 'line-cap': 'round', 'line-join': 'round' } as const;
	const faded = v.focus ? 0.35 : 1;
	return [
		{ id: 'route-casing', type: 'line', source: 'route', layout: rounded, paint: { 'line-color': c.casing, 'line-width': zoom(8, 5, 16, 9), 'line-opacity': v.focus ? 0.6 : 0.95 } },
		{ id: 'route', type: 'line', source: 'route', layout: rounded, paint: { 'line-color': c.ink, 'line-width': zoom(8, 2.5, 16, 5), 'line-opacity': faded } },
		{ id: 'climbs', type: 'line', source: 'climbs', layout: rounded, paint: { 'line-color': c.climb, 'line-width': zoom(8, 2.5, 16, 5), 'line-opacity': faded } },
		...(v.focus ? [{ id: 'focus', type: 'line', source: 'focus', layout: rounded, paint: { 'line-color': c.climb, 'line-width': zoom(8, 4, 16, 8) } } satisfies LayerSpecification] : []),
		...(v.detailed ? [
			{ id: 'direction', type: 'symbol', source: 'route', minzoom: 12, layout: { 'symbol-placement': 'line', 'symbol-spacing': 130, 'text-field': '›', 'text-font': BOLD, 'text-size': 28, 'text-keep-upright': false, 'text-rotation-alignment': 'map', 'text-offset': [0, -0.08], 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': c.ink, 'text-halo-color': c.casing, 'text-halo-width': 1.6 } },
			{ id: 'km', type: 'symbol', source: 'km', layout: { 'text-field': ['get', 'km'], 'text-font': BOLD, 'text-size': 12, 'text-offset': [0, -1.1], 'text-padding': 4 }, paint: { 'text-color': c.ink, 'text-halo-color': c.casing, 'text-halo-width': 2 } },
			{ id: 'km-dot', type: 'circle', source: 'km', paint: { 'circle-radius': 3, 'circle-color': c.casing, 'circle-stroke-color': c.ink, 'circle-stroke-width': 1.5 } }
		] satisfies LayerSpecification[] : []),
		{ id: 'finish', type: 'circle', source: 'finish', paint: { 'circle-radius': 7, 'circle-color': c.ink, 'circle-stroke-color': c.casing, 'circle-stroke-width': 2.5 } },
		{ id: 'start', type: 'circle', source: 'start', paint: { 'circle-radius': 5, 'circle-color': c.start, 'circle-stroke-color': c.casing, 'circle-stroke-width': 2 } }
	];
}

const osm = { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } as const;
const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
const ground = (c: typeof LIGHT): LayerSpecification => ({ id: 'ground', type: 'background', paint: { 'background-color': c.ground } });

/** The plan alone, with few names, to draw a route over. */
/** Without street names unless asked for: in a shared picture, they would say too much. */
export const buildBackdrop = (dark: boolean, streets = false): StyleSpecification => {
	const c = dark ? DARK : LIGHT;
	return { version: 8, glyphs: GLYPHS, sources: { osm }, layers: [ground(c), ...plan(c).filter((l) => streets || l.type !== 'symbol' || ['place', 'place-small', 'peak'].includes(l.id))] };
};
export const groundColour = (dark: boolean) => (dark ? DARK : LIGHT).ground;

const IGN_TILES = 'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/png';

export function buildStyle(v: View): StyleSpecification {
	const c = v.dark && v.base === 'plan' ? DARK : LIGHT;
	const { line } = v;
	const ends = [line[0], line.at(-1)!].map(([lon, lat]) => pointOf([lon, lat]));
	return {
		version: 8,
		glyphs: GLYPHS,
		sources: {
			...(v.base === 'plan'
				? { osm }
				: { ign: { type: 'raster', tiles: [IGN_TILES], tileSize: 256, maxzoom: 18 } }),
			route: collection([lineOf(line.map(([lon, lat]) => [lon, lat]))]),
			climbs: collection(v.climbs.map((climb) => lineOf(slice(line, climb.from_m, climb.to_m)))),
			focus: collection(v.focus ? [lineOf(slice(line, v.focus.from_m, v.focus.to_m))] : []),
			km: collection(kilometres(line)),
			start: collection([ends[0]]),
			finish: collection([ends[1]])
		},
		layers: [
			ground(c),
			...(v.base === 'plan' ? plan(c) : [{ id: 'ign', type: 'raster', source: 'ign', paint: { 'raster-brightness-max': v.dark ? 0.82 : 1, 'raster-saturation': -0.15 } } satisfies LayerSpecification]),
			...route(v, c)
		]
	};
}

export const boundsOf = (line: LinePoint[], climb: Climb | null) => bounds(climb ? slice(line, climb.from_m, climb.to_m) : line);
