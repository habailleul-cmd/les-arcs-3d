#!/usr/bin/env python3
"""Régénère docs/sw.js (liste et version des fichiers gardés hors ligne). À lancer après toute modification."""
import hashlib, json, os

DOCS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "docs")
CODE = """// Fichier généré par scripts/build_sw.py : ne pas modifier.
const APP = 'arcs3d-app-%s', TILES = 'arcs3d-vues', FILES = %s;
const HOSTS = ['data.geopf.fr', 's3.amazonaws.com'];
self.addEventListener('install', e => e.waitUntil(caches.open(APP).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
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
            if f.startswith(".") or rel == "sw.js" or f.endswith((".tmp", ".txt")):
                continue
            files.append("./" if rel == "index.html" else rel)
    for f in sorted(files):
        with open(os.path.join(DOCS, "index.html" if f == "./" else f), "rb") as s:
            h.update(f.encode() + s.read())
    with open(os.path.join(DOCS, "sw.js"), "w", encoding="utf-8") as o:
        o.write(CODE % (h.hexdigest()[:12], json.dumps(sorted(files))))
    print("Version hors ligne : %s (%d fichiers)" % (h.hexdigest()[:12], len(files)))


if __name__ == "__main__":
    main()
