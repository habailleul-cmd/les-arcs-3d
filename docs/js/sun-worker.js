// Ombres portées du relief : altitudes sur une grille, puis balayage dans la direction opposée au soleil.
const Z = 12, X0 = 2122, X1 = 2127, Y0 = 1462, Y1 = 1468, T = 256, W = (X1 - X0 + 1) * T, H = (Y1 - Y0 + 1) * T, N = 2 ** Z;
const LAT = 45.55 * Math.PI / 180, CELL = 40075016.7 * Math.cos(LAT) / (N * T);
// partie affichée (le reste sert seulement à projeter les ombres des sommets voisins)
const OUT = { x: T, y: T, w: W - T, h: H - 2 * T };
let dem;
const lng = x => (X0 + x / T) / N * 360 - 180, lat = y => Math.atan(Math.sinh(Math.PI * (1 - 2 * (Y0 + y / T) / N))) * 180 / Math.PI;
const px = p => [((p[0] + 180) / 360 * N - X0) * T, ((1 - Math.asinh(Math.tan(p[1] * Math.PI / 180)) / Math.PI) / 2 * N - Y0) * T];
async function load(url) {
  const h = new Float32Array(W * H), jobs = [];
  for (let x = X0; x <= X1; x++) for (let y = Y0; y <= Y1; y++) jobs.push((async () => {
    const r = await fetch(url.replace('{z}', Z).replace('{x}', x).replace('{y}', y)); if (!r.ok) throw Error('relief ' + r.status);
    const b = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), c = new OffscreenCanvas(T, T).getContext('2d', { willReadFrequently: true });
    c.drawImage(b, 0, 0); const d = c.getImageData(0, 0, T, T).data;
    for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) { const k = (j * T + i) * 4; h[((y - Y0) * T + j) * W + (x - X0) * T + i] = d[k] * 256 + d[k + 1] + d[k + 2] / 256 - 32768; }
  })());
  await Promise.all(jobs); return h;
}
/** Position du soleil (formules simplifiées, précision ≈ 0,1°) : azimut depuis le nord et hauteur, en radians. */
export function sun(ms, la = LAT, lo = 6.81) {
  const r = Math.PI / 180, d = ms / 864e5 + 2440587.5 - 2451545, g = (357.529 + .98560028 * d) * r, q = 280.459 + .98564736 * d, L = (q + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * r, e = 23.439 * r;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L)), ha = (280.46062 + 360.98564737 * d + lo) * r - ra;
  const alt = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha));
  return { alt, az: Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(la) - Math.sin(la) * Math.cos(ha)) };
}
/** Hauteur de l'ombre au-dessus de chaque point (≤ 0 : au soleil). */
function shadow({ az, alt }) {
  const s = new Float32Array(W * H); if (alt <= 0) return s.fill(999);
  const sx = Math.sin(az), sy = -Math.cos(az), horiz = Math.abs(sx) > Math.abs(sy), m = Math.max(Math.abs(sx), Math.abs(sy)); // vers le soleil, en pixels
  const drop = CELL / m * Math.tan(alt), major = Math.sign(horiz ? sx : sy), minor = (horiz ? sy : sx) / m;
  const A = horiz ? W : H, B = horiz ? H : W, at = (a, b) => horiz ? b * W + a : a * W + b;
  const S = new Float32Array(W * H).fill(-1e4);
  for (let n = 1; n < A; n++) {
    const a = major > 0 ? A - 1 - n : n, q = a + major;
    for (let b = 0; b < B; b++) {
      const f = b + minor, b0 = Math.floor(f), t = f - b0; if (b0 < 0 || b0 + 1 >= B) continue;
      const i = at(q, b0), j = at(q, b0 + 1), v = Math.max(dem[i], S[i]) * (1 - t) + Math.max(dem[j], S[j]) * t - drop, k = at(a, b);
      S[k] = v; s[k] = v - dem[k];
    }
  }
  return s;
}
/** Un point est au soleil si aucun relief ne le masque et si sa pente n'est pas tournée dos au soleil. */
function lit({ s, p }, x, y) {
  const i = Math.round(x - .5), j = Math.round(y - .5), k = j * W + i; if (i < 1 || j < 1 || i > W - 2 || j > H - 2 || p.alt <= 0 || s[k] >= 3) return 0;
  const gx = (dem[k + 1] - dem[k - 1]) / (2 * CELL), gy = (dem[k + W] - dem[k - W]) / (2 * CELL);
  return -gx * Math.sin(p.az) * Math.cos(p.alt) + gy * Math.cos(p.az) * Math.cos(p.alt) + Math.sin(p.alt) > 0 ? 1 : 0;
}
async function image(ms) {
  const { p, s } = mask(ms), im = new ImageData(OUT.w, OUT.h), d = im.data;
  const lx = Math.sin(p.az) * Math.cos(p.alt), ly = -Math.cos(p.az) * Math.cos(p.alt), lz = Math.sin(p.alt);
  for (let j = 0; j < OUT.h; j++) for (let i = 0; i < OUT.w; i++) {
    const k = (j + OUT.y) * W + i + OUT.x, o = (j * OUT.w + i) * 4;
    const gx = (dem[k + 1 < W * H ? k + 1 : k] - dem[k - 1]) / (2 * CELL), gy = (dem[k + W] - dem[k - W]) / (2 * CELL), l = (-gx * lx - gy * ly + lz) / Math.hypot(gx, gy, 1);
    const sh = Math.max(Math.min(1, Math.max(0, (s[k] + 4) / 14)), l <= 0 ? 1 : 0);
    if (sh > .02) { d[o] = 14; d[o + 1] = 26; d[o + 2] = 66; d[o + 3] = 165 * sh; } else { d[o] = 255; d[o + 1] = 196; d[o + 2] = 70; d[o + 3] = 70 * Math.min(1, l * 1.3); }
  }
  const c = new OffscreenCanvas(OUT.w, OUT.h); c.getContext('2d').putImageData(im, 0, 0);
  return { blob: await c.convertToBlob(), s, p };
}
const cache = new Map();
const mask = ms => { if (!cache.has(ms)) { if (cache.size > 14) cache.delete(cache.keys().next().value); { const p = sun(ms); cache.set(ms, { s: shadow(p), p }); } } return cache.get(ms); };
let ready, points = [];
self.onmessage = async ({ data: q }) => {
  try {
    ready ??= load(q.dem).then(h => dem = h, e => { ready = null; throw e; }); await ready;
    if (q.cmd === 'points') { points = q.pts.map(px); postMessage({ id: q.id }); } // points des pistes, envoyés une seule fois
    else if (q.cmd === 'image') {
      const { blob, p } = await image(q.ms), m = mask(q.ms), a = OUT.x, b = OUT.y, c = a + OUT.w, e = b + OUT.h;
      postMessage({ id: q.id, blob, lit: Uint8Array.from(points, ([x, y]) => lit(m, x, y)), alt: p.alt, az: p.az, coords: [[lng(a), lat(b)], [lng(c), lat(b)], [lng(c), lat(e)], [lng(a), lat(e)]] });
    } else if (q.cmd === 'hours') postMessage({ id: q.id, hours: q.times.map(ms => { const m = mask(ms); return Uint8Array.from(points, ([x, y]) => lit(m, x, y)); }) });
  } catch (e) { postMessage({ id: q.id, error: String(e.message || e) }); }
};
