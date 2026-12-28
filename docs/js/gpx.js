// Lecture et analyse d'une trace GPX de ski. Aucun accès à la carte.
import { dist } from './util.js';
export function parse(text) {
  const x = new DOMParser().parseFromString(text, 'application/xml'); if (x.querySelector('parsererror')) throw Error("Ce fichier n'est pas un GPX lisible.");
  let seg = 0; const pts = [];
  for (const s of x.querySelectorAll('trkseg, rte')) { seg++; for (const p of s.querySelectorAll('trkpt, rtept')) {
    const t = Date.parse(p.querySelector('time')?.textContent), z = parseFloat(p.querySelector('ele')?.textContent), q = [+p.getAttribute('lon'), +p.getAttribute('lat')];
    if (Number.isFinite(q[0]) && Number.isFinite(q[1]) && (q[0] || q[1])) pts.push({ p: q, z: Number.isFinite(z) ? z : null, t: Number.isFinite(t) ? t / 1000 : null, seg });
  } }
  if (pts.length < 10) throw Error('Ce GPX ne contient pas de trace exploitable.');
  return pts;
}
/** lifts : [{g, c:[[lng,lat,z]…], both}] */
export function analyse(raw, lifts, items) {
  if (raw.some(q => q.z === null)) throw Error("Cette trace ne contient pas les altitudes : impossible de l'analyser.");
  const timed = raw.every(q => q.t !== null);
  let pts = raw.filter((q, i) => !i || !timed || q.t > raw[i - 1].t);
  // écarte les sauts GPS (> 45 m/s)
  if (timed) pts = pts.reduce((o, q) => { const l = o.at(-1); if (!l || dist(l.p, q.p) / (q.t - l.t) < 45) o.push(q); return o; }, []);
  // altitude lissée sur ~20 s
  const n = pts.length, zs = pts.map((q, i) => { let s = 0, c = 0; for (let k = i; k >= 0 && (timed ? q.t - pts[k].t <= 10 : i - k <= 3); k--) { s += pts[k].z; c++; } for (let k = i + 1; k < n && (timed ? pts[k].t - q.t <= 10 : k - i <= 3); k++) { s += pts[k].z; c++; } return s / c; });
  pts.forEach((q, i) => q.zs = zs[i]);
  // découpe en montées / descentes : on change de sens après 25 m de dénivelé inverse
  const cuts = [0]; let dir = 0, hi = 0, lo = 0;
  for (let i = 1; i < n; i++) {
    if (zs[i] > zs[hi]) hi = i; if (zs[i] < zs[lo]) lo = i;
    if (dir >= 0 && zs[hi] - zs[i] > 25) { if (hi) cuts.push(hi); dir = -1; lo = i; hi = i; }
    else if (dir <= 0 && zs[i] - zs[lo] > 25) { if (lo) cuts.push(lo); dir = 1; hi = i; lo = i; }
  }
  cuts.push(n - 1);
  const segs = [], cum = [0]; for (let i = 1; i < n; i++) cum.push(cum[i - 1] + dist(pts[i - 1].p, pts[i].p));
  for (let k = 1; k < cuts.length; k++) { const a = cuts[k - 1], b = cuts[k]; if (b > a) segs.push({ a, b, dz: zs[b] - zs[a], d: cum[b] - cum[a], time: timed ? pts[b].t - pts[a].t : null }); }
  const toLine = (p, c) => { let m = 1e9; for (let i = 1; i < c.length; i++) { const u = Math.cos(.795) * (p[0] - c[i - 1][0]), v = p[1] - c[i - 1][1], dx = Math.cos(.795) * (c[i][0] - c[i - 1][0]), dy = c[i][1] - c[i - 1][1]; const t = Math.max(0, Math.min(1, (u * dx + v * dy) / (dx * dx + dy * dy || 1))); m = Math.min(m, dist(p, [c[i - 1][0] + t * (c[i][0] - c[i - 1][0]), c[i - 1][1] + t * dy])); } return m; };
  const used = [];
  for (const s of segs) {
    if (Math.abs(s.dz) < 25) continue; const downhill = s.dz < 0;
    // une montée peut enchaîner plusieurs remontées : on cherche celles dont la gare basse puis haute sont franchies le long du câble
    const found = [];
    for (const l of lifts) {
      if (items[l.g].len < 150) continue; if (downhill && !['cable_car', 'funicular', 'gondola'].includes(items[l.g].type)) continue; const line = downhill ? [...l.c].reverse() : l.c, A = line[0], B = line.at(-1); let i0 = -1, d0 = 90, i1 = -1, d1 = 90;
      for (let i = s.a; i <= s.b; i++) { const d = dist(pts[i].p, A); if (d <= d0) { d0 = d; i0 = i; } }
      if (i0 < 0) continue; for (let i = i0; i <= s.b; i++) { const d = dist(pts[i].p, B); if (d < d1) { d1 = d; i1 = i; } }
      if (i1 < 0) continue; const step = Math.max(1, Math.floor((i1 - i0) / 20)); let e = 0, c = 0;
      for (let i = i0; i <= i1; i += step) { e += toLine(pts[i].p, line); c++; }
      if (e / c < (downhill ? 18 : 40)) found.push({ g: l.g, i0, i1, err: e / c, len: items[l.g].len });
    }
    found.sort((x, y) => y.len - x.len || x.err - y.err); const keep = [];
    for (const f of found) if (!keep.some(k => f.i0 < k.i1 - 2 && k.i0 < f.i1 - 2)) keep.push(f);
    s.lifts = keep.sort((x, y) => x.i0 - y.i0); s.ride = 0; if (downhill) for (const f of s.lifts) s.ride += zs[f.i0] - zs[f.i1]; // redescente en cabine : pas du ski
    used.push(...s.lifts.map(f => ({ g: f.g, t: timed ? pts[f.i0].t : null })));
  }
  const lifted = new Uint8Array(n); for (const s of segs) { if (s.dz > 0) for (let i = s.a; i <= s.b; i++) lifted[i] = 1; for (const f of s.lifts || []) for (let i = f.i0; i <= f.i1; i++) lifted[i] = 1; }
  // vitesse maximale : moyenne sur au moins 5 s, en descente seulement, pour ignorer les à-coups du GPS
  let vmax = 0; if (timed) for (let i = 0, j = 0; i < n; i++) { while (j < n - 1 && pts[j].t - pts[i].t < 5) j++; const dt = pts[j].t - pts[i].t; if (dt >= 5 && dt < 20 && !lifted[i] && !lifted[j]) vmax = Math.max(vmax, (cum[j] - cum[i]) / dt); }
  const downs = segs.filter(s => -s.dz - (s.ride || 0) > 40);
  return { pts, segs, runs: downs.length, vmax: timed ? vmax * 3.6 : null, down: segs.reduce((x, s) => x + (s.dz < 0 ? Math.max(0, -s.dz - (s.ride || 0)) : 0), 0), up: segs.reduce((x, s) => x + Math.max(0, s.dz), 0),
    ski: segs.filter(s => s.dz < 0).reduce((x, s) => x + s.d - (s.lifts || []).reduce((y, f) => y + cum[f.i1] - cum[f.i0], 0), 0), lifts: used, time: timed ? pts.at(-1).t - pts[0].t : null, zmax: Math.max(...zs), start: timed ? pts[0].t : null };
}
