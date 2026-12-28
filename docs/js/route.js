import { $, norm, esc, store, km, alt, dur, kind, title, dot, icon, toast, dist, COLORS, url } from './util.js';
import { map, addLine, setLine, view, focusRoute, look, here } from './map.js';
import { addTab, showTab, el, search, pick } from './main.js';
import { Router, ALL } from './router.js';
import { RESTOS } from './restos-data.js';
import { fly, stop } from './flight.js';

const ARCS = [['Arc 1600', 6.7936, 45.596], ['Arc 1800', 6.7794, 45.5728], ['Arc 1950', 6.8243, 45.573], ['Arc 2000', 6.829, 45.5698], ['Plan-Peisey', 6.7635, 45.5507], ['Vallandry', 6.7626, 45.5558],
  ['Villaroger', 6.8645, 45.5947], ['Bourg-Saint-Maurice (funiculaire)', 6.7743, 45.614], ['Sommet de l’Aiguille Rouge', 6.8475, 45.5517]];
const PLAGNE = [['Plagne Centre', 6.6775, 45.5055], ['Belle Plagne', 6.7071, 45.507], ['Plagne Bellecôte', 6.6984, 45.512], ['Aime 2000', 6.6665, 45.511], ['Montchavin', 6.7376, 45.5595], ['Les Coches', 6.734, 45.5535], ['Champagny', 6.6931, 45.4558], ['Montalbert', 6.6371, 45.5345]];
export const PLACES = [...ARCS, ...PLAGNE].map(([n, x, y]) => ({ label: n, p: [x, y], r: 220 }));
export let router;
export const routeOpts = () => ({ levels: ALL.filter(l => store.get('levels', ALL).includes(l)), arcsOnly: store.get('arcsOnly', true), pace: store.get('pace', 1) });
export function near(p) { // description d'un point de la carte
  let b = null, bd = 400;
  for (const q of PLACES) { const d = dist(p, q.p); if (d < 160 && d < bd) { b = q.label; bd = d; } }
  for (const q of RESTOS) { const d = dist(p, q.p); if (d < 90 && d < bd) { b = q.n; bd = d; } }
  if (b) return b;
  for (const i of Object.values(router.items)) if (i.name) for (const [k, n] of [['top', ' (haut)'], ['bottom', ' (bas)']]) { const d = dist(p, i[k]); if (d < bd) { bd = d; b = i.name + n; } }
  return b ? 'Près de : ' + b : 'Point sur la carte';
}
const ends = { a: null, b: null }, marks = {};
let result = null;
const P = i => i.kind === 'piste' ? [['top', 'départ'], ['bottom', 'arrivée']] : [['bottom', 'gare basse'], ['top', 'gare haute']];

export function setEnd(k, v) {
  ends[k] = v; $('#in-' + k).value = v?.label || '';
  marks[k]?.remove(); marks[k] = null;
  if (v) { const m = document.createElement('div'); m.className = 'pin ' + k; m.textContent = k.toUpperCase(); marks[k] = new maplibregl.Marker({ element: m, opacityWhenCovered: '0.85' }).setLngLat(v.p).addTo(map); }
  compute();
}
const swatch = s => s.t === 'walk' ? '#ffffff' : s.t === 'lift' ? '#f2b705' : COLORS[router.items[s.g].d] || '#8b6fc4';
export function drawRoute(r) { focusRoute(!!r); setLine('route', r ? r.steps.map(s => ({ type: 'Feature', properties: { c: swatch(s), t: s.t }, geometry: { type: 'LineString', coordinates: s.pts.map(p => p.slice(0, 2)) } })) : []); }
export const bboxOf = pts => pts.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [180, 90, -180, -90]);
export function stepsHtml(r) {
  return `<ol class="steps">${r.steps.map((s, n) => {
    const i = router.items[s.g], z = `${alt(s.z0)} → ${alt(s.z1)}`;
    const t = s.t === 'walk' ? 'Rejoindre la suite à pied ou en glissant' : s.t === 'lift' ? `${s.z0 - s.z1 > 120 ? 'Redescendre avec' : 'Prendre'} ${i.name ? `<b>${esc(i.name)}</b>` : 'la remontée sans nom'}` : `Descendre ${i.name ? `<b>${esc(i.name)}</b>` : 'une piste sans nom'}`;
    return `<li data-n="${n}">${i ? dot(i) : '<span class="dot" style="background:#fff"></span>'}<div>${t}<div class="mut small">${i ? kind(i) + ' · ' : ''}${km(s.d)} · ${z} · ${dur(s.time)}</div></div></li>`;
  }).join('')}</ol>`;
}
export const totalsHtml = r => `<div class="stats"><div><b>${dur(r.time)}</b><span>temps estimé</span></div><div><b>${km(r.ski)}</b><span>de ski</span></div><div><b>${r.lifts}</b><span>remontée${r.lifts > 1 ? 's' : ''}</span></div><div><b>${alt(r.down)}</b><span>descente</span></div><div><b>${alt(r.up)}</b><span>montée</span></div><div><b>${km(r.lift)}</b><span>en remontée</span></div></div>`;
export function bindSteps(root, r) { root.querySelectorAll('.steps li').forEach(li => li.onclick = () => { const s = r.steps[li.dataset.n]; view(bboxOf(s.pts), { bearing: map.getBearing() }); }); }

function compute() {
  stop(); result = null; const out = $('#route-out'); if (!ends.a || !ends.b) { drawRoute(null); out.innerHTML = '<p class="mut">Choisissez un départ et une arrivée : tapez un nom, ou utilisez la cible pour cliquer sur la carte.</p>'; return; }
  const o = routeOpts(); result = router.route(ends.a, ends.b, o);
  if (!result || !result.steps.length) {
    drawRoute(null); let why = 'Essayez un point plus proche d’une piste ou d’une remontée.';
    if (result) { out.innerHTML = '<p class="mut">Vous y êtes déjà : départ et arrivée sont au même endroit.</p>'; return; }
    const full = router.route(ends.a, ends.b, { ...o, levels: ALL });
    if (full) why = `Il faut passer par : ${[...new Set(full.steps.filter(s => s.t === 'piste' && !router.allowed({ t: 'piste', g: s.g, b: 0 }, { ...o, arcsOnly: false })).map(s => title(router.items[s.g]) + ' (' + kind(router.items[s.g]).toLowerCase() + ')'))].join(', ')}.`;
    else if (o.arcsOnly && router.route(ends.a, ends.b, { ...o, arcsOnly: false })) why = 'Ce trajet passe par La Plagne : décochez « Rester aux Arcs ».';
    out.innerHTML = `<p class="warn">Aucun itinéraire avec ces réglages. ${esc(why)}</p>`; return;
  }
  drawRoute(result); view(bboxOf(result.pts));
  const odd = result.steps.some(s => s.g && router.items[s.g].d === 'inconnue');
  out.innerHTML = `${totalsHtml(result)}<div class="row"><button class="main grow" id="go-fly">Survoler l'itinéraire</button><button id="clr">Effacer</button></div>${odd ? '<p class="warn">Une partie du trajet n’a pas de couleur dans OpenStreetMap : vérifiez-la sur le plan officiel.</p>' : ''}<h2>Étapes</h2>${stepsHtml(result)}<p class="mut small">Temps indicatif : attente de 3 min par remontée, pauses courtes comprises. Vérifiez les ouvertures.</p>`;
  $('#go-fly').onclick = () => fly(result.pts); $('#clr').onclick = () => { setEnd('a', null); setEnd('b', null); }; bindSteps(out, result);
}
/** Champ « lieu » avec suggestions ; cb reçoit {label, p}. */
export function placeInput(inp, cb) {
  const box = document.createElement('div'); box.className = 'sugg'; box.hidden = true; inp.parentElement.append(box); inp.autocomplete = 'off';
  let opts = [];
  const show = () => {
    const q = inp.value.trim(), n = q.toLowerCase().replace(/\s/g, '');
    opts = PLACES.filter(p => !q || p.label.toLowerCase().replace(/\s/g, '').includes(n)).map(p => ({ ...p, html: `<span>${esc(p.label)}</span>` }));
    if (q) for (const r of RESTOS) if (norm(r.n).includes(norm(q).trim())) opts.push({ label: r.n, p: r.p, r: 150, html: `<span class="ri">${icon('fork')}</span><span>${esc(r.n)}</span>` });
    if (q) for (const i of search(q, 14)) for (const [k, n] of P(i)) opts.push({ label: `${i.name} (${n})`, p: i[k], html: `${dot(i)}<span>${esc(i.name)} <span class="mut">${n}</span></span>` });
    box.innerHTML = opts.map((o, i) => `<button type="button" data-i="${i}">${o.html}</button>`).join('') || '<p class="mut" style="padding:4px 10px">Aucun résultat</p>'; box.hidden = false;
  };
  inp.onfocus = () => { inp.select(); inp.value = inp.value; show(); }; inp.oninput = show;
  const choose = o => { box.hidden = true; inp.value = o.label; inp.blur(); cb({ label: o.label, p: o.p, r: o.r }); };
  box.onmousedown = e => { const b = e.target.closest('button'); if (b) { e.preventDefault(); choose(opts[b.dataset.i]); } };
  inp.onkeydown = e => { if (e.key === 'Enter' && opts[0]) choose(opts[0]); if (e.key === 'Escape') inp.blur(); };
  inp.onblur = () => box.hidden = true;
}
export const levelChips = () => `<div class="chips" data-levels>${ALL.map(l => `<button data-l="${l}" aria-pressed="${routeOpts().levels.includes(l)}"><span class="dot ${l}"></span>${l}s</button>`).join('')}</div>`;

export async function init(app) {
  router = new Router(await fetch(url('data/graphe.json')).then(r => r.json()), app.items);
  addLine('route', { 'line-color': ['get', 'c'], 'line-width': 6 });
  map.addLayer({ id: 'route-case', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff36b', 'line-width': 14, 'line-opacity': .95 } }, 'route');
  map.addLayer({ id: 'route-out', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round', visibility: 'none' }, paint: { 'line-color': '#10161d', 'line-width': 14 } }, 'route-case');
  for (const l of ['route-out', 'route-case', 'route']) map.moveLayer(l, 'pistes-name');
  // gares de départ et d'arrivée des remontées (carte Neige)
  const DRAG = ['platter', 'drag_lift', 't-bar'];
  map.addSource('gares', { type: 'geojson', data: { type: 'FeatureCollection', features: Object.values(app.items).filter(i => i.kind !== 'piste' && !['magic_carpet', 'rope_tow'].includes(i.type)).map(i => ({ type: 'Feature', properties: { r: DRAG.includes(i.type) ? 2 : 1 }, geometry: { type: 'MultiPoint', coordinates: [i.top, i.bottom] } })) } });
  map.addLayer({ id: 'lifts-end', type: 'circle', source: 'gares', layout: { visibility: 'none' }, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 1.3, 12.5, 2, 14, 3.4, 17, 7], 'circle-color': '#fff', 'circle-stroke-color': '#2d3640', 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 11, .9, 14, 1.6], 'circle-pitch-alignment': 'map' } }, 'pistes-name');
  map.addLayer({ id: 'route-dir', type: 'symbol', source: 'route', layout: { 'symbol-placement': 'line', 'symbol-spacing': 34, 'icon-image': 'fleche', 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-size': .85 } });
  // noms des villages, pour se repérer d'un coup d'œil
  const short = { 'Bourg-Saint-Maurice (funiculaire)': 'Bourg-Saint-Maurice', 'Sommet de l’Aiguille Rouge': 'Aiguille Rouge\n3 226 m' };
  map.addSource('lieux', { type: 'geojson', data: { type: 'FeatureCollection', features: PLACES.map((q, k) => ({ type: 'Feature', properties: { n: short[q.label] || q.label, k }, geometry: { type: 'Point', coordinates: q.p } })) } });
  map.addLayer({ id: 'lieux', type: 'symbol', source: 'lieux', layout: { 'text-field': ['get', 'n'], 'text-font': ['b'], 'text-size': ['interpolate', ['linear'], ['zoom'], 11, 12.5, 14, 16], 'text-anchor': 'top', 'text-offset': [0, .7], 'symbol-sort-key': ['get', 'k'], 'text-padding': 4 }, paint: { 'text-color': '#0b1a2b', 'text-halo-color': '#fff', 'text-halo-width': 2.4 } });
  look();
  const row = (k, n) => `<div class="pick"><label for="in-${k}">${n}</label><div><input type="text" id="in-${k}" placeholder="Lieu, piste ou remontée"></div><button class="icon" data-gps="${k}" title="Ma position" aria-label="Utiliser ma position : ${n}">${icon('gps')}</button><button class="icon" data-t="${k}" title="Choisir sur la carte" aria-label="Choisir sur la carte : ${n}">${icon('target')}</button></div>`;
  const v = el(`<h1>Trajet</h1>${row('a', 'Départ')}${row('b', 'Arrivée')}<div class="row"><button id="swap">${icon('swap')} Inverser</button></div>
    <h2>Pistes acceptées</h2>${levelChips()}
    <p><label><input type="checkbox" id="only"> Rester aux Arcs / Peisey-Vallandry</label></p>
    <label class="row">Allure <select id="pace" class="grow"><option value="0.7">Tranquille</option><option value="1">Normale</option><option value="1.4">Rapide</option></select></label><div id="route-out"></div>`);
  addTab('route', 'Trajet', 'route', v);
  for (const k of ['a', 'b']) {
    placeInput($('#in-' + k), x => setEnd(k, x));
    $(`[data-t=${k}]`).onclick = () => pick(`Cliquez sur la carte pour placer ${k === 'a' ? 'le départ' : "l'arrivée"}`, p => setEnd(k, { label: near(p), p, r: 0 }));
  }
  v.querySelectorAll('[data-gps]').forEach(b => b.onclick = () => {
    if (!navigator.geolocation) return toast('Position indisponible sur cet appareil.');
    const use = ({ coords: c }) => {
      const p = [c.longitude, c.latitude];
      if (!router.around(p, 700).length) return toast('Vous êtes trop loin des pistes pour partir de votre position.');
      setEnd(b.dataset.gps, { label: 'Ma position', p, r: Math.min(300, Math.max(120, c.accuracy)) });
    };
    if (here && Date.now() - here.at < 30000) return use(here);
    toast('Recherche de votre position…');
    navigator.geolocation.getCurrentPosition(use, e => toast(e.code === 1 ? 'Autorisez la localisation dans les réglages du navigateur.' : 'Position introuvable. Réessayez à découvert.'), { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 });
  });
  $('#swap').onclick = () => { const { a, b } = ends; ends.a = null; setEnd('b', a); setEnd('a', b); };
  $('[data-levels]', v).onclick = e => {
    const b = e.target.closest('button'); if (!b) return; const s = new Set(routeOpts().levels); s.delete(b.dataset.l) || s.add(b.dataset.l);
    if (!s.size) return toast('Gardez au moins une couleur.'); store.set('levels', [...s]); b.setAttribute('aria-pressed', s.has(b.dataset.l)); compute();
  };
  $('#only').checked = store.get('arcsOnly', true); $('#only').onchange = e => { store.set('arcsOnly', e.target.checked); compute(); };
  $('#pace').value = store.get('pace', 1); $('#pace').onchange = e => { store.set('pace', +e.target.value); compute(); };
  app.cardExtras.push((i, c) => {
    const d = el(`<button data-e="a">Partir d'ici</button><button data-e="b">Aller ici</button>`, 'row'); c.append(d);
    d.onclick = e => { const k = e.target.dataset.e; if (!k) return; const [pt, n] = P(i)[k === 'a' && i.kind === 'piste' ? 1 : 0]; showTab('route'); setEnd(k, { label: `${title(i)} (${n})`, p: i[pt] }); };
  });
  compute(); app.route = { setEnd, hasStart: () => !!ends.a, get result() { return result; }, router, routeOpts };
}
