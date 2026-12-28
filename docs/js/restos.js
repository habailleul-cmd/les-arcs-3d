import { esc, alt, icon, toast, mobile } from './util.js';
import { map } from './map.js';
import { card, showTab } from './main.js';
import { RESTOS } from './restos-data.js';
import { setRdv } from './journee.js';
let app, mark, on = true;
export const byId = id => RESTOS.find(r => r.id === id);
const tel = t => 'tel:+33' + t.replace(/\D/g, '').slice(1);
function go(r) { showTab('route'); app.route.setEnd('b', { label: r.n, p: r.p, r: 150 }); if (!app.route.hasStart()) toast('Choisissez votre départ, ou touchez la flèche pour partir de votre position.'); }
export function open(r, fly = true) {
  const c = card(`${r.star ? `<div class="hero"><small>L’incontournable</small><h2>${esc(r.n)}</h2></div>` : `<h2>${esc(r.n)}</h2>`}<p class="mut">${esc(r.k)} · ${r.z ? '≈ ' + alt(r.z) : ''}</p>
    <dl><dt>Accès</dt><dd>${esc(r.a)}</dd>${r.h ? `<dt>Horaires</dt><dd>${esc(r.h)}</dd>` : ''}${r.s ? `<dt>Saison</dt><dd>${esc(r.s)}</dd>` : ''}</dl>
    <div class="row acts"><button class="main grow" data-go>Y aller</button>${r.t ? `<a class="btn" href="${tel(r.t)}">Appeler</a>` : ''}${r.u ? `<a class="btn" href="${r.u}" target="_blank" rel="noopener">Site</a>` : ''}</div>
    <div class="row acts"><button class="grow" data-rdv>S'y retrouver entre amis</button></div>
    <p class="mut small">${r.h ? 'Horaires officiels de l’hiver 2026-2027, à confirmer avant de monter.' : 'Horaires non publiés : renseignez-vous avant de monter.'}</p>`);
  c.querySelector('[data-go]').onclick = () => go(r);
  c.querySelector('[data-rdv]').onclick = () => { setRdv(r.p, r.n); showTab('jour'); document.querySelector('#rdv').scrollIntoView({ block: 'center' }); toast('Rendez-vous placé : choisissez l’heure et partagez.'); };
  if (fly) map.easeTo({ center: r.p, zoom: Math.max(map.getZoom(), 14.2), duration: 1400, offset: mobile() ? [0, -innerHeight * .2] : [0, 0] });
}
export function list(plagne) {
  const f = byId('folie-douce'), L = RESTOS.filter(r => !r.star && !!r.plagne === !!plagne).sort((a, b) => b.z - a.z);
  return `${plagne ? '' : `<button class="hero" data-r="${f.id}"><small>L’incontournable</small><b>${f.n}</b><span>${f.a}</span><span>${f.h}</span></button>`}
    <ul class="list">${L.map(r => `<li><span class="ri">${icon('fork')}</span><button class="name" data-r="${r.id}">${esc(r.n)}<small>${alt(r.z)} · ${esc(r.plagne ? r.k : r.a)}</small></button></li>`).join('')}</ul>`;
}
export function show(v) { on = v; mark.getElement().hidden = !v; map.setLayoutProperty('restos', 'visibility', v ? 'visible' : 'none'); }
export async function init(a) {
  app = a;
  const S = 60, x = new OffscreenCanvas(S, S).getContext('2d', { willReadFrequently: true }); // pastille : couverts sur rond blanc
  x.shadowColor = '#0006'; x.shadowBlur = 5; x.shadowOffsetY = 2; x.fillStyle = '#fff'; x.beginPath(); x.arc(30, 29, 23, 0, 7); x.fill(); x.shadowColor = 'transparent'; x.fillStyle = '#ff7a00'; x.beginPath(); x.arc(30, 29, 20, 0, 7); x.fill();
  x.strokeStyle = '#fff'; x.lineWidth = 3; x.lineCap = 'round'; x.stroke(new Path2D('M24 19v20M20 19v6a4 4 0 0 0 8 0v-6M37 39V19c-4 2-5 7-5 11h5'));
  map.addImage('resto', x.getImageData(0, 0, S, S), { pixelRatio: 2 });
  map.addSource('restos', { type: 'geojson', data: { type: 'FeatureCollection', features: RESTOS.filter(r => !r.star).map(r => ({ type: 'Feature', properties: { id: r.id, n: r.n, o: r.plagne ? 1 : 0 }, geometry: { type: 'Point', coordinates: r.p } })) } });
  map.addLayer({ id: 'restos', type: 'symbol', source: 'restos', minzoom: 11, layout: { 'icon-image': 'resto', 'icon-size': ['interpolate', ['linear'], ['zoom'], 11, .42, 12.5, .66, 14, .9, 16, 1.1], 'icon-allow-overlap': true, 'symbol-sort-key': ['get', 'o'], 'text-field': ['step', ['zoom'], '', 13.6, ['get', 'n']], 'text-font': ['b'], 'text-size': 12, 'text-anchor': 'top', 'text-offset': [0, 1.2], 'text-optional': true }, paint: { 'text-color': '#8a3c00', 'text-halo-color': '#fff', 'text-halo-width': 1.8 } });
  const f = byId('folie-douce'), b = document.createElement('button'); b.className = 'folie'; b.innerHTML = icon('music') + '<span>La Folie Douce</span>'; b.setAttribute('aria-label', 'La Folie Douce');
  b.onclick = e => { e.stopPropagation(); if (!app.onMapClick) open(f, false); };
  mark = new maplibregl.Marker({ element: b, opacityWhenCovered: '0.92' }).setLngLat(f.p).addTo(map);
  const place = () => mark.setOffset([0, document.body.classList.contains('far') ? 0 : -34]); map.on('zoom', place); place();
  app.hits.push((p, r) => { const q = map.queryRenderedFeatures([[p.x - r, p.y - r], [p.x + r, p.y + r]], { layers: ['restos'] })[0]; return q && (() => open(byId(q.properties.id), false)); });
  app.restos = { list, open, byId, show, all: RESTOS };
}
