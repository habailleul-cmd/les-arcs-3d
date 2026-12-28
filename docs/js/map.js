import { store, COLORS, url, mobile } from './util.js';
export const thumb = t => t.replace('{z}', 13).replace('{x}', 4250).replace('{y}', 2931);
const ign = (layer, fmt) => `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layer}&STYLE=normal&FORMAT=image/${fmt}&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}`;
export const PLAN = ign('GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', 'png'), OSMT = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const SAT = ign('ORTHOIMAGERY.ORTHOPHOTOS', 'jpeg');
export const DEM = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
const OSM = '<a href="https://www.openstreetmap.org/copyright" target="_blank">© OpenStreetMap</a>';
const IGN = '<a href="https://geoservices.ign.fr/" target="_blank">© IGN – Géoplateforme</a>';
const dem = () => ({ type: 'raster-dem', tiles: [DEM], tileSize: 256, maxzoom: 14, encoding: 'terrarium', attribution: 'Relief : <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank">Terrain Tiles</a>' });
// Carte Neige : chaque photo IGN passe par snow-worker.js avant d'être affichée
let snow, sid = 0; const jobs = new Map();
maplibregl.addProtocol('neige', ({ url: u }, abort) => new Promise((ok, ko) => {
  if (!snow) { snow = [0, 1].map(() => { const w = new Worker(url('js/snow-worker.js')); w.onmessage = ({ data: d }) => { const j = jobs.get(d.id); jobs.delete(d.id); d.error ? j?.[1](Error(d.error)) : j?.[0]({ data: d.out }); }; return w; }); }
  const id = ++sid; jobs.set(id, [ok, ko]); abort?.signal?.addEventListener('abort', () => { if (jobs.delete(id)) ko(new DOMException('annulé', 'AbortError')); });
  snow[id % 2].postMessage({ id, url: u.replace('neige://', 'https://') });
}));
export const BASES = { satellite: 'Satellite', neige: 'Neige', plan: 'Plan IGN', osm: 'OSM' };
const width = (a, b, c) => ['interpolate', ['linear'], ['zoom'], 11, a, 14, b, 17, c];
const runColor = ['match', ['get', 'd'], ...Object.entries(COLORS).flat(), '#8b6fc4'];

export const PIXELS = Math.min(devicePixelRatio, 1.5);
export const map = new maplibregl.Map({
  container: 'map', pixelRatio: PIXELS, center: [6.81, 45.572], zoom: 11.6, pitch: 0, bearing: 125, maxPitch: 82, minZoom: 9.5, maxZoom: 18,
  attributionControl: { compact: mobile() }, locale: { 'NavigationControl.ZoomIn': 'Zoomer', 'NavigationControl.ZoomOut': 'Dézoomer', 'GeolocateControl.FindMyLocation': 'Me localiser', 'GeolocateControl.LocationNotAvailable': 'Position indisponible', 'NavigationControl.ResetBearing': 'Glisser pour tourner, cliquer pour remettre le nord en haut' }, canvasContextAttributes: { antialias: true },
  style: {
    version: 8, glyphs: url('vendor/fonts/bold/') + '{range}.pbf?f={fontstack}',
    sky: { 'sky-color': '#5d9ad3', 'horizon-color': '#dbe9f4', 'fog-color': '#dbe6ef', 'sky-horizon-blend': .6, 'horizon-fog-blend': .6, 'fog-ground-blend': .75 },
    sources: {
      satellite: { type: 'raster', tiles: [ign('ORTHOIMAGERY.ORTHOPHOTOS', 'jpeg')], tileSize: 256, maxzoom: 19, attribution: IGN },
      neige: { type: 'raster', tiles: [SAT.replace('https://', 'neige://')], tileSize: 256, maxzoom: 18, attribution: IGN },
      plan: { type: 'raster', tiles: [PLAN], tileSize: 256, maxzoom: 18, attribution: IGN },
      osm: { type: 'raster', tiles: [OSMT], tileSize: 256, maxzoom: 19, attribution: OSM },
      dem: dem(), demh: dem(),
      pistes: { type: 'geojson', data: url('data/pistes.geojson'), attribution: `Pistes : ${OSM} / <a href="https://openskimap.org" target="_blank">OpenSkiMap</a>` },
      remontees: { type: 'geojson', data: url('data/remontees.geojson') }
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#f2f6fa' } },
      { id: 'satellite', type: 'raster', source: 'satellite' },
      { id: 'neige', type: 'raster', source: 'neige', layout: { visibility: 'none' } },
      { id: 'plan', type: 'raster', source: 'plan', layout: { visibility: 'none' } },
      { id: 'osm', type: 'raster', source: 'osm', layout: { visibility: 'none' } },
      { id: 'hill', type: 'hillshade', source: 'demh', paint: { 'hillshade-exaggeration': .25, 'hillshade-shadow-color': '#1b2d4a', 'hillshade-illumination-anchor': 'map' } },
      { id: 'pistes-fill', type: 'fill', source: 'pistes', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': runColor, 'fill-opacity': .32 } },
      { id: 'hi-fill', type: 'fill', source: 'pistes', filter: ['==', ['get', 'id'], ''], paint: { 'fill-color': '#ffd84a', 'fill-opacity': .5 } },
      { id: 'hi', type: 'line', source: 'pistes', filter: ['==', ['get', 'id'], ''], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffd84a', 'line-width': width(8, 14, 26) } },
      { id: 'pistes-case', type: 'line', source: 'pistes', filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': width(2.6, 6, 14), 'line-opacity': .9 } },
      { id: 'pistes', type: 'line', source: 'pistes', filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': runColor, 'line-width': width(1.7, 4, 10) } },
      { id: 'hi-lift', type: 'line', source: 'remontees', filter: ['==', ['get', 'id'], ''], layout: { 'line-cap': 'round' }, paint: { 'line-color': '#ffd84a', 'line-width': width(8, 14, 22) } },
      { id: 'lifts-case', type: 'line', source: 'remontees', layout: { 'line-cap': 'round' }, paint: { 'line-color': '#13263a', 'line-width': width(3, 5.5, 9) } },
      { id: 'lifts', type: 'line', source: 'remontees', paint: { 'line-color': '#ffc91f', 'line-width': width(1.5, 2.8, 5) } },
      { id: 'lifts-tick', type: 'line', source: 'remontees', layout: { visibility: 'none' }, paint: { 'line-color': '#ffffff', 'line-width': width(1, 2, 4), 'line-dasharray': [.6, 5] } },
      { id: 'pistes-name', type: 'symbol', source: 'pistes', minzoom: 13, filter: ['==', ['geometry-type'], 'LineString'], layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-size': 12, 'text-font': ['b'], 'symbol-spacing': 350, 'text-pitch-alignment': 'viewport' }, paint: { 'text-color': runColor, 'text-halo-color': '#fff', 'text-halo-width': 1.8 } },
      { id: 'lifts-name', type: 'symbol', source: 'remontees', minzoom: 12, filter: ['!', ['get', 'minor']], layout: { 'symbol-placement': 'line-center', 'text-field': ['get', 'name'], 'text-size': 12, 'text-font': ['b'], 'text-pitch-alignment': 'viewport' }, paint: { 'text-color': '#13263a', 'text-halo-color': '#ffe48a', 'text-halo-width': 1.8 } }
    ]
  }
});
/** Écouté dès la création de la carte pour ne jamais manquer l'événement. */
export const styled = new Promise(r => map.once('style.load', r));
export const gps = new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true, timeout: 15000 }, trackUserLocation: true, showUserHeading: true, fitBoundsOptions: { maxZoom: 15 } });
map.addControl(gps, 'top-right');
/** Dernière position reçue par le point bleu : évite de rallumer le GPS. */
export let here = null;
gps.on('geolocate', e => { here = { coords: e.coords, at: Date.now() }; });
if (!mobile()) map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right');

export let exag = store.get('exag', 1.3);
export function setExag(v) { exag = v; store.set('exag', v); map.setTerrain({ source: 'dem', exaggeration: v }); }
const vis = (l, v) => map.getLayer(l) && map.setLayoutProperty(l, 'visibility', v ? 'visible' : 'none');
const paint = (l, o) => { if (map.getLayer(l)) for (const k in o) map.setPaintProperty(l, k, o[k]); };
let base = 'neige', routed = false, lifts = true;
export function showLifts(v) { lifts = v; look(); }
export function setBase(b) { base = b; store.set('base', b); look(); redrape(); map.once('idle', redrape); }
/** Quand un trajet est affiché, le reste du domaine s'efface pour le laisser ressortir. */
export function focusRoute(on) { if (on !== routed) { routed = on; look(); } }
/** Habillage de la carte selon le fond choisi. */
export function look() {
  const n = base === 'neige', o = routed ? (n ? .38 : .5) : 1;
  document.body.classList.toggle('neige', n);
  for (const k of ['satellite', 'neige', 'plan', 'osm']) vis(k, k === base);
  paint('hill', n ? { 'hillshade-exaggeration': .55, 'hillshade-shadow-color': '#1d3050', 'hillshade-highlight-color': '#ffffff', 'hillshade-accent-color': '#5b7391' }
    : { 'hillshade-exaggeration': base === 'satellite' ? .2 : .3, 'hillshade-shadow-color': '#1b2d4a', 'hillshade-highlight-color': '#ffffff', 'hillshade-accent-color': '#000000' });
  map.setSky(n ? { 'sky-color': '#a9c0d6', 'horizon-color': '#e8eef4', 'fog-color': '#dfe7ef', 'sky-horizon-blend': .7, 'horizon-fog-blend': .7, 'fog-ground-blend': .6 }
    : { 'sky-color': '#5d9ad3', 'horizon-color': '#dbe9f4', 'fog-color': '#dbe6ef', 'sky-horizon-blend': .6, 'horizon-fog-blend': .6, 'fog-ground-blend': .75 });
  paint('pistes', { 'line-width': n ? width(1.5, 3.4, 9) : width(1.7, 4, 10), 'line-opacity': o });
  paint('pistes-case', { 'line-width': n ? width(2.6, 5.4, 13) : width(2.6, 6, 14), 'line-opacity': .9 * o });
  paint('pistes-fill', { 'fill-opacity': (n ? .2 : .32) * o });
  paint('lifts-case', { 'line-color': n ? '#ffffff' : '#13263a', 'line-width': n ? width(3, 6, 10) : width(3, 5.5, 9), 'line-opacity': routed ? .6 : 1 });
  paint('lifts', { 'line-color': n ? '#2d3640' : '#ffc91f', 'line-width': n ? width(1.6, 3.2, 6) : width(1.5, 2.8, 5), 'line-opacity': routed ? .6 : 1 });
  for (const l of ['lifts', 'lifts-case', 'lifts-name']) vis(l, lifts); vis('lifts-tick', n && lifts); vis('lifts-end', n && lifts); paint('lifts-end', { 'circle-opacity': routed ? .6 : 1, 'circle-stroke-opacity': routed ? .6 : 1 });
  paint('lifts-tick', { 'line-opacity': routed ? .6 : 1 });
  paint('lifts-name', { 'text-halo-color': n ? '#ffffff' : '#ffe48a' });
  paint('route', { 'line-color': n ? ['case', ['==', ['get', 't'], 'lift'], '#3a434d', ['get', 'c']] : ['get', 'c'], 'line-width': n ? width(4, 6.5, 11) : 6 });
  paint('route-case', { 'line-color': n ? '#ffffff' : '#fff36b', 'line-width': n ? width(6.5, 9.5, 15) : 14 });
  paint('route-out', { 'line-width': width(9, 12.5, 19) }); vis('route-out', n);
}
/** MapLibre garde en mémoire l'habillage du relief : on le force à se redessiner. */
function redrape() { map.terrain?.tileManager?.freeRtt?.(); map.triggerRepaint(); }
const folded = () => document.querySelector('#panel').classList.contains('folded');
const pad = () => !mobile() ? { left: folded() ? 30 : 404, right: 80, top: 60, bottom: 50 } : { left: 16, right: 16, top: 76, bottom: folded() ? 100 : innerHeight * .54 };
export function view(bbox, o = {}) {
  const p = pad(), c = map.cameraForBounds([[bbox[0], bbox[1]], [bbox[2], bbox[3]]], { padding: p, pitch: 58, bearing: 125, maxZoom: 15, ...o });
  // le milieu du trajet se place au milieu de la zone visible ; vue inclinée : on recule un peu
  if (c) map.easeTo({ pitch: 58, bearing: 125, duration: 1800, ...o, center: [(bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2], offset: [(p.left - p.right) / 2, (p.top - p.bottom) / 2], zoom: c.zoom - .3 });
}
const frame = (center, zoom, bearing, pitch, o) => { const p = pad(); map.easeTo({ center, zoom: zoom + Math.log2(Math.min(1.5, Math.max(mobile() ? .5 : .45, (innerWidth - p.left) / 1070))), bearing, pitch, offset: [(p.left - p.right) / 2, (p.top - p.bottom) / 2], duration: 1800, ...o }); };
export const overview = o => frame([6.812, 45.57], 12.75, 125, 60, o);
export const overviewAll = o => frame([6.752, 45.53], 11.75, 160, 55, o);
export function highlight(id) { for (const l of ['hi', 'hi-fill', 'hi-lift']) map.setFilter(l, ['==', ['get', 'id'], id || '']); }
/** Les données utiles à une couche ajoutée par une fonctionnalité, sous les remontées. */
export function addLine(id, paint, before = 'hi-lift') {
  map.addSource(id, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addLayer({ id, type: 'line', source: id, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint }, before);
}
export const setLine = (id, feats) => map.getSource(id).setData({ type: 'FeatureCollection', features: feats });
/** Le relief doit être chargé vu du dessus avant d'incliner la caméra, sinon elle démarre sous la montagne. */
export async function terrainReady() {
  for (let i = 0; i < 100; i++) {
    if (map.queryTerrainElevation(map.getCenter()) > 500) return true;
    map.triggerRepaint(); await new Promise(r => setTimeout(r, 100));
  }
  return false;
}
/** Filet de sécurité : si la caméra se retrouve sous le relief, plus rien ne s'affiche. On repasse à la verticale, puis on réincline. */
let blank = 0, saving = false;
setInterval(async () => {
  const t = map.terrain?.tileManager; if (saving || document.hidden || !t?.getRenderableTiles) return;
  blank = t.getRenderableTiles().length ? 0 : blank + 1; if (blank < 2) return;
  saving = true; const zoom = map.getZoom(), pitch = Math.min(60, map.getPitch()), bearing = map.getBearing(), center = map.getCenter();
  map.stop(); map.jumpTo({ center, zoom: Math.min(zoom, 12), pitch: 0 }); await terrainReady(); map.easeTo({ center, zoom, pitch, bearing, duration: 900 }); blank = 0; setTimeout(() => saving = false, 1500);
}, 700);
