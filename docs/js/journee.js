import { $, esc, store, km, alt, dur, kind, title, dot, icon, toast } from './util.js';
import { map, addLine, setLine, view } from './map.js';
import { addTab, showTab, el, select, itemLi, pick } from './main.js';
import { router, routeOpts, placeInput, PLACES, bboxOf, drawRoute, stepsHtml, totalsHtml, bindSteps, near } from './route.js';
import { total } from './router.js';
import { fly, stop } from './flight.js';
import { parse, analyse } from './gpx.js';
let app, v;
const favs = () => store.get('favs', []).filter(id => app.items[id]);
const prog = () => store.get('prog', { from: PLACES[1], at: '09:15', ids: [] });
const saveProg = p => { store.set('prog', p); renderProg(); };

// ---------- favoris ----------
function toggleFav(id) { const f = favs(), k = f.indexOf(id); k < 0 ? f.push(id) : f.splice(k, 1); store.set('favs', f); renderFavs(); return k < 0; }
function renderFavs() {
  const f = favs(); $('#favs').innerHTML = f.length ? `<ul class="list">${f.map(id => itemLi(app.items[id], `<button class="icon" data-del="${id}" aria-label="Retirer des favoris">${icon('x')}</button>`)).join('')}</ul>` : '<p class="mut">Ouvrez une piste sur la carte puis « Favori » pour la retrouver ici.</p>';
}
// ---------- programme ----------
function renderProg() {
  const p = prog(), ids = p.ids.filter(id => app.items[id]);
  $('#pg-from').value = p.from.label; $('#pg-at').value = p.at; $('#pg-out').innerHTML = '';
  $('#pg').innerHTML = ids.length ? `<ul class="list">${ids.map((id, i) => `<li>${dot(app.items[id])}<button class="name" data-id="${id}">${esc(title(app.items[id]))}<small>${kind(app.items[id])}</small></button>
    <button class="icon" data-mv="${i},-1" aria-label="Monter" ${i ? '' : 'disabled'}>${icon('up')}</button><button class="icon" data-mv="${i},1" aria-label="Descendre" ${i < ids.length - 1 ? '' : 'disabled'}>${icon('down')}</button><button class="icon" data-rm="${i}" aria-label="Retirer">${icon('x')}</button></li>`).join('')}</ul>
    <button class="main" id="pg-go" style="width:100%">Calculer ma journée</button>` : '<p class="mut">Ajoutez des pistes ou des remontées depuis leur fiche avec « Au programme ».</p>';
  if (ids.length) $('#pg-go').onclick = planDay;
}
export function plan(p, o) { // enchaîne les trajets : début de chaque élément, puis l'élément lui-même, puis retour
  let pos = p.from; const steps = [], times = [];
  for (const id of p.ids) {
    const i = app.items[id]; if (!i) continue;
    const [s, e] = i.kind === 'piste' ? [i.top, i.bottom] : [i.bottom, i.top], S = { label: title(i), p: s }, E = { label: title(i), p: e };
    const level = i.kind === 'piste' && i.d !== 'horspiste' ? { ...o, levels: [...new Set([...o.levels, i.d])] } : o; // une piste choisie est toujours acceptée
    const a = router.route(pos, S, o), b = router.route(S, E, { ...level, prefer: id });
    if (!a || !b) return { fail: i }; steps.push(...a.steps); times.push([id, steps.reduce((x, y) => x + y.time, 0)]); steps.push(...b.steps); pos = E;
  }
  const back = router.route(pos, p.from, o); if (back) steps.push(...back.steps);
  return { ...total(steps), times, back: !!back };
}
function planDay() {
  stop(); const p = prog(), r = plan(p, routeOpts()), out = $('#pg-out');
  if (r.fail) { drawRoute(null); out.innerHTML = `<p class="warn">Impossible de rejoindre « ${esc(title(r.fail))} » avec les couleurs acceptées${routeOpts().arcsOnly ? ' et sans quitter Les Arcs' : ''}. Modifiez ces réglages dans l'onglet Trajet.</p>`; return; }
  const [h, m] = p.at.split(':').map(Number), clock = s => { const t = h * 60 + m + Math.round(s / 60); return `${Math.floor(t / 60) % 24} h ${String(t % 60).padStart(2, '0')}`; }, end = h * 60 + m + r.time / 60;
  drawRoute(r); view(bboxOf(r.pts));
  out.innerHTML = `${totalsHtml(r)}<p><b>Départ ${clock(0)}, retour ${clock(r.time)}</b> à ${esc(p.from.label)}, sans compter le repas.</p>${r.times.map(([id, t]) => `<div>${clock(t)} · ${esc(title(app.items[id]))}</div>`).join('')}
    ${end > 16 * 60 + 15 ? '<p class="warn">Retour après 16 h 15 : des remontées seront peut-être fermées.</p>' : ''}${r.back ? '' : '<p class="warn">Retour au départ impossible avec les couleurs acceptées.</p>'}
    <div class="row" style="margin-top:10px"><button class="main grow" id="pg-fly">Survoler la journée</button></div><h2>Étapes</h2>${stepsHtml(r)}`;
  $('#pg-fly').onclick = () => fly(r.pts); bindSteps(out, r); app.plan = r;
}
// ---------- rendez-vous ----------
let rdvMark;
const rdv = () => store.get('rdv', null);
/** Place le rendez-vous à un endroit connu (restaurant). */
export function setRdv(p, name) { store.set('rdv', { name, time: rdv()?.time || '12:30', p, place: near(p) }); renderRdv(); }
export const rdvText = r => `Rendez-vous ski${r.name ? ' : ' + r.name : ''} à ${r.time.replace(':', ' h ')}\n${r.place}\nhttps://www.google.com/maps/search/?api=1&query=${r.p[1].toFixed(5)}%2C${r.p[0].toFixed(5)}`;
function renderRdv() {
  const r = rdv(); rdvMark?.remove(); rdvMark = null;
  if (!r) { $('#rdv').innerHTML = `<button id="rdv-new" style="width:100%">Placer un rendez-vous sur la carte</button>`; }
  else {
    const m = document.createElement('div'); m.className = 'rdv'; m.textContent = 'RDV ' + r.time.replace(':', ' h '); rdvMark = new maplibregl.Marker({ element: m, anchor: 'bottom', opacityWhenCovered: '0.85' }).setLngLat(r.p).addTo(map);
    $('#rdv').innerHTML = `<div class="row"><div class="grow"><input type="text" id="rdv-n" placeholder="Nom, ex. pause déjeuner" aria-label="Nom du rendez-vous" maxlength="80"></div><div><input type="time" id="rdv-t" aria-label="Heure du rendez-vous"></div></div><p>${esc(r.place)}</p>
      <div class="row"><button class="main" id="rdv-cp">${navigator.share ? 'Partager' : 'Copier le message'}</button><button id="rdv-go">Y aller</button><button id="rdv-new">Déplacer</button><button class="icon" id="rdv-rm" aria-label="Supprimer le rendez-vous">${icon('x')}</button></div><p class="mut small">Le message contient un lien Google Maps à envoyer par WhatsApp ou SMS.</p>`;
    $('#rdv-n').value = r.name; $('#rdv-t').value = r.time;
    $('#rdv-n').oninput = e => store.set('rdv', { ...rdv(), name: e.target.value }); $('#rdv-t').onchange = e => { if (e.target.value) { store.set('rdv', { ...rdv(), time: e.target.value }); renderRdv(); } };
    $('#rdv-cp').onclick = async () => { const t = rdvText(rdv()); if (navigator.share) { try { await navigator.share({ text: t }); } catch { /* partage annulé */ } return; } try { await navigator.clipboard.writeText(t); toast('Message copié.'); } catch { prompt('Copiez ce message :', t); } };
    $('#rdv-go').onclick = () => { showTab('route'); app.route.setEnd('b', { label: 'Rendez-vous', p: r.p }); };
    $('#rdv-rm').onclick = () => { store.set('rdv', null); renderRdv(); };
  }
  $('#rdv-new').onclick = () => pick('Cliquez sur la carte à l’endroit du rendez-vous', p => { store.set('rdv', { name: rdv()?.name || '', time: rdv()?.time || '12:30', p, place: near(p) }); renderRdv(); });
}
// ---------- GPX ----------
export function loadGpx(text, name) {
  const r = analyse(parse(text), router.lifts, app.items); app.gpx = r; stop();
  setLine('gpx', r.segs.map(s => ({ type: 'Feature', properties: { c: s.dz > 0 || s.ride ? '#ffd23f' : '#ff3d8b' }, geometry: { type: 'LineString', coordinates: r.pts.slice(s.a, s.b + 1).map(q => q.p) } })));
  view(bboxOf(r.pts.map(q => q.p)));
  const hm = t => new Date(t * 1000).toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' });
  $('#gpx').innerHTML = `<p><b>${esc(name)}</b>${r.start ? ' · ' + new Date(r.start * 1000).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' }) : ''}</p><div class="stats"><div><b>${r.runs}</b><span>descente${r.runs > 1 ? 's' : ''}</span></div><div><b>${r.vmax === null ? '–' : Math.round(r.vmax) + ' km/h'}</b><span>vitesse max</span></div><div><b>${alt(r.down)}</b><span>dénivelé skié</span></div><div><b>${km(r.ski)}</b><span>de ski</span></div><div><b>${alt(r.zmax)}</b><span>point haut</span></div><div><b>${r.time ? dur(r.time) : '–'}</b><span>durée</span></div></div>
    <div class="row"><button class="main grow" id="gpx-fly">Survoler ma trace</button><button id="gpx-rm">Retirer</button></div><p class="mut small">Descentes en rose, montées en jaune. Vitesse moyennée sur 5 s.</p>
    <h2>${r.lifts.length} remontée${r.lifts.length > 1 ? 's' : ''} détectée${r.lifts.length > 1 ? 's' : ''}</h2><ul class="list">${r.lifts.map(l => `<li>${dot(app.items[l.g])}<button class="name" data-id="${l.g}">${esc(title(app.items[l.g]))}<small>${kind(app.items[l.g])}${l.t ? ' · ' + hm(l.t) : ''}</small></button></li>`).join('')}</ul>`;
  $('#gpx-fly').onclick = () => fly(r.pts.map(q => [...q.p, q.zs])); $('#gpx-rm').onclick = () => { setLine('gpx', []); $('#gpx').innerHTML = ''; stop(); };
}
const readFile = async f => { try { loadGpx(await f.text(), f.name); showTab('jour'); } catch (e) { console.warn(e); toast(e.message); } };

export async function init(a) {
  app = a;
  addLine('gpx', { 'line-color': ['get', 'c'], 'line-width': 4 }, 'pistes-name');
  map.addLayer({ id: 'gpx-case', type: 'line', source: 'gpx', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': 7 } }, 'gpx');
  v = el(`<h1>Journée</h1><h2>Programme</h2><div class="pick"><label for="pg-from">Départ</label><div><input type="text" id="pg-from"></div><input type="time" id="pg-at" style="width:116px;margin-left:6px;flex:none" aria-label="Heure de départ"></div><div id="pg"></div><div id="pg-out"></div>
    <h2>Pistes favorites</h2><div id="favs"></div><h2>Rendez-vous</h2><div id="rdv"></div>
    <h2>Ma trace GPX</h2><p class="mut small">Exportez votre journée depuis Strava, Garmin, Skitude… Le fichier reste sur votre ordinateur.</p><button id="gpx-open" style="width:100%">Importer un fichier GPX</button><input type="file" id="gpx-f" accept=".gpx" hidden><div id="gpx"></div>`);
  addTab('jour', 'Journée', 'day', v);
  placeInput($('#pg-from'), x => saveProg({ ...prog(), from: x })); $('#pg-at').onchange = e => { if (e.target.value) saveProg({ ...prog(), at: e.target.value }); };
  $('#gpx-open').onclick = () => $('#gpx-f').click(); $('#gpx-f').onchange = e => { if (e.target.files[0]) readFile(e.target.files[0]); e.target.value = ''; };
  addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer?.files[0]; if (f) readFile(f); });
  v.onclick = e => {
    const b = e.target.closest('button'); if (!b) return; const p = prog();
    if (b.dataset.id) select(b.dataset.id); if (b.dataset.del) toggleFav(b.dataset.del);
    if (b.dataset.rm) { p.ids.splice(+b.dataset.rm, 1); saveProg(p); }
    if (b.dataset.mv) { const [i, d] = b.dataset.mv.split(',').map(Number); [p.ids[i], p.ids[i + d]] = [p.ids[i + d], p.ids[i]]; saveProg(p); }
  };
  app.cardExtras.push((i, c) => {
    const f = () => favs().includes(i.id) ? '★ Favori' : '☆ Favori', d = el(`<button data-f>${f()}</button><button data-p>Au programme</button>`, 'row'); d.style.marginTop = '8px'; c.append(d);
    d.querySelector('[data-f]').onclick = e => { toggleFav(i.id); e.target.textContent = f(); };
    d.querySelector('[data-p]').onclick = () => { const p = prog(); p.ids.push(i.id); saveProg(p); toast(`Ajouté au programme (onglet Journée) : ${title(i)}`); };
  });
  renderFavs(); renderProg(); renderRdv();
}
