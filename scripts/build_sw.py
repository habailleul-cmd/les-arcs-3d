#!/usr/bin/env python3
"""Régénère docs/sw.js (liste et version des fichiers gardés hors ligne). À lancer après toute modification."""
import datetime, hashlib, json, os

DOCS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "docs")
CODE = """// Fichier généré par scripts/build_sw.py : ne pas modifier.
const V = '%s', APP = 'arcs3d-app-' + V, TILES = 'arcs3d-vues', FILES = %s;
const HOSTS = ['data.geopf.fr', 's3.amazonaws.com'];
self.addEventListener('install', e => e.waitUntil(caches.open(APP).then(c => Promise.all(FILES.map(async f => { // ?v= : jamais une ancienne copie gardée 10 min par GitHub
  const r = await fetch(f + '?v=' + V, { cache: 'reload' }); if (!r.ok) throw Error(f + ' ' + r.status); await c.put(f, r);
}))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('arcs3d-app-') && n !== APP).map(n => caches.delete(n)))).then(() => self.clients.claim())));
let puts = 0;
async function tile(req) {
  const hit = await caches.match(req.url, { ignoreVary: true }); if (hit) return hit;
  const r = await fetch(req);
  if (r.ok) { const c = await caches.open(TILES), copy = r.clone(); c.put(req.url, copy).catch(() => {}); if (++puts %% 200 === 0) c.keys().then(k => k.length > 2500 && k.slice(0, 600).forEach(q => c.delete(q))); }
  return r;
}
async function file(req) {
  const c = await caches.open(APP), hit = await c.match(req.mode === 'navigate' ? './' : req, { ignoreSearch: true });
  return hit || fetch(req);
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return;
  if (HOSTS.includes(u.hostname)) e.respondWith(tile(e.request));
  else if (u.href.startsWith(self.registration.scope)) e.respondWith(file(e.request));
});
"""


def main():
    files, h = [], hashlib.sha256(CODE.encode())
    for d, _, fs in os.walk(DOCS):
        for f in fs:
            rel = os.path.relpath(os.path.join(d, f), DOCS).replace(os.sep, "/")
            if f.startswith(".") or rel in ("sw.js", "version.json") or f.endswith((".tmp", ".txt")):
                continue
            files.append("./" if rel == "index.html" else rel)
    for f in sorted(files):
        with open(os.path.join(DOCS, "index.html" if f == "./" else f), "rb") as s:
            h.update(f.encode() + s.read())
    v, path = h.hexdigest()[:12], os.path.join(DOCS, "version.json")
    try:
        with open(path, encoding="utf-8") as f:
            old = json.load(f)["v"]
    except (OSError, ValueError, KeyError):
        old = None
    if old != v:  # la date ne change que si le contenu change
        with open(path, "w", encoding="utf-8") as f:
            json.dump({"v": v, "date": datetime.datetime.now().astimezone().isoformat(timespec="minutes")}, f)
    files.append("version.json")
    with open(os.path.join(DOCS, "sw.js"), "w", encoding="utf-8") as o:
        o.write(CODE % (v, json.dumps(sorted(files))))
    print("Version hors ligne : %s (%d fichiers)" % (v, len(files)))


if __name__ == "__main__":
    main()
