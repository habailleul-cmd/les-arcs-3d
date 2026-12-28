// Fonctionnement sans réseau : l'app est gardée sur l'appareil, et le fond de carte des Arcs peut être téléchargé.
import { store, toast, url } from './util.js';
import { DEM, SAT } from './map.js';
const NAME = 'arcs3d-hors-ligne', BOX = [6.752, 45.53, 6.872, 45.62], WIDE = [6.51, 45.3, 7.02, 45.7];
const T = (lng, lat, z) => { const n = 2 ** z, r = lat * Math.PI / 180; return [Math.floor((lng + 180) / 360 * n), Math.floor((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 * n)]; };
function tiles(tpl, b, a, z) {
  const out = []; for (; a <= z; a++) { const [x0, y1] = T(b[0], b[1], a), [x1, y0] = T(b[2], b[3], a); for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) out.push(tpl.replace('{z}', a).replace('{x}', x).replace('{y}', y)); } return out;
}
export const list = () => [...tiles(DEM, WIDE, 7, 12), ...tiles(DEM, BOX, 13, 14), ...tiles(SAT, WIDE, 7, 12), ...tiles(SAT, BOX, 13, 16)];
export const enabled = 'serviceWorker' in navigator && (location.protocol === 'https:' || new URLSearchParams(location.search).has('sw'));

// ---------- mises à jour ----------
// L'app cherche une nouvelle version à l'ouverture, à chaque retour à l'écran et toutes les minutes, puis s'actualise.
let reg = null, fresh = false, touched = false;
const had = enabled && !!navigator.serviceWorker.controller; // faux à la toute première visite
function apply() { // sans déranger : tout de suite si l'app vient de s'ouvrir ou n'est pas à l'écran, sinon on propose
  if (document.hidden || !touched) return location.reload();
  if (document.querySelector('#maj')) return;
  const b = document.createElement('button'); b.id = 'maj'; b.className = 'main'; b.textContent = 'Nouvelle version : actualiser'; b.onclick = () => location.reload(); document.body.append(b);
}
export async function check() {
  if (!reg) return 'non';
  try { await reg.update(); } catch { return 'réseau'; }
  return reg.installing || reg.waiting || fresh ? 'oui' : 'non';
}
if (enabled) {
  for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => touched = true, { once: true, capture: true });
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !fresh) { fresh = true; apply(); } });
  navigator.serviceWorker.register(url('sw.js'), { updateViaCache: 'none' }).then(r => { reg = r; }).catch(e => console.warn('hors ligne', e));
  document.addEventListener('visibilitychange', () => { if (fresh) location.reload(); else if (!document.hidden) check(); });
  setInterval(() => { if (!document.hidden) check(); }, 60000);
}

export function offline(root) {
  if (!enabled) return;
  const draw = () => {
    const d = store.get('offline', null);
    root.innerHTML = `<h2>Sans réseau</h2><p class="mut small">${d ? `Carte des Arcs enregistrée sur cet appareil le ${new Date(d).toLocaleDateString('fr-FR')}. Itinéraires, fiches et GPS marchent sans réseau.` : 'Enregistrez le relief et les photos des Arcs sur cet appareil avant de partir, en Wi-Fi (environ 25 Mo).'}</p><button style="width:100%">${d ? 'Enregistrer à nouveau' : 'Enregistrer la carte'}</button>`;
    root.querySelector('button').onclick = save;
    const u = document.createElement('div'); root.append(u); u.innerHTML = '<h2>Version de l’app</h2><p class="mut small"></p><button style="width:100%">Vérifier les mises à jour</button>';
    fetch(url('version.json')).then(r => r.json()).then(v => u.querySelector('p').textContent = 'Version du ' + new Date(v.date).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) + '. Les nouvelles versions s’installent toutes seules.').catch(() => {});
    u.querySelector('button').onclick = async () => { const r = await check(); toast(r === 'oui' ? 'Nouvelle version trouvée : installation…' : r === 'réseau' ? 'Pas de réseau : réessayez plus tard.' : 'Vous avez la dernière version.'); };
  };
  const save = async e => {
    const b = e.target, all = list(), c = await caches.open(NAME); let n = 0, bad = 0; b.disabled = true; b.textContent = 'Enregistrement…';
    navigator.storage?.persist?.();
    const one = async u => {
      for (let k = 0; k < 3; k++) try { if (await c.match(u, { ignoreVary: true })) return; const r = await fetch(u); if (!r.ok) throw Error(r.status); await c.put(u, r); return; } catch { await new Promise(r => setTimeout(r, 500 * (k + 1))); }
      bad++;
    };
    await Promise.all(Array.from({ length: 6 }, async () => { while (all.length) { await one(all.pop()); n++; b.textContent = `Enregistrement… ${Math.round(n / (n + all.length) * 100)} %`; } }));
    if (bad > n * .02) { toast('Enregistrement incomplet : vérifiez le réseau, puis réessayez.'); b.disabled = false; b.textContent = "Reprendre l'enregistrement"; return; }
    store.set('offline', Date.now()); toast('Carte enregistrée : elle marchera sans réseau.'); draw();
  };
  draw();
}
