import { $, esc, store, km, alt, dur, norm, kind, title, dot, toast, icon, COLORS, url, mobile } from './util.js';
import { offline } from './offline.js';
import { map, BASES, SAT, PLAN, OSMT, thumb, gps, setBase, exag, setExag, overview, overviewAll, view, highlight, terrainReady, styled, showLifts } from './map.js';

export const app = { items: {}, tabs: [], cardExtras: [], hits: [], onMapClick: null, map };
const features = [];
for (const f of ['route', 'soleil', 'meteo', 'journee', 'webcams', 'restos']) features.push(import(`./${f}.js`).catch(e => { console.error('module ' + f, e); return null; }));

// ---------- barre d'onglets et panneau ----------
const cur = () => app.tabs.find(t => !t.el.hidden);
const folded = () => $('#panel').classList.contains('folded');
export function fold(f) { $('#panel').classList.toggle('folded', f); if (f) detent('half'); document.body.classList.toggle('sheet', !f); lens(); }
const detent = d => { $('#panel').dataset.d = d; };
/** La loupe de verre glisse sous l'onglet actif. */
function lens() {
  const b = $('#tabs [aria-selected=true]'), l = $('#lens'), on = b && document.body.classList.contains('sheet'); l.style.opacity = on ? 1 : 0;
  if (b) { l.style.width = b.offsetWidth + 'px'; l.style.transform = `translateX(${b.offsetLeft}px)`; }
}
/** Sans nom, la vue existe mais n'a pas d'onglet (réglages). */
export function addTab(id, label, ic, el, onshow) {
  const b = document.createElement('button'); el.hidden = true; $('#views').append(el); app.tabs.push({ id, b, el, onshow }); if (!label) return;
  b.innerHTML = icon(ic) + `<span>${label}</span>`; b.setAttribute('role', 'tab'); b.dataset.tab = id;
  b.onclick = () => b.getAttribute('aria-selected') === 'true' && !folded() ? fold(true) : showTab(id); $('#tabs').append(b);
}
export function showTab(id) {
  if (mobile()) closeCard();
  for (const t of app.tabs) { t.el.hidden = t.id !== id; t.b.setAttribute('aria-selected', t.id === id); }
  fold(false); $('#views').scrollTop = 0; app.tabs.find(t => t.id === id)?.onshow?.();
}
/** Panneau du téléphone : on le tire vers le haut pour l'agrandir, vers le bas pour le ranger. */
function drag() {
  const p = $('#panel'), g = $('#grab'); let y0, h0, t0;
  g.onpointerdown = e => { if (!mobile()) return; y0 = e.clientY; t0 = e.timeStamp; h0 = p.offsetHeight; g.setPointerCapture(e.pointerId); p.classList.add('drag'); };
  g.onpointermove = e => { if (y0 != null) p.style.height = Math.max(120, Math.min(innerHeight * .9, h0 + y0 - e.clientY)) + 'px'; };
  g.onpointerup = g.onpointercancel = e => {
    if (y0 == null) return; const d = y0 - e.clientY, v = d / Math.max(1, e.timeStamp - t0), h = (h0 + d) / innerHeight; y0 = null; p.classList.remove('drag'); p.style.height = '';
    if (Math.abs(d) < 6) return detent(p.dataset.d === 'full' ? 'half' : 'full');
    if (v < -.5 ? p.dataset.d !== 'full' || h < .4 : h < .34) fold(true); else detent(v > .5 || h > .7 ? 'full' : 'half');
  };
}
export const el = (html, cls = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; return d; };

// ---------- fiche ----------
export function card(html, wide = false) {
  const c = $('#card'); c.classList.toggle('wide', wide);
  c.innerHTML = `<button class="icon close" aria-label="Fermer">${icon('x')}</button>` + html; c.hidden = false; c.scrollTop = 0;
  $('.close', c).onclick = closeCard; if (mobile()) fold(true); document.body.classList.add('carded'); return c;
}
export function closeCard() { document.body.classList.remove('carded'); $('#card').hidden = true; $('#card').innerHTML = ''; highlight(null); }
export function select(id, fly = true) {
  const i = app.items[id]; if (!i) return;
  highlight(id);
  const slope = i.len ? Math.round(i.drop / i.len * 100) : 0, piste = i.kind === 'piste';
  const c = card(`<h2>${esc(title(i))}</h2><div class="mut">${dot(i)} ${kind(i)} · ${i.sector === 'arcs' ? 'Les Arcs / Peisey-Vallandry' : 'La Plagne'}</div>
  <div class="stats"><div><b>${km(i.len)}</b><span>${i.area ? 'longueur (env.)' : 'longueur'}</span></div><div><b>${alt(i.drop)}</b><span>dénivelé</span></div>
  ${piste ? `<div><b>${slope} %</b><span>pente moyenne</span></div>` : `<div><b>${i.durKnown ? '' : '≈ '}${dur(i.dur)}</b><span>montée</span></div>`}
  <div><b>${alt(i.zmax)}</b><span>altitude haute</span></div><div><b>${alt(i.zmin)}</b><span>altitude basse</span></div>
  ${!piste && i.cap ? `<div><b>${i.cap.toLocaleString('fr-FR')}</b><span>pers. / heure</span></div>` : ''}</div>
  ${piste && i.groom === 'backcountry' ? '<p class="warn">Non damée et non sécurisée.</p>' : piste && i.groom === 'mogul' ? '<p class="mut">Piste à bosses, non damée.</p>' : ''}`);
  for (const f of app.cardExtras) f(i, c);
  if (fly) view(i.bbox, { bearing: map.getBearing() });
}

// ---------- recherche ----------
export function search(q, max = 40, filter = () => true) {
  const n = norm(q).trim(); if (!n) return [];
  return Object.values(app.items).filter(i => i.name && !(i.kind === 'piste' && i.len < 80) && filter(i)).map(i => { const t = norm(i.name), p = t.indexOf(n); return [p < 0 ? 99 : t === n ? 0 : p === 0 ? 1 : t[p - 1] === ' ' ? 2 : 3, i]; })
    .filter(x => x[0] < 99).sort((a, b) => a[0] - b[0] || (a[1].sector > b[1].sector ? 1 : a[1].sector < b[1].sector ? -1 : 0) || a[1].name.localeCompare(b[1].name) || b[1].len - a[1].len).slice(0, max).map(x => x[1]);
}
export const itemLi = (i, extra = '') => `<li>${dot(i)}<button class="name" data-id="${i.id}">${esc(title(i))}<small>${kind(i)} · ${km(i.len)} · ${alt(i.drop)} de dénivelé${i.sector === 'plagne' ? ' · La Plagne' : ''}</small></button>${extra}</li>`;

const MODES = { pistes: 'Pistes', restos: 'Restos', cams: 'Webcams' };
let mode = 'pistes', far = false, refresh = () => {};
function explorer() {
  const v = el(`<h1>Les Arcs</h1><label class="search">${icon('search')}<input type="search" id="q" placeholder="Piste, remontée, resto" aria-label="Chercher une piste, une remontée ou un restaurant"></label>
    <div class="seg" id="modes">${Object.entries(MODES).map(([k, n]) => `<button data-m="${k}">${n}</button>`).join('')}</div><div id="res"></div>`);
  addTab('carte', 'Explorer', 'map', v);
  const pistes = () => {
    const a = Object.values(app.items).filter(i => i.sector === 'arcs' && i.name), tot = d => new Set(a.filter(i => i.d === d).map(i => i.name)).size;
    return `<div class="counts">${['verte', 'bleue', 'rouge', 'noire'].map(d => `<div><b class="${d}">${tot(d)}</b><span>${d}s</span></div>`).join('')}</div>
    <h2>Les plus longues</h2><ul class="list">${a.filter(i => i.kind === 'piste').sort((x, y) => y.len - x.len).slice(0, 10).map(i => itemLi(i)).join('')}</ul>
    <p class="mut small">Pistes OpenStreetMap du ${app.date.split('-').reverse().join('/')}. L'état d'ouverture n'est pas indiqué.</p>`;
  };
  const restos = () => `${app.restos?.list(false) || ''}${far ? `<h2>La Plagne</h2>${app.restos.list(true)}` : '<button class="wide-b" data-far>Voir aussi ceux de La Plagne</button>'}`;
  const found = q => {
    const n = norm(q).trim(), R = (app.restos?.all || []).filter(r => norm(r.n).includes(n)), C = (app.webcams?.CAMS || []).map((c, i) => [c, i]).filter(([c]) => norm(c.n).includes(n)), I = search(q);
    return R.length + C.length + I.length ? `<ul class="list">${R.map(r => `<li><span class="ri">${icon('fork')}</span><button class="name" data-r="${r.id}">${esc(r.n)}<small>${esc(r.a)}</small></button></li>`).join('')}${I.map(i => itemLi(i)).join('')}${C.map(([c, i]) => `<li><span class="ri cam-i">${icon('cam')}</span><button class="name" data-c="${i}">${esc(c.n)}<small>Webcam</small></button></li>`).join('')}</ul>` : '<p class="mut">Rien à ce nom. Essayez une partie du mot.</p>';
  };
  refresh = () => {
    const q = $('#q', v).value; $('#modes', v).hidden = !!q.trim();
    v.querySelectorAll('[data-m]').forEach(b => b.classList.toggle('on', b.dataset.m === mode));
    $('#res', v).innerHTML = q.trim() ? found(q) : mode === 'pistes' ? pistes() : mode === 'restos' ? restos() : app.webcams?.list() || '';
  };
  $('#modes', v).onclick = e => { if (e.target.dataset.m) { mode = e.target.dataset.m; refresh(); } };
  $('#q', v).oninput = refresh; $('#q', v).onfocus = () => { if (mobile()) detent('full'); };
  $('#q', v).onkeydown = e => { if (e.key === 'Enter') { e.target.blur(); $('#res .name')?.click(); } };
  $('#res', v).onclick = e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.id) select(d.id); if (d.r) app.restos.open(app.restos.byId(d.r)); if (d.c) app.webcams.go(+d.c); if ('far' in d) { far = true; refresh(); }
  };
}

// ---------- réglages de la carte ----------
const hidden = new Set();
const FILTER = { satellite: '', neige: 'filter:grayscale(1) contrast(1.15) brightness(1.5) sepia(.18) hue-rotate(175deg)' };
function settings() {
  const L = { ...Object.fromEntries(Object.keys(COLORS).map(k => [k, k[0].toUpperCase() + k.slice(1) + 's'])), autre: 'Autres' }, T = { neige: SAT, satellite: SAT, plan: PLAN, osm: OSMT };
  const v = el(`<h1>Carte</h1><div id="bases" role="radiogroup" aria-label="Fond de carte">${['neige', 'satellite', 'plan', 'osm'].map(k => `<button role="radio" data-b="${k}"><img alt="" loading="lazy" src="${thumb(T[k])}" style="${FILTER[k] || ''}"><span>${BASES[k]}</span></button>`).join('')}</div>
    <div class="group"><label class="cell">Relief <input id="exag" type="range" min="1" max="2.5" step="0.1"><output id="exag-o"></output></label></div>
    <h2>Vue d'ensemble</h2><div class="seg"><button id="v-arcs">Les Arcs</button><button id="v-all">Tout Paradiski</button></div>
    <h2>Afficher</h2><div class="chips" id="legend">${Object.entries(L).map(([k, n]) => `<button aria-pressed="true" data-k="${k}"><span class="dot ${k === 'autre' ? 'liaison' : k}"></span>${n}</button>`).join('')}</div>
    <div class="group">${[['lift', 'Remontées'], ['resto', 'Restaurants'], ['cam', 'Webcams']].map(([k, n]) => `<label class="cell">${n}<input type="checkbox" checked data-v="${k}"></label>`).join('')}</div>
    <h2>Apparence</h2><div class="seg" id="theme">${[['', 'Auto'], ['light', 'Clair'], ['dark', 'Sombre']].map(([k, n]) => `<button data-t="${k}">${n}</button>`).join('')}</div>
    <div id="off"></div><p class="mut small">${matchMedia('(pointer:coarse)').matches ? 'Deux doigts pour zoomer, tourner et incliner la vue.' : 'Clic droit + glisser pour tourner et incliner la vue.'}</p>`);
  addTab('reglages', '', '', v);
  const away = () => { if (mobile()) fold(true); };
  $('#v-arcs').onclick = () => { away(); overview(); }; $('#v-all').onclick = () => { away(); overviewAll(); };
  const set = b => { setBase(b); for (const x of $('#bases').children) { x.classList.toggle('on', x.dataset.b === b); x.setAttribute('aria-checked', x.dataset.b === b); } }, c = store.get('base', 'neige');
  $('#bases').onclick = e => { const b = e.target.closest('[data-b]'); if (b) set(b.dataset.b); }; set(BASES[c] ? c : 'neige');
  const x = $('#exag'), o = () => $('#exag-o').textContent = '×' + x.value.replace('.', ',');
  x.value = exag; o(); x.oninput = () => { setExag(+x.value); o(); }; setExag(exag);
  $('#legend').onclick = e => {
    const b = e.target.closest('button'); if (!b) return; const k = b.dataset.k, off = !hidden.delete(k); if (off) hidden.add(k); b.setAttribute('aria-pressed', !off);
    const hide = [...hidden].flatMap(h => h === 'autre' ? ['liaison', 'snowpark', 'inconnue', 'horspiste'] : [h]);
    for (const l of ['pistes', 'pistes-case', 'pistes-name', 'pistes-fill']) map.setFilter(l, ['all', ['==', ['geometry-type'], l === 'pistes-fill' ? 'Polygon' : 'LineString'], ['!', ['in', ['get', 'd'], ['literal', hide]]]]);
  };
  v.querySelectorAll('[data-v]').forEach(i => i.onchange = () => ({ lift: showLifts, resto: q => app.restos?.show(q), cam: q => app.webcams?.show(q) })[i.dataset.v](i.checked));
  const sys = matchMedia('(prefers-color-scheme:dark)'), theme = () => { const t = store.get('theme', null); document.documentElement.dataset.theme = t || (sys.matches ? 'dark' : 'light'); for (const b of $('#theme').children) b.classList.toggle('on', b.dataset.t === (t || '')); };
  $('#theme').onclick = e => { if (e.target.dataset.t != null) { store.set('theme', e.target.dataset.t || null); theme(); } }; sys.addEventListener('change', theme); theme();
}
/** Boutons flottants, à droite. */
function side() {
  const B = (id, ic, n) => `<button id="${id}" title="${n}" aria-label="${n}">${icon(ic)}</button>`;
  $('#side').innerHTML = `<div class="glass">${B('s-map', 'layers', 'Carte et réglages')}${B('s-home', 'frame', 'Vue d’ensemble')}</div><div class="glass">${B('s-gps', 'gps', 'Me localiser')}${B('s-north', 'compass', 'Remettre le nord en haut')}</div><div class="glass zoom">${B('s-in', 'plus', 'Zoomer')}${B('s-out', 'minus', 'Dézoomer')}</div>`;
  $('#s-map').onclick = () => cur()?.id === 'reglages' && !folded() ? fold(true) : showTab('reglages');
  $('#s-home').onclick = () => { if (mobile()) fold(true); overview(); };
  $('#s-gps').onclick = () => { if (mobile()) fold(true); if (!navigator.geolocation) return toast('Position indisponible sur cet appareil.'); if (gps.trigger() === false) toast('Position indisponible.'); };
  gps.on('error', e => toast(e.code === 1 ? 'Autorisez la localisation dans les réglages du navigateur.' : 'Position introuvable. Réessayez à découvert.')); gps.on('outofmaxbounds', () => toast('Vous êtes loin des Arcs.'));
  gps.on('trackuserlocationstart', () => $('#s-gps').classList.add('on')); gps.on('trackuserlocationend', () => $('#s-gps').classList.remove('on'));
  $('#s-north').onclick = () => map.easeTo({ bearing: 0, duration: 600 }); const turn = () => $('#s-north svg').style.transform = `rotate(${-map.getBearing()}deg)`; map.on('rotate', turn); turn();
  $('#s-in').onclick = () => map.zoomIn(); $('#s-out').onclick = () => map.zoomOut();
  $('#find').innerHTML = icon('search') + '<span>Piste, remontée, resto</span>'; $('#find').onclick = () => { showTab('carte'); detent('full'); $('#q').focus(); };
  drag(); addEventListener('resize', lens); fold(mobile());
}
function clicks() {
  const layers = ['lifts-case', 'pistes-case', 'pistes-fill'];
  const hit = p => { for (const r of matchMedia('(pointer:coarse)').matches ? [4, 16] : [2, 8]) for (const l of layers) { const f = map.queryRenderedFeatures([[p.x - r, p.y - r], [p.x + r, p.y + r]], { layers: [l] })[0]; if (f && (l !== 'pistes-fill' || r >= 8)) return f.properties.id; } };
  map.on('click', e => {
    if (app.onMapClick) return app.onMapClick(e.lngLat);
    for (const f of app.hits) { const go = f(e.point, matchMedia('(pointer:coarse)').matches ? 14 : 5); if (go) return go(); }
    const id = hit(e.point); id ? select(id, false) : closeCard();
  });
  map.on('mousemove', e => { if (!map.isMoving()) map.getCanvas().style.cursor = hit(e.point) || app.hits.some(f => f(e.point, 5)) ? 'pointer' : ''; });
  addEventListener('keydown', e => { if (e.key === 'Escape') { app.cancelPick?.(); closeCard(); } });
}
/** Demande un clic sur la carte. */
export function pick(msg, cb) {
  toast(msg); document.body.classList.add('picking'); const back = mobile() && !folded() && cur()?.id; if (back) fold(true);
  app.cancelPick = () => { app.onMapClick = app.cancelPick = null; document.body.classList.remove('picking'); };
  app.onMapClick = p => { app.cancelPick(); if (back) showTab(back); cb([p.lng, p.lat]); };
}

const infos = fetch(url('data/infos.json')).then(r => r.json());
async function start() {
 try {
  const d = await infos; await styled; app.items = d.items; app.date = d.date;
  explorer(); settings(); side(); clicks();
  for (const f of features) { const m = await f; if (m) await m.init(app); }
  refresh(); showTab('carte'); if (mobile()) fold(true);
  offline($('#off'));
  if (!await terrainReady()) toast('Relief indisponible : vérifiez votre connexion internet.');
  overview({ duration: 0 });
  const off = () => $('#loading').classList.add('off'); map.once('idle', off); setTimeout(off, 6000);
  setTimeout(() => $('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'), 9000);
} catch (e) { console.error(e); $('#loading p').textContent = "L'app n'a pas pu charger les données. Rechargez la page."; }
}
window.app = app; start();
