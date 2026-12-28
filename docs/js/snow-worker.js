// Transforme une photo aérienne d'été en paysage d'hiver : prés et alpages enneigés, forêts et falaises bleu-gris.
const lut = new Float32Array(512); // part de neige selon la clarté
for (let i = 0; i < 512; i++) { const t = Math.min(1, Math.max(0, (i / 2 - 58) / 50)); lut[i] = t * t * (3 - 2 * t); }
self.onmessage = async ({ data: { id, url } }) => {
  try {
    const r = await fetch(url); if (!r.ok) throw Error('photo ' + r.status);
    const b = await createImageBitmap(await r.blob()), c = new OffscreenCanvas(b.width, b.height), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(b, 0, 0);
    // la teinte est lue sur une copie floue : la compression de la photo crée des carrés de couleur qui se verraient sur la neige
    const q = c.width >> 3, h = c.height >> 3, t = new OffscreenCanvas(q, h).getContext('2d'); t.drawImage(b, 0, 0, q, h);
    const y = new OffscreenCanvas(c.width, c.height).getContext('2d', { willReadFrequently: true }); y.imageSmoothingQuality = 'high'; y.drawImage(t.canvas, 0, 0, c.width, c.height);
    const m = x.getImageData(0, 0, c.width, c.height), d = m.data, T = y.getImageData(0, 0, c.width, c.height).data;
    for (let i = 0; i < d.length; i += 4) {
      const R = d[i], G = d[i + 1], B = d[i + 2], L = .3 * R + .59 * G + .11 * B, green = Math.max(0, T[i + 1] - (T[i] + T[i + 2]) / 2);
      const s = lut[Math.min(511, Math.max(0, (L - green * .7) * 2 | 0))], f = .55 + L / 115, w = Math.min(1, .8 + L / 900 + (L - 110) / 650);
      d[i] = 47 * f * (1 - s) + 243 * w * s; d[i + 1] = 62 * f * (1 - s) + 248 * w * s; d[i + 2] = 84 * f * (1 - s) + 255 * w * s;
    }
    x.putImageData(m, 0, 0); const out = c.transferToImageBitmap(); postMessage({ id, out }, [out]);
  } catch (e) { postMessage({ id, error: String(e.message || e) }); }
};
