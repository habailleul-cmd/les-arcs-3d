// Survol : la caméra suit un tracé [lng, lat, altitude].
import { $, dist, icon, mobile } from './util.js';
import { map, exag, PIXELS } from './map.js';
let run = null;
const STEP = 15;
function resample(pts) {
  const out = [pts[0]]; let rest = STEP;
  for (let i = 1; i < pts.length; i++) {
    let a = pts[i - 1]; const b = pts[i]; let d = dist(a, b);
    while (d >= rest) { const t = rest / d; a = [0, 1, 2].map(k => a[k] + (b[k] - a[k]) * t); out.push(a); d -= rest; rest = STEP; }
    rest -= d;
  }
  out.push(pts.at(-1)); return out;
}
function smooth(p, w) { // moyenne glissante
  const n = p.length, S = [[0, 0, 0]]; for (const q of p) S.push(q.map((v, k) => v + S.at(-1)[k]));
  return p.map((_, i) => { const r = Math.min(w, i, n - 1 - i), a = i - r, b = i + r + 1; return [0, 1, 2].map(k => (S[b][k] - S[a][k]) / (b - a)); });
}
export function stop() {
  if (!run) return; cancelAnimationFrame(run.raf); run.mark.remove(); run = null; map.setPixelRatio(PIXELS);
  $('#flybar').hidden = true; map.setCenterClampedToGround(true);
  for (const h of ['dragPan', 'dragRotate', 'scrollZoom']) map[h].enable();
}
export function fly(raw) {
  stop();
  if (raw.length < 2) return;
  const p = resample(raw), soft = smooth(p, 14), look = smooth(p, 30), n = p.length;
  // un marqueur plutôt qu'une couche : sinon tout le relief est redessiné à chaque image
  const el = document.createElement('div'); el.className = 'flydot';
  const mark = new maplibregl.Marker({ element: el, opacityWhenCovered: '1' }).setLngLat(p[0]).addTo(map);
  map.setPixelRatio(1);
  for (const h of ['dragPan', 'dragRotate', 'scrollZoom']) map[h].disable();
  map.stop(); map.setCenterClampedToGround(false);
  const r = run = { i: 0, speed: 1, play: true, cam: null, last: 0, mark };
  if (mobile()) { $('#panel').classList.add('folded'); document.body.classList.remove('sheet'); }
  const bar = $('#flybar'); bar.hidden = false;
  bar.innerHTML = `<button class="main" id="fp">Pause</button><input id="fr" type="range" min="0" max="${n - 1}" step="0.1" value="0" aria-label="Avancement du survol"><output id="fa"></output><button id="fs" title="Vitesse">×1</button><button class="icon" id="fx" aria-label="Quitter le survol">${icon('x')}</button>`;
  $('#fp').onclick = () => { if (!r.play && r.i >= n - 1) { r.i = 0; r.cam = null; } r.play = !r.play; $('#fp').textContent = r.play ? 'Pause' : 'Lecture'; };
  $('#fr').oninput = e => { r.i = +e.target.value; r.cam = null; };
  $('#fs').onclick = () => { r.speed = { 1: 2, 2: 4, 4: 1 }[r.speed]; $('#fs').textContent = '×' + r.speed; };
  $('#fx').onclick = stop;
  const at = (q, i) => { i = Math.max(0, Math.min(n - 1, i)); const k = Math.min(n - 2, Math.floor(i)), t = i - k; return q[k].map((v, j) => v + (q[k + 1][j] - v) * t); };
  const base = Math.max(5, n / 110); // points par seconde : 110 s maximum en ×1
  const cosl = Math.cos(45.55 * Math.PI / 180);
  const frame = now => {
    if (run !== r) return;
    const dt = Math.min(.1, (now - (r.last || now)) / 1000); r.last = now;
    if (r.play) { r.i = Math.min(n - 1, r.i + dt * base * r.speed); if (r.i >= n - 1) { r.play = false; $('#fp').textContent = 'Rejouer'; } }
    const P = at(p, r.i), S = at(soft, r.i), a = at(look, r.i - 8), b = at(look, r.i + 22);
    let dx = (b[0] - a[0]) * cosl, dy = b[1] - a[1]; const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
    const back = 720 / 111132, ground = (x, y, z) => Math.max(z, (map.queryTerrainElevation([x, y]) ?? 0) / exag);
    const h = ground(S[0], S[1], S[2]), cx = S[0] - dx * back / cosl, cy = S[1] - dy * back;
    // la caméra monte autant qu'il faut pour qu'aucune crête ne cache le skieur
    let cz = Math.max(h + 230, ground(cx, cy, 0) + 130);
    for (let t = .15; t < 1; t += .085) cz = Math.max(cz, h + 20 + (ground(S[0] + (cx - S[0]) * t, S[1] + (cy - S[1]) * t, 0) + 25 - h - 20) / t);
    const want = [cx, cy, Math.min(cz, h + 1100), S[0], S[1], h + 20];
    const k = r.cam ? 1 - Math.exp(-dt * 2.2 * Math.max(1, r.speed * .8)) : 1;
    r.cam = r.cam ? r.cam.map((v, j) => v + (want[j] - v) * k) : want;
    const c = r.cam;
    map.jumpTo(map.calculateCameraOptionsFromTo(new maplibregl.LngLat(c[0], c[1]), c[2] * exag, new maplibregl.LngLat(c[3], c[4]), c[5] * exag));
    mark.setLngLat(P.slice(0, 2));
    $('#fr').value = r.i; $('#fa').textContent = Math.round(P[2]).toLocaleString('fr-FR') + ' m';
    r.raf = requestAnimationFrame(frame);
  };
  r.raf = requestAnimationFrame(frame);
}
export const flying = () => !!run;
