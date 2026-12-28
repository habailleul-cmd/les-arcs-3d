// Calcul d'itinéraire (plus court chemin en temps) sur le graphe pistes + remontées. Aucun accès à la page.
import { dist } from './util.js';
const SPEED = { verte: 4.2, bleue: 5.5, rouge: 5.5, noire: 3.8, liaison: 3, snowpark: 4, inconnue: 4 }; // m/s, pauses comprises
export const ALL = ['verte', 'bleue', 'rouge', 'noire'];
const WAIT = { magic_carpet: 40, rope_tow: 40, platter: 100, drag_lift: 100, 't-bar': 100 };
const LIMIT = 6.75;

export class Router {
  constructor(g, items) {
    this.items = items; this.lifts = g.lifts; this.nodes = g.nodes; this.adj = g.nodes.map(() => []);
    const add = (a, b, t, g, d, x) => this.adj[a].push({ a, b, t, g, d, ...x });
    for (const l of g.lines) for (let i = 1; i < l.n.length; i++) {
      const a = l.n[i - 1], b = l.n[i], d = dist(g.nodes[a], g.nodes[b]);
      add(a, b, 'piste', l.g, d); if (l.both) add(b, a, 'piste', l.g, d);
    }
    for (const l of g.lifts) { const d = items[l.g].len; add(l.a, l.b, 'lift', l.g, d, { c: l.c }); if (l.both) add(l.b, l.a, 'lift', l.g, d, { c: [...l.c].reverse() }); }
    for (const s of g.areas) for (const [a, b, d] of s.e) add(a, b, 'piste', s.g, d);
    for (const [a, b, d] of g.links) add(a, b, 'walk', null, d);
  }
  allowed(e, o) {
    if (o.arcsOnly && this.nodes[e.b][0] < LIMIT) return false;
    if (e.t !== 'piste') return true;
    const d = this.items[e.g].d;
    if (ALL.includes(d)) return o.levels.includes(d);
    return d === 'liaison' || (d !== 'horspiste' && o.levels.includes('rouge'));
  }
  time(e, o) {
    const dz = this.nodes[e.b][2] - this.nodes[e.a][2];
    if (e.t === 'lift') return this.items[e.g].dur + (WAIT[this.items[e.g].type] ?? 180);
    if (e.t === 'walk') return dz < -3 ? e.d / 2 + 4 : e.d / 1 + Math.max(0, dz) * 4 + 4;
    if (dz > 1 && dz / e.d > .03) return e.d / 1 + dz * 4;
    return e.d / (SPEED[this.items[e.g].d] * (o.pace || 1));
  }
  cost(e, o) {
    const t = this.time(e, o);
    // redescendre en remontée : seulement si aucune piste autorisée ne convient
    if (e.t === 'lift') return t + 45 + (this.nodes[e.a][2] - this.nodes[e.b][2] > 120 ? 3600 : 0);
    if (e.t === 'walk') return t * 1.5;
    const d = this.items[e.g].d;
    return t * (o.prefer === e.g ? .15 : d === 'inconnue' || d === 'snowpark' ? 2.5 : 1);
  }
  /** Points du graphe accessibles à pied autour d'un point. */
  around(p, r) {
    const near = [];
    for (let i = 0; i < this.nodes.length; i++) { const d = dist(p, this.nodes[i]); if (d < r) near.push([i, d]); }
    if (!near.length) return near;
    const z = p[2] ?? this.nodes[near.reduce((a, b) => b[1] < a[1] ? b : a)[0]][2];
    return near.filter(([i, d]) => Math.abs(this.nodes[i][2] - z) < 12 + d * .25);
  }
  route(from, to, o) {
    for (const r of [80, 250, 500]) {
      const R = q => Math.max(r, q.r || 0), s = this.around(from.p, R(from)), t = this.around(to.p, R(to));
      if (s.length && t.length) { const x = this.dijkstra(s, t, o); if (x) return this.describe(x, o); }
    }
    return null;
  }
  dijkstra(starts, ends, o) {
    const N = this.nodes.length, D = new Float64Array(N).fill(Infinity), prev = new Array(N), end = new Map(ends), done = new Uint8Array(N);
    const H = []; // tas binaire [coût, nœud]
    const push = (c, n) => { let i = H.push([c, n]) - 1; while (i) { const p = i - 1 >> 1; if (H[p][0] <= H[i][0]) break; [H[p], H[i]] = [H[i], H[p]]; i = p; } };
    const pop = () => { const top = H[0], l = H.pop(); if (H.length) { H[0] = l; for (let i = 0; ;) { let k = 2 * i + 1; if (k >= H.length) break; if (k + 1 < H.length && H[k + 1][0] < H[k][0]) k++; if (H[i][0] <= H[k][0]) break; [H[k], H[i]] = [H[i], H[k]]; i = k; } } return top; };
    for (const [n, d] of starts) if (d * 1.5 < D[n]) { D[n] = d * 1.5; push(D[n], n); }
    let best = Infinity, last = -1;
    while (H.length) {
      const [c, n] = pop(); if (done[n]) continue; if (c >= best) break; done[n] = 1;
      if (end.has(n) && c + end.get(n) * 1.5 < best) { best = c + end.get(n) * 1.5; last = n; }
      for (const e of this.adj[n]) {
        if (done[e.b] || !this.allowed(e, o)) continue;
        const k = c + this.cost(e, o); if (k < D[e.b]) { D[e.b] = k; prev[e.b] = e; push(k, e.b); }
      }
    }
    if (last < 0) return null;
    const path = []; for (let n = last; prev[n]; n = prev[n].a) path.unshift(prev[n]);
    return path;
  }
  describe(path, o) {
    const steps = [], parts = i => (i.name || '').split(', ');
    // même piste : même couleur et même nom (une portion commune porte les deux noms, « Plan, Edelweiss »)
    const same = (x, y) => { if (x.t !== y.t || x.t === 'lift') return false; if (x.t === 'walk') return true; const i = this.items[x.g], j = this.items[y.g]; return i.d === j.d && parts(i).some(n => parts(j).includes(n)); };
    const hard = s => s.t === 'piste' ? ALL.indexOf(this.items[s.g].d) : -1;
    for (const e of path) {
      const i = this.items[e.g], t = this.time(e, o), a = this.nodes[e.a], b = this.nodes[e.b];
      let s = steps.at(-1);
      if (!s || e.t === 'lift' || !same(s, e)) steps.push(s = { t: e.t, g: e.g, d: 0, time: 0, pts: [a], z0: a[2] });
      s.d += e.d; s.time += t; s.z1 = b[2]; s.pts.push(...(e.c ? e.c.slice(1) : [b]));
    }
    // absorbe les micro-tronçons dans l'étape voisine
    for (let i = 0; i < steps.length; i++) {
      const s = steps[i], n = steps[i + 1], p = steps[i - 1];
      if (p && same(p, s)) { join(p, s); steps.splice(i--, 1); continue; }
      // une portion plus difficile que ses voisines reste toujours affichée
      const ok = x => x && x.t !== 'lift' && (s.t === 'walk' || x.t === 'piste' && hard(x) >= hard(s));
      if (s.t === 'lift' || s.d >= (s.t === 'walk' ? 60 : 160)) continue;
      if (ok(n)) { n.pts = [...s.pts, ...n.pts.slice(1)]; n.d += s.d; n.time += s.time; n.z0 = s.z0; steps.splice(i--, 1); }
      else if (ok(p)) { join(p, s); steps.splice(i--, 1); }
    }
    function join(p, s) { p.pts.push(...s.pts.slice(1)); p.d += s.d; p.time += s.time; p.z1 = s.z1; }
    return total(steps);
  }
}
export function total(steps) {
  const pts = steps.flatMap((s, i) => i ? s.pts.slice(1) : s.pts), run = steps.filter(s => s.t === 'piste'), lift = steps.filter(s => s.t === 'lift');
  return { steps, pts, time: steps.reduce((a, s) => a + s.time, 0), ski: run.reduce((a, s) => a + s.d, 0), lift: lift.reduce((a, s) => a + s.d, 0), lifts: lift.length,
    down: run.reduce((a, s) => a + Math.max(0, s.z0 - s.z1), 0), up: lift.reduce((a, s) => a + Math.max(0, s.z1 - s.z0), 0) };
}
