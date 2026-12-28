import { $, store } from './util.js';
import { addTab, el } from './main.js';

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

export async function init() {
  const v = el(`<h2>Prévisions</h2><div id="wx"><p class="mut">Chargement…</p></div><div id="wx-h"></div>
    <h2>Avalanches</h2><p>Les Arcs dépendent du massif <b>Haute-Tarentaise</b>.</p><p><a href="https://meteofrance.com/meteo-montagne/alpes-du-nord/risques-avalanche" target="_blank" rel="noopener">Bulletin d'avalanche (BERA) de Météo-France</a></p>
    <p class="small mut">Météo : <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo.com</a> (CC BY 4.0)</p>`);
  addTab('meteo', 'Météo', 'cloud', v, showWeather);
}
