import { $, esc, km, title, dot, toast, icon, url, store } from './util.js';
import { map, DEM } from './map.js';
import { addTab, el, select } from './main.js';

// ---------- météo (Open-Meteo) ----------
const PTS = [{ n: 'Aiguille Rouge', z: 3204, p: [6.8475, 45.5517] }, { n: 'Arc 1800', z: 1750, p: [6.7794, 45.5728] }];
const WMO = c => c === 0 ? '☀️ Grand soleil' : c <= 2 ? '🌤️ Peu nuageux' : c === 3 ? '☁️ Couvert' : c <= 48 ? '🌫️ Brouillard' : c <= 57 ? '🌧️ Bruine' : c <= 67 ? '🌧️ Pluie' : c <= 77 ? '🌨️ Neige' : c <= 82 ? '🌧️ Averses' : c <= 86 ? '🌨️ Averses de neige' : '⛈️ Orage';
const r = v => v == null ? '–' : Math.round(v), deg = v => r(v).toString().replace('-', '−') + '°';
let wx = null, at = 0, stale = 0;
async function weather() {
  if (wx && Date.now() - at < 18e5) return wx;
  const u = 'https://api.open-meteo.com/v1/forecast?' + new URLSearchParams({ latitude: PTS.map(p => p.p[1]), longitude: PTS.map(p => p.p[0]), elevation: PTS.map(p => p.z), hourly: 'temperature_2m,wind_speed_10m,wind_gusts_10m,snowfall,freezing_level_height,weather_code', daily: 'weather_code,temperature_2m_max,temperature_2m_min,snowfall_sum,wind_gusts_10m_max', forecast_days: 7, timezone: 'Europe/Paris' });
  try { const q = await fetch(u); if (!q.ok) throw Error('Open-Meteo ' + q.status); wx = await q.json(); at = Date.now(); store.set('meteo', { wx, at }); stale = 0; }
  catch (e) { const s = store.get('meteo', null); if (!s || Date.now() - s.at > 3 * 864e5) throw e; wx = s.wx; stale = s.at; at = 0; } // sans réseau : dernière prévision reçue
  return wx;
}
const dayName = d => new Date(d + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' });
function renderDay(i) {
  const [s, b] = wx, H = [9, 11, 13, 15, 17].map(h => i * 24 + h), g = Math.max(...Array.from({ length: 9 }, (_, k) => s.hourly.wind_gusts_10m[i * 24 + 9 + k] ?? 0));
  $('#wx-h').innerHTML = `<h2>${new Date(s.daily.time[i] + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
  ${g >= 70 ? `<p class="warn">Rafales jusqu'à ${r(g)} km/h au sommet : les remontées d'altitude peuvent fermer.</p>` : ''}
  <table class="wx"><tr><th></th>${H.map(h => `<th>${h % 24} h</th>`).join('')}</tr>
  <tr><th>Ciel</th>${H.map(h => { const w = WMO(b.hourly.weather_code[h]); return `<td title="${w.slice(w.indexOf(' ') + 1)}">${w.split(' ')[0]}</td>`; }).join('')}</tr>
  <tr><th>Sommet</th>${H.map(h => `<td>${deg(s.hourly.temperature_2m[h])}</td>`).join('')}</tr><tr><th>Station</th>${H.map(h => `<td>${deg(b.hourly.temperature_2m[h])}</td>`).join('')}</tr>
  <tr><th>Vent sommet</th>${H.map(h => `<td>${r(s.hourly.wind_speed_10m[h])}</td>`).join('')}</tr><tr><th>Rafales</th>${H.map(h => `<td>${r(s.hourly.wind_gusts_10m[h])}</td>`).join('')}</tr>
  <tr><th>Iso 0 °C</th>${H.map(h => `<td>${s.hourly.freezing_level_height[h] == null ? '–' : (Math.round(s.hourly.freezing_level_height[h] / 50) * 50).toLocaleString('fr-FR')}</td>`).join('')}</tr></table><p class="small mut">Vent en km/h, isotherme en mètres.</p>`;
  document.querySelectorAll('[data-d]').forEach(x => x.classList.toggle('sel', +x.dataset.d === i));
}
async function showWeather() {
  try {
    const [s, b] = await weather();
    $('#wx').innerHTML = (stale ? `<p class="warn">Pas de réseau : prévision reçue le ${new Date(stale).toLocaleString('fr-FR', { weekday: 'long', hour: '2-digit', minute: '2-digit' })}.</p>` : '') + `<div class="day h"><span></span><span>Sommet 3 204 m</span><span>Arc 1800</span></div>` + s.daily.time.map((d, i) => `<button class="day" data-d="${i}"><b>${dayName(d)}<br>${WMO(b.daily.weather_code[i]).split(' ')[0]}</b>
      ${[s, b].map(x => `<span>${deg(x.daily.temperature_2m_min[i])} / ${deg(x.daily.temperature_2m_max[i])}<br><span class="mut">${x.daily.snowfall_sum[i] >= .5 ? `<b class="snow">+${r(x.daily.snowfall_sum[i])} cm</b> · ` : ''}raf. ${r(x.daily.wind_gusts_10m_max[i])}</span></span>`).join('')}</button>`).join('');
    document.querySelectorAll('[data-d]').forEach(x => x.onclick = () => renderDay(+x.dataset.d)); renderDay(0);
  } catch (e) { console.warn(e); $('#wx').innerHTML = '<p class="warn">Météo indisponible pour le moment. Rouvrez cet onglet pour réessayer.</p>'; }
}

// ---------- ensoleillement ----------
/** Instant correspondant à une heure locale des Arcs, quel que soit le fuseau du PC. */
export function paris(date, min) {
  const g = Date.parse(date + 'T00:00Z') + min * 6e4, f = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(g).split(':');
  let off = f[0] * 60 + +f[1] - ((min % 1440) + 1440) % 1440; if (off < -720) off += 1440; if (off > 720) off -= 1440; return g - off * 6e4;
}
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
const hm = m => Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0');
let worker, seq = 0, runs = [], pts = {}, busy = false, again = false, on = false; const wait = new Map();
function ask(msg) {
  if (!worker) { worker = new Worker(url('js/sun-worker.js'), { type: 'module' }); worker.onmessage = ({ data }) => { const p = wait.get(data.id); wait.delete(data.id); data.error ? p[1](Error(data.error)) : p[0](data); }; worker.onerror = e => { for (const p of wait.values()) p[1](Error(e.message)); wait.clear(); }; }
  return new Promise((a, b) => { wait.set(++seq, [a, b]); worker.postMessage({ ...msg, id: seq, dem: DEM }); });
}
const state = { date: today(), min: 660 };
let blobUrl;
async function draw() {
  if (busy) { again = true; return; } busy = true;
  try {
    const q = await ask({ cmd: 'image', ms: paris(state.date, state.min), runs: runs.map(i => pts[i.id]) });
    const url = URL.createObjectURL(q.blob);
    if (on) {
      if (!map.getSource('ombre')) { map.addSource('ombre', { type: 'image', url, coordinates: q.coords }); map.addLayer({ id: 'ombre', type: 'raster', source: 'ombre', paint: { 'raster-fade-duration': 0, 'raster-opacity': .9 } }, 'pistes-fill'); }
      else map.getSource('ombre').updateImage({ url, coordinates: q.coords });
      const old = blobUrl; blobUrl = url; setTimeout(() => old && URL.revokeObjectURL(old), 3000);
      map.setLayoutProperty('ombre', 'visibility', 'visible');
      const best = runs.map((i, k) => [q.part[k], i]).filter(x => x[0] > .5).sort((a, b) => b[0] - a[0] || b[1].len - a[1].len);
      $('#sun-list').innerHTML = q.alt <= 0 ? '<p class="mut">Le soleil est couché.</p>' : `<p>${best.length} pistes des Arcs sur ${runs.length} sont surtout au soleil à ${hm(state.min)}.</p><ul class="list">${best.slice(0, 12).map(([p, i]) => `<li>${dot(i)}<button class="name" data-id="${i.id}">${esc(title(i))}<small>${Math.round(p * 100)} % au soleil · ${km(i.len)}</small></button></li>`).join('')}</ul>`;
      app.sun = { ...q, blob: undefined, best };
    } else URL.revokeObjectURL(url);
  } catch (e) { console.warn(e); $('#sun-list').innerHTML = '<p class="warn">Ombres indisponibles : le relief n’a pas pu être chargé. Réessayez avec du réseau.</p>'; }
  busy = false; if (again) { again = false; draw(); }
}
let app;
function toggle(v) {
  on = v; $('#sun-go').textContent = v ? 'Masquer les ombres' : 'Afficher les ombres sur la carte'; $('#sun-go').classList.toggle('main', !v); $('#sunbar').hidden = !v;
  if (v) { $('#sun-list').innerHTML = '<p class="mut">Calcul des ombres…</p>'; draw(); } else { $('#sun-list').innerHTML = ''; if (map.getLayer('ombre')) map.setLayoutProperty('ombre', 'visibility', 'none'); }
}
function bar() {
  $('#sunbar').innerHTML = `${icon('sun')}<output id="st"></output><input id="sr" type="range" min="450" max="1080" step="10" aria-label="Heure"><input id="sd" type="date" aria-label="Date"><button class="icon" id="sx" aria-label="Masquer les ombres">${icon('x')}</button>`;
  $('#sr').value = state.min; $('#sd').value = state.date; $('#st').textContent = hm(state.min);
  $('#sr').oninput = e => { state.min = +e.target.value; $('#st').textContent = hm(state.min); draw(); };
  $('#sd').onchange = e => { if (e.target.value) { state.date = e.target.value; draw(); } }; $('#sx').onclick = () => toggle(false);
}
export async function init(a) {
  app = a;
  const g = (await fetch(url('data/pistes.geojson')).then(q => q.json())).features;
  for (const f of g) if (f.geometry.type === 'LineString') { const c = f.geometry.coordinates, P = pts[f.properties.id] ??= []; const st = Math.max(1, Math.floor(c.length / 25)); for (let i = 0; i < c.length; i += st) P.push(c[i].slice(0, 2)); }
  runs = Object.values(app.items).filter(i => i.kind === 'piste' && i.sector === 'arcs' && i.name && i.len > 250 && pts[i.id]);
  const v = el(`<h2>Prévisions</h2><div id="wx"><p class="mut">Chargement…</p></div><div id="wx-h"></div>
    <h2>Avalanches</h2><p>Les Arcs dépendent du massif <b>Haute-Tarentaise</b>.</p><p><a href="https://meteofrance.com/meteo-montagne/alpes-du-nord/risques-avalanche" target="_blank" rel="noopener">Bulletin d'avalanche (BERA) de Météo-France</a></p>
    <h2>Soleil et ombre</h2><p class="mut small">Ombres portées par le relief, sans les nuages ni la forêt.</p><button id="sun-go" class="main" style="width:100%">Afficher les ombres sur la carte</button><div id="sun-list"></div>
    <p class="small mut">Météo : <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo.com</a> (CC BY 4.0)</p>`);
  addTab('meteo', 'Météo', 'sun', v, showWeather); bar();
  $('#sun-go').onclick = () => toggle(!on); $('#sun-list').onclick = e => { const b = e.target.closest('[data-id]'); if (b) select(b.dataset.id); };
  app.cardExtras.push((i, c) => {
    if (i.kind !== 'piste' || !pts[i.id]) return;
    const d = el(`<div class="mut small">Ensoleillement ${state.date === today() ? "aujourd'hui" : 'le ' + state.date.split('-').reverse().join('/')}</div><div class="hours"></div>`); d.style.margin = '10px 0'; c.append(d);
    const hs = [9, 10, 11, 12, 13, 14, 15, 16, 17], step = Math.max(1, Math.floor(pts[i.id].length / 60));
    ask({ cmd: 'day', pts: pts[i.id].filter((_, k) => k % step === 0), times: hs.map(h => paris(state.date, h * 60)) })
      .then(q => $('.hours', d).innerHTML = q.day.map((p, k) => `<span title="${Math.round(p * 100)} % au soleil à ${hs[k]} h"><i style="--p:${Math.round(p * 100)}%"></i>${hs[k]}h</span>`).join('')).catch(() => d.remove());
  });
  app.sunState = state;
}
