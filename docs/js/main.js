import { $, esc, store, km, alt, dur, norm, kind, title, dot, toast, icon, COLORS, url, mobile } from './util.js';
import { offline } from './offline.js';
import { map, BASES, setBase, exag, setExag, overview, overviewAll, view, highlight, terrainReady, styled } from './map.js';

export const app = { items: {}, tabs: [], cardExtras: [], onMapClick: null, map };
const features = [];
export const fold = f => { $('#panel').classList.toggle('folded', f); document.body.classList.toggle('sheet', !f); $('#fold').innerHTML = icon(f ? 'down' : 'fold'); };
for (const f of ['route', 'soleil', 'meteo', 'webcams', 'journee']) features.push(import(`./${f}.js`).catch(e => { console.error('module ' + f, e); return null; }));

// ---------- panneau ----------
export function addTab(id, label, ic, el, onshow) {
  const b = document.createElement('button');
  b.innerHTML = icon(ic) + label; b.setAttribute('role', 'tab'); b.dataset.tab = id;
  b.onclick = () => mobile() && b.getAttribute('aria-selected') === 'true' && !$('#panel').classList.contains('folded') ? fold(true) : showTab(id); $('#tabs').append(b);
  el.hidden = true; $('#views').append(el); app.tabs.push({ id, b, el, onshow });
}
export function showTab(id) {
  fold(false);
  if (mobile()) closeCard();
  for (const t of app.tabs) { t.el.hidden = t.id !== id; t.b.setAttribute('aria-selected', t.id === id); if (t.id === id) t.onshow?.(); }
}
export const el = (html, cls = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; return d; };

// ---------- fiche ----------
export function card(html, wide = false) {
  const c = $('#card'); c.classList.toggle('wide', wide);
  c.innerHTML = `<button class="icon close" aria-label="Fermer">${icon('x')}</button>` + html; c.hidden = false; c.scrollTop = 0;
  $('.close', c).onclick = closeCard; if (mobile()) fold(true); return c;
}
export function closeCard() { $('#card').hidden = true; $('#card').innerHTML = ''; highlight(null); }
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

function explorer() {
  const v = el(`<input type="search" id="q" placeholder="Chercher une piste ou une remontée" aria-label="Chercher une piste ou une remontée"><div id="res"></div><div id="off"></div>`);
  addTab('carte', 'Domaine', 'map', v);
  const items = Object.values(app.items);
  const idle = () => {
    const a = items.filter(i => i.sector === 'arcs' && i.name), tot = d => new Set(a.filter(i => i.d === d).map(i => i.name));
    return `<h2>Les Arcs / Peisey-Vallandry</h2><div class="stats">${['verte', 'bleue', 'rouge', 'noire'].map(d => `<div><b>${tot(d).size}</b><span><span class="dot ${d}"></span> ${d}s</span></div>`).join('')}
    <div><b>${a.filter(i => i.kind !== 'piste' && !['magic_carpet', 'rope_tow'].includes(i.type)).length}</b><span>remontées</span></div></div>
    <h2>Les plus longues</h2><ul class="list">${a.filter(i => i.kind === 'piste').sort((x, y) => y.len - x.len).slice(0, 8).map(i => itemLi(i)).join('')}</ul>
    <p class="mut small">Cliquez sur une piste ou une remontée de la carte pour voir sa fiche. ${matchMedia('(pointer:coarse)').matches ? 'Deux doigts pour zoomer, tourner et incliner la vue.' : 'Clic droit + glisser (ou Ctrl + glisser) pour tourner et incliner la vue.'}</p>
    <p class="mut small">Pistes OpenStreetMap du ${app.date.split('-').reverse().join('/')}. L'état d'ouverture n'est pas indiqué.</p>`;
  };
  const go = () => { const q = $('#q').value, r = search(q); $('#res').innerHTML = q.trim() ? (r.length ? `<ul class="list">${r.map(i => itemLi(i)).join('')}</ul>` : '<p class="mut">Aucune piste ni remontée à ce nom.</p>') : idle(); };
  $('#q', v).oninput = go; $('#q', v).onkeydown = e => { if (e.key === 'Enter') $('#res .name')?.click(); };
  $('#res', v).onclick = e => { const b = e.target.closest('[data-id]'); if (b) select(b.dataset.id); };
  go();
}

// ---------- outils ----------
const hidden = new Set();
function legend() {
  const L = { ...Object.fromEntries(Object.keys(COLORS).map(k => [k, k[0].toUpperCase() + k.slice(1)])), autre: 'Autre', lift: 'Remontées' };
  $('#legend').innerHTML = Object.entries(L).map(([k, n]) => `<button aria-pressed="true" data-k="${k}" title="Afficher ou masquer"><i class="${k === 'autre' ? 'liaison' : k}"></i>${n}</button>`).join('');
  $('#legend').onclick = e => {
    const b = e.target.closest('button'); if (!b) return; const k = b.dataset.k, off = !hidden.delete(k); if (off) hidden.add(k);
    b.setAttribute('aria-pressed', !off);
    if (k === 'lift') return ['lifts', 'lifts-case', 'lifts-name'].forEach(l => map.setLayoutProperty(l, 'visibility', off ? 'none' : 'visible'));
    const hide = [...hidden].flatMap(h => h === 'autre' ? ['liaison', 'snowpark', 'inconnue', 'horspiste'] : [h]);
    for (const l of ['pistes', 'pistes-case', 'pistes-name', 'pistes-fill']) map.setFilter(l, ['all', ['==', ['geometry-type'], l === 'pistes-fill' ? 'Polygon' : 'LineString'], ['!', ['in', ['get', 'd'], ['literal', hide]]]]);
  };
}
function tools() {
  $('#v-arcs').onclick = () => overview(); $('#v-all').onclick = () => overviewAll();
  const cur = store.get('base', 'satellite');
  $('#bases').innerHTML = Object.entries(BASES).map(([k, n]) => `<button role="radio" data-b="${k}">${n}</button>`).join('');
  const set = b => { setBase(b); for (const x of $('#bases').children) { x.classList.toggle('on', x.dataset.b === b); x.setAttribute('aria-checked', x.dataset.b === b); } };
  $('#bases').onclick = e => e.target.dataset.b && set(e.target.dataset.b); set(BASES[cur] ? cur : 'satellite');
  const x = $('#exag'), o = () => $('#exag-o').textContent = '×' + x.value.replace('.', ',');
  x.value = exag; o(); x.oninput = () => { setExag(+x.value); o(); }; setExag(exag);
  const th = () => $('#theme').innerHTML = icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon'); th();
  $('#theme').onclick = () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; store.set('theme', t); th(); };
  if (mobile()) { const g = el('', 'group'); g.append($('#theme')); $('#tools').append(g); }
  $('#fold').onclick = () => fold(!$('#panel').classList.contains('folded')); fold(false);
}
function clicks() {
  const layers = ['lifts-case', 'pistes-case', 'pistes-fill'];
  const hit = p => { for (const r of matchMedia('(pointer:coarse)').matches ? [4, 16] : [2, 8]) for (const l of layers) { const f = map.queryRenderedFeatures([[p.x - r, p.y - r], [p.x + r, p.y + r]], { layers: [l] })[0]; if (f && (l !== 'pistes-fill' || r >= 8)) return f.properties.id; } };
  map.on('click', e => {
    if (app.onMapClick) return app.onMapClick(e.lngLat);
    const id = hit(e.point); id ? select(id, false) : closeCard();
  });
  map.on('mousemove', e => { if (!map.isMoving()) map.getCanvas().style.cursor = hit(e.point) ? 'pointer' : ''; });
  addEventListener('keydown', e => { if (e.key === 'Escape') { app.cancelPick?.(); closeCard(); } });
}
/** Demande un clic sur la carte. */
export function pick(msg, cb) {
  toast(msg); document.body.classList.add('picking'); const back = mobile() && app.tabs.find(t => !t.el.hidden)?.id; if (back) fold(true);
  app.cancelPick = () => { app.onMapClick = app.cancelPick = null; document.body.classList.remove('picking'); };
  app.onMapClick = p => { app.cancelPick(); if (back) showTab(back); cb([p.lng, p.lat]); };
}

const infos = fetch(url('data/infos.json')).then(r => r.json());
async function start() {
 try {
  const d = await infos; await styled; app.items = d.items; app.date = d.date;
  tools(); legend(); explorer(); clicks();
  for (const f of features) { const m = await f; if (m) await m.init(app); }
  showTab('carte'); if (mobile()) fold(true);
  offline($('#off'));
  if (!await terrainReady()) toast('Relief indisponible : vérifiez votre connexion internet.');
  overview({ duration: 0 });
  const off = () => $('#loading').classList.add('off'); map.once('idle', off); setTimeout(off, 6000);
} catch (e) { console.error(e); $('#loading p').textContent = "L'app n'a pas pu charger les données. Rechargez la page."; }
}
window.app = app; start();
