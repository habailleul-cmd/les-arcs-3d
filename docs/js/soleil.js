// Mode Soleil : ombres du relief sur la carte, pistes au soleil surlignées, secteurs à privilégier heure par heure.
import { $, esc, km, title, dot, icon, url, store, dist, mobile } from './util.js';
import { map, DEM, addLine, setLine, view, fade } from './map.js';
import { addTab, el, select, fold } from './main.js';

/** Instant correspondant à une heure locale des Arcs, quel que soit le fuseau de l'appareil (heure d'été comprise). */
export function paris(date, min) {
  const g = Date.parse(date + 'T00:00Z') + min * 6e4, f = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(g).split(':');
  let off = f[0] * 60 + +f[1] - ((min % 1440) + 1440) % 1440; if (off < -720) off += 1440; if (off > 720) off -= 1440; return g - off * 6e4;
}
const now = () => { const [d, t] = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' }).format(new Date()).split(' '), [h, m] = t.split(':').map(Number); return { date: d, min: h * 60 + m }; };
const hm = m => Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0');
const nice = d => new Date(d + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
const HOURS = [9, 10, 11, 12, 13, 14, 15, 16, 17], MIN = 480, MAX = 1110, STEP = 35;

// Secteurs, du plus précis au plus général : [nom, test(lng, lat, altitude), cadre de la vue]
const SECTORS = [
  ['Villaroger', (x, y) => x > 6.838 && y > 45.5765, [6.836, 45.578, 6.868, 45.597]],
  ['Aiguille Rouge', (x, y, z) => x > 6.812 && z > 2380, [6.815, 45.54, 6.852, 45.57]],
  ['Arc 1950 / 2000', x => x > 6.8125, [6.812, 45.553, 6.845, 45.586]],
  ['Arc 1600', (x, y) => y > 45.579, [6.772, 45.578, 6.815, 45.614]],
  ['Arc 1800', (x, y) => y > 45.5585, [6.774, 45.558, 6.814, 45.58]],
  ['Peisey-Vallandry', () => true, [6.752, 45.54, 6.812, 45.559]]
];
const sectorOf = p => SECTORS.findIndex(s => s[1](p[0], p[1], p[2]));

let app, worker, seq = 0, on = false, busy = false, again = false, timer = 0, blobUrl, table = null;
const wait = new Map(), state = {};
/** lines : tronçons échantillonnés {id, a, b} ; P : tous les points à la suite ; S : secteur de chaque point (-1 hors des Arcs). */
const lines = [], P = [], S = []; let ready;

function ask(msg) {
  if (!worker) {
    worker = new Worker(url('js/sun-worker.js'), { type: 'module' });
    worker.onmessage = ({ data }) => { const p = wait.get(data.id); wait.delete(data.id); data.error ? p[1](Error(data.error)) : p[0](data); };
    worker.onerror = e => { for (const p of wait.values()) p[1](Error(e.message)); wait.clear(); };
  }
  return new Promise((a, b) => { wait.set(++seq, [a, b]); worker.postMessage({ ...msg, id: seq, dem: DEM }); });
}
/** Les points ne sont gardés par le calcul que si le relief a pu être chargé : on réessaie après un échec. */
const prepare = () => ready ??= ask({ cmd: 'points', pts: P }).catch(e => { ready = null; throw e; });

function season() { // en mars : aujourd'hui et maintenant ; sinon la date choisie, ou le 15 mars à venir
  const n = now(), y = +n.date.slice(0, 4), m = +n.date.slice(5, 7);
  if (m === 3) return { date: n.date, min: Math.min(1020, Math.max(540, Math.round(n.min / 10) * 10)) };
  const s = store.get('soleil', null); return { date: s && s >= n.date ? s : `${m > 3 ? y + 1 : y}-03-15`, min: 660 };
}
const color = p => p >= .75 ? 's3' : p >= .5 ? 's2' : p >= .25 ? 's1' : 's0';
const pct = p => Math.round(p * 100) + ' %';
function bySector(lit) { const n = SECTORS.map(() => 0), t = SECTORS.map(() => 0); for (let i = 0; i < S.length; i++) if (S[i] >= 0) { t[S[i]]++; n[S[i]] += lit[i]; } return n.map((v, k) => t[k] ? v / t[k] : 0); }

async function draw() {
  if (busy) { again = true; return; } busy = true;
  const at = { ...state };
  try {
    await prepare(); const q = await ask({ cmd: 'image', ms: paris(at.date, at.min) });
    if (on) {
      const u = URL.createObjectURL(q.blob);
      if (!map.getSource('ombre')) { map.addSource('ombre', { type: 'image', url: u, coordinates: q.coords }); map.addLayer({ id: 'ombre', type: 'raster', source: 'ombre', paint: { 'raster-fade-duration': 0 } }, 'pistes-fill'); }
      else map.getSource('ombre').updateImage({ url: u, coordinates: q.coords });
      const old = blobUrl; blobUrl = u; if (old) setTimeout(() => URL.revokeObjectURL(old), 3000);
      const seg = { 1: [], 2: [], 3: [] };
      for (const l of lines) for (let i = l.a, s = -1; i <= l.b; i++) { const y = i < l.b && q.lit[i]; if (y && s < 0) s = i; if (!y && s >= 0) { if (i - s > 1) seg[l.r].push(P.slice(s, i).map(p => [p[0], p[1]])); s = -1; } }
      setLine('soleil', [1, 2, 3].map(r => ({ type: 'Feature', properties: { r }, geometry: { type: 'MultiLineString', coordinates: seg[r] } })));
      for (const l of ['ombre', 'soleil']) map.setLayoutProperty(l, 'visibility', 'visible');
      result(q, at);
    }
  } catch (e) { console.warn(e); stop(); $('#sun-now').innerHTML = '<p class="warn">Ombres indisponibles : le relief n’a pas pu être chargé. Réessayez avec du réseau.</p>'; $('#sun-chips').innerHTML = ''; }
  busy = false; if (again) { again = false; draw(); }
}
function result(q, at) {
  const sec = bySector(q.lit), order = sec.map((v, k) => [v, k]).sort((a, b) => b[0] - a[0]);
  $('#sun-chips').innerHTML = order.map(([v, k]) => `<button class="${color(v)}" data-s="${k}">${SECTORS[k][0]} <b>${pct(v)}</b></button>`).join('');
  const n = new Map(); for (const l of lines) { const r = n.get(l.id) || [0, 0]; for (let i = l.a; i < l.b; i++) { r[0] += q.lit[i]; r[1]++; } n.set(l.id, r); }
  const all = [...n].map(([id, r]) => [r[0] / r[1], app.items[id]]).filter(([, i]) => i.sector === 'arcs' && i.name && i.len > 250 && i.d !== 'horspiste');
  const best = all.filter(x => x[0] >= .75).sort((a, b) => b[1].len - a[1].len), good = order.filter(x => x[0] >= .6).map(x => SECTORS[x[1]][0]), bad = order.filter(x => x[0] < .3).map(x => SECTORS[x[1]][0]);
  $('#sun-now').innerHTML = q.alt <= 0 ? '<p class="mut">Le soleil est couché.</p>' : `<p><b>À ${hm(at.min)}, le ${nice(at.date)}</b><br>${good.length ? `Au soleil : ${good.join(', ')}.` : 'Aucun secteur n’est surtout au soleil.'}${bad.length ? `<br>À éviter, surtout à l'ombre : ${bad.join(', ')}.` : ''}</p>
    <h2>Pistes au soleil</h2><p class="mut small">${best.length} pistes sur ${all.length} sont au soleil sur au moins les trois quarts de leur longueur. Les plus longues :</p><ul class="list">${best.slice(0, 15).map(([p, i]) => `<li>${dot(i)}<button class="name" data-id="${i.id}">${esc(title(i))}<small>${pct(p)} au soleil · ${km(i.len)}</small></button></li>`).join('')}</ul>`;
  app.sun = { ...q, blob: undefined, at, sec, best };
}
async function hours() { // tableau secteur × heure pour la date choisie
  const d = state.date; if (table?.date === d) return;
  $('#sun-table').innerHTML = '<p class="mut">Calcul de la journée…</p>';
  try {
    await prepare(); const q = await ask({ cmd: 'hours', times: HOURS.map(h => paris(d, h * 60)) }); if (d !== state.date) return;
    const T = q.hours.map(bySector); table = { date: d, T, lit: q.hours };
    $('#sun-table').innerHTML = `<table class="sun"><tr><th></th>${HOURS.map(h => `<th>${h}h</th>`).join('')}</tr>${SECTORS.map((s, k) => `<tr><th><button data-s="${k}">${s[0]}</button></th>${T.map((t, i) => `<td><button class="${color(t[k])}" data-h="${HOURS[i]}" data-s="${k}" title="${s[0]} à ${HOURS[i]} h : ${pct(t[k])} au soleil" aria-label="${s[0]} à ${HOURS[i]} h : ${pct(t[k])} au soleil">${Math.round(t[k] * 100)}</button></td>`).join('')}</tr>`).join('')}</table>
      <p class="mut small">Part des pistes au soleil, en %. Touchez une case pour la voir sur la carte.</p>`;
    app.sunTable = table;
  } catch (e) { console.warn(e); $('#sun-table').innerHTML = ''; }
}
function sync() {
  $('#st').textContent = hm(state.min); $('#sr').value = state.min; $('#sd').value = state.date; $('#sdl').textContent = nice(state.date);
  document.querySelectorAll('[data-day]').forEach(b => b.classList.toggle('on', b.dataset.day === state.date));
}
function set(o) { Object.assign(state, o); if (o.date) { store.set('soleil', o.date); if (on) hours(); } sync(); if (on) draw(); }
function stop() { clearInterval(timer); timer = 0; const b = $('#sp'); if (b) b.textContent = '▶'; }
export function toggle(v) {
  on = v; stop(); $('#sunbar').hidden = !v; document.body.classList.toggle('sun', v); $('#sun-go').hidden = v;
  if (v) { draw(); hours(); } else for (const l of ['ombre', 'soleil']) if (map.getLayer(l)) map.setLayoutProperty(l, 'visibility', 'none');
}
function goSector(k) { if (mobile()) fold(true); view(SECTORS[k][2], { bearing: map.getBearing() }); }

export async function init(a) {
  app = a; Object.assign(state, season());
  const g = (await fetch(url('data/pistes.geojson')).then(q => q.json())).features;
  for (const f of g) if (f.geometry.type === 'LineString' && f.properties.m !== 2) { // un point tous les 35 m : chaque point pèse la même longueur de piste
    const c = f.geometry.coordinates, s = { id: f.properties.id, r: f.properties.r, a: P.length }, arcs = app.items[s.id].sector === 'arcs';
    for (let i = 1; i < c.length; i++) { const n = Math.max(1, Math.round(dist(c[i - 1], c[i]) / STEP)); for (let k = 0; k < n; k++) P.push([0, 1, 2].map(j => c[i - 1][j] + (c[i][j] - c[i - 1][j]) * k / n)); }
    P.push(c.at(-1)); s.b = P.length; lines.push(s); for (let i = s.a; i < s.b; i++) S.push(arcs ? sectorOf(P[i]) : -1);
  }
  addLine('soleil', { 'line-color': '#ffd21f', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 8.5, 14, 16, 17, 30], 'line-opacity': fade(.85), 'line-blur': 2 }, 'hi');
  const y = +state.date.slice(0, 4), v = el(`<h1>Soleil</h1><button id="sun-go" class="main" style="width:100%">Afficher le soleil sur la carte</button>
    <div class="chips"><button data-day="${y}-03-01">1er mars</button><button data-day="${y}-03-08">8 mars</button><button data-day="${y}-03-15">15 mars</button><button data-day="${y}-03-22">22 mars</button><button data-day="${y}-03-29">29 mars</button></div><label class="row">Autre date <input id="sd" type="date" class="grow"></label>
    <h2>Où skier au soleil</h2><div id="sun-table"></div><div id="sun-now"></div>
    <p class="mut small">Ombres du relief, calculées d'après la position du soleil. Les nuages et les arbres ne sont pas comptés : en forêt, attendez-vous à plus d'ombre.</p>`);
  addTab('soleil', 'Soleil', 'sun', v, () => { if (on) return; toggle(true); if (mobile()) fold(true); }); // au téléphone : la carte d'abord, le détail au second appui
  $('#sunbar').innerHTML = `<button id="sp" class="main" title="Faire défiler la journée" aria-label="Faire défiler la journée">▶</button><div id="sun-when"><output id="st"></output><span id="sdl"></span></div><input id="sr" type="range" min="${MIN}" max="${MAX}" step="10" aria-label="Heure"><button class="icon" id="sx" aria-label="Quitter le mode Soleil">${icon('x')}</button><div id="sun-chips"></div>`;
  sync();
  $('#sr').oninput = e => { stop(); set({ min: +e.target.value }); };
  $('#sd').onchange = e => { if (e.target.value) set({ date: e.target.value }); }; $('#sx').onclick = () => toggle(false); $('#sun-go').onclick = () => toggle(true);
  $('#sp').onclick = () => { if (timer) return stop(); if (state.min >= 1020) set({ min: 510 }); $('#sp').textContent = '❚❚'; timer = setInterval(() => { if (busy) return; if (state.min >= 1050) return stop(); set({ min: state.min + 10 }); }, 350); };
  const tap = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.day) set({ date: b.dataset.day }); if (b.dataset.h) { stop(); set({ min: b.dataset.h * 60 }); } if (b.dataset.s) goSector(+b.dataset.s); if (b.dataset.id) select(b.dataset.id); };
  v.addEventListener('click', tap); $('#sun-chips').onclick = tap;
  app.cardExtras.push((i, c) => {
    const L = lines.filter(l => l.id === i.id); if (!L.length) return;
    const d = el(`<div class="mut small">Au soleil le ${nice(state.date)}</div><div class="hours"></div>`); d.style.margin = '10px 0'; c.append(d);
    const day = state.date, show = h => { const box = $('.hours', d); if (box) box.innerHTML = h.map((m, k) => { let n = 0, t = 0; for (const l of L) for (let j = l.a; j < l.b; j++) { n += m[j]; t++; } const p = Math.round(n / t * 100); return `<span title="${p} % au soleil à ${HOURS[k]} h"><i style="--p:${p}%"></i>${HOURS[k]}h</span>`; }).join(''); };
    if (table?.date === day) show(table.lit); else prepare().then(() => ask({ cmd: 'hours', times: HOURS.map(h => paris(day, h * 60)) })).then(q => show(q.hours)).catch(() => d.remove());
  });
  app.soleil = { set, toggle, state, SECTORS, P, S };
}
