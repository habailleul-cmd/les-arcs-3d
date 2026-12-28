#!/usr/bin/env python3
"""Met à jour les pistes et remontées de Paradiski (Les Arcs / Peisey-Vallandry / La Plagne).

Source : OpenSkiMap (données OpenStreetMap, licence ODbL).
Aucune dépendance : Python 3.8+ suffit.
  python3 scripts/update_data.py                 télécharge puis reconstruit
  python3 scripts/update_data.py --from DOSSIER  utilise runs.geojson / lifts.geojson déjà téléchargés
"""
import argparse, collections, concurrent.futures as cf, datetime, json, math, os, sys, time, urllib.request, zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "docs", "data")
URL = "https://tiles.openskimap.org/geojson/%s.geojson"
AREAS = {
    "91c44085267ba327e1007afebcef144f436d686d": "Paradiski",
    "dec537b602584db89d89ab114a619f1ae356398e": "Les Arcs",
    "f47f7e05cc676b25b6a00f77f0b86a897f03018c": "La Plagne",
}
AREA_KEYS = [k.encode() for k in AREAS]
LIMIT_LON = 6.75  # le Ponthurin sépare Les Arcs / Peisey (est) de La Plagne (ouest)
DIFF = {"novice": "verte", "easy": "bleue", "intermediate": "rouge", "advanced": "noire",
        "expert": "noire", "extreme": "horspiste", "freeride": "horspiste"}
KX = 111320 * math.cos(math.radians(45.55)); KY = 111132


def lines(src):
    """Itère sur les lignes d'un gros GeoJSON (une entité par ligne) sans tout charger."""
    if os.path.exists(src):
        with open(src, "rb") as f:
            yield from f
        return
    req = urllib.request.Request(src, headers={"Accept-Encoding": "gzip", "User-Agent": "ski3d-local/1.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        dec = zlib.decompressobj(47) if r.headers.get("Content-Encoding") == "gzip" else None
        rest = b""
        while True:
            chunk = r.read(1 << 20)
            if not chunk:
                break
            parts = (rest + (dec.decompress(chunk) if dec else chunk)).split(b"\n")
            rest = parts.pop()
            yield from parts
        yield rest


def load(kind, folder):
    src = os.path.join(folder, kind + ".geojson") if folder else URL % kind
    if folder and not os.path.exists(src):
        raise SystemExit("Fichier introuvable : " + src)
    out = []
    for l in lines(src):
        if any(k in l for k in AREA_KEYS):
            s = l.strip().rstrip(b",")
            try:
                out.append(json.loads(s))
            except ValueError:
                out.append(json.loads(s[:-2]))  # dernière ligne : "...]}"
    print("  %s : %d éléments pour Paradiski" % (kind, len(out)), flush=True)
    return out


def dist(a, b):
    return math.hypot((a[0] - b[0]) * KX, (a[1] - b[1]) * KY)


def length(c):
    return sum(dist(a, b) for a, b in zip(c, c[1:]))


def z(p):
    return p[2] if len(p) > 2 else 0


def densify(c, step=25):
    out = [c[0]]
    for a, b in zip(c, c[1:]):
        n = max(1, math.ceil(dist(a, b) / step))
        for i in range(1, n + 1):
            t = i / n
            out.append(b if i == n else [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, z(a) + (z(b) - z(a)) * t])
    return out


def inside(p, ring):
    r = False
    for a, b in zip(ring, ring[1:]):
        if (a[1] > p[1]) != (b[1] > p[1]) and p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]:
            r = not r
    return r


def sector(c):
    return "arcs" if sum(p[0] for p in c) / len(c) > LIMIT_LON else "plagne"


def outer(g):
    return g["coordinates"][0] if g["type"] == "Polygon" else g["coordinates"]


def longest_path(segs):
    """Longueur du plus long parcours continu d'une piste faite de plusieurs tronçons / variantes."""
    key = lambda p: (round(p[0], 5), round(p[1], 5))
    alt, nxt = {}, collections.defaultdict(list)
    for s in segs:
        s = s if z(s[0]) >= z(s[-1]) else s[::-1]
        for p in s:
            alt.setdefault(key(p), z(p))
        for a, b in zip(s, s[1:]):
            hi, lo = (key(a), key(b)) if (alt[key(a)], key(a)) >= (alt[key(b)], key(b)) else (key(b), key(a))
            nxt[hi].append((lo, dist(a, b)))
    best = {}
    for k in sorted(alt, key=lambda k: (alt[k], k)):
        best[k] = max([d + best.get(n, 0) for n, d in nxt[k] if n != k] or [0])
    return max(max(best.values()), max(length(s) for s in segs))


def build(runs, lifts):
    # ---------- pistes ----------
    items = []
    for f in runs:
        p, g = f["properties"], f["geometry"]
        uses = p["uses"]
        if p["status"] != "operating" or not {"downhill", "connection", "snow_park"} & set(uses) \
                or g["type"] not in ("LineString", "Polygon"):
            continue
        d = DIFF.get(p["difficulty"], "inconnue")
        if "downhill" not in uses:
            d = "liaison" if "connection" in uses else "snowpark"
        items.append({"c": outer(g), "poly": g["type"] == "Polygon", "geom": g, "name": (p["name"] or "").strip() or None,
                      "d": d, "oneway": p.get("oneway") is not False, "groom": p.get("grooming"), "lit": p.get("lit"),
                      "id": p["id"]})
    items.sort(key=lambda i: i["id"])

    # regroupe les tronçons d'une même piste (même nom, même couleur, proches)
    by, parent = collections.defaultdict(list), list(range(len(items)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]; i = parent[i]
        return i
    for i, it in enumerate(items):
        if it["name"]:
            by[(it["name"].lower(), it["d"])].append(i)
    for ids in by.values():
        for a in range(len(ids)):
            for b in range(a):
                A, B = items[ids[a]]["c"], items[ids[b]]["c"]
                if find(ids[a]) != find(ids[b]) and min(dist(p, q) for p in A for q in B) < 200:
                    parent[find(ids[a])] = find(ids[b])
    groups = collections.defaultdict(list)
    for i in range(len(items)):
        groups[find(i)].append(i)
    info, feats = {}, []
    for ids in groups.values():
        its = [items[i] for i in ids]
        # identifiant stable d'une mise à jour à l'autre (pour les favoris)
        gid = "p" + min(i["id"] for i in its)[:10]
        segs = [i["c"] for i in its if not i["poly"]]
        pts = [p for i in its for p in i["c"]]
        zs = [z(p) for p in pts]
        top = max(pts, key=z); low = min(pts, key=z)
        info[gid] = {"id": gid, "kind": "piste", "name": its[0]["name"], "d": its[0]["d"], "sector": sector(pts),
                     "len": round(longest_path(segs)) if segs else round(dist(top, low)), "area": not segs,
                     "drop": round(max(zs) - min(zs)), "zmax": round(max(zs)), "zmin": round(min(zs)),
                     "groom": next((i["groom"] for i in its if i["groom"]), None), "lit": any(i["lit"] for i in its),
                     "top": [round(v, 6) for v in top[:2]], "bottom": [round(v, 6) for v in low[:2]],
                     "bbox": [min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts)]}
        for i in its:
            i["gid"] = gid
            feats.append({"type": "Feature", "properties": {"id": gid, "name": i["name"] or "", "d": i["d"],
                          "sector": info[gid]["sector"], "oneway": i["oneway"]}, "geometry": i["geom"]})

    # ---------- remontées ----------
    lfeats, L = [], []
    SPEED = {"chair_lift": 2.6, "gondola": 5, "cable_car": 8, "funicular": 9}
    for f in sorted(lifts, key=lambda f: f["properties"]["id"]):
        p, g = f["properties"], f["geometry"]
        if p["status"] != "operating" or g["type"] != "LineString":
            continue
        c, t = g["coordinates"], p["liftType"]
        ln = length(c); zs = [z(q) for q in c]
        dur = p.get("duration") or round(ln / SPEED.get(t, 2.2 if t not in ("magic_carpet", "rope_tow") else 0.8))
        both = t in ("cable_car", "funicular") or (t == "gondola" and p.get("oneway") is False)
        gid = "r" + p["id"][:10]
        info[gid] = {"id": gid, "kind": "remontee", "name": p["name"], "type": t, "sector": sector(c), "len": round(ln),
                     "drop": round(max(zs) - min(zs)), "zmax": round(max(zs)), "zmin": round(min(zs)), "dur": round(dur),
                     "durKnown": bool(p.get("duration")), "cap": p.get("capacity"), "both": both,
                     "bottom": [round(v, 6) for v in c[0][:2]], "top": [round(v, 6) for v in c[-1][:2]],
                     "bbox": [min(q[0] for q in c), min(q[1] for q in c), max(q[0] for q in c), max(q[1] for q in c)]}
        L.append({"gid": gid, "c": c, "both": both})
        lfeats.append({"type": "Feature", "properties": {"id": gid, "name": p["name"] or "", "type": t,
                       "minor": t in ("magic_carpet", "rope_tow"), "sector": info[gid]["sector"]}, "geometry": g})

    # ---------- graphe pour les itinéraires ----------
    nodes, index, owner = [], {}, []

    def node(p, o):
        k = (round(p[0], 6), round(p[1], 6))
        if k not in index:
            index[k] = len(nodes); nodes.append([k[0], k[1], round(z(p), 1)]); owner.append(set())
        owner[index[k]].add(o)
        return index[k]
    glines = []
    for n, i in enumerate(items):
        if i["poly"]:
            continue
        ns = [node(p, n) for p in densify(i["c"])]
        glines.append({"g": i["gid"], "n": [a for k, a in enumerate(ns) if not k or a != ns[k - 1]], "both": not i["oneway"]})
    run_nodes = len(nodes)
    glifts = []
    for k, l in enumerate(L):
        o = "L%d" % k
        # nœuds propres à la remontée : on ne descend pas en route
        a = len(nodes); nodes.append([round(l["c"][0][0], 6), round(l["c"][0][1], 6), round(z(l["c"][0]), 1)]); owner.append({o})
        b = len(nodes); nodes.append([round(l["c"][-1][0], 6), round(l["c"][-1][1], 6), round(z(l["c"][-1]), 1)]); owner.append({o})
        glifts.append({"g": l["gid"], "a": a, "b": b, "both": l["both"], "c": [[round(p[0], 6), round(p[1], 6), round(z(p))] for p in l["c"]]})

    cell = 0.002
    grid = collections.defaultdict(list)
    for i, p in enumerate(nodes):
        grid[(int(p[0] / cell), int(p[1] / cell))].append(i)

    def near(p, r):
        cx, cy = int(p[0] / cell), int(p[1] / cell); m = math.ceil(r / 150)
        for x in range(cx - m, cx + m + 1):
            for y in range(cy - m, cy + m + 1):
                for i in grid.get((x, y), ()):
                    d = dist(p, nodes[i])
                    if d <= r:
                        yield d, i
    links = {}

    def link(a, b, d, up=15):
        if a != b and nodes[b][2] - nodes[a][2] <= max(up, 0):
            links[(a, b)] = round(max(d, 1), 1)

    def nearest_by_owner(i, r):
        best = {}
        for d, j in near(nodes[i], r):
            for o in owner[j]:
                if o not in owner[i] and (o not in best or d < best[o][0]):
                    best[o] = (d, j)
        return best
    for ln in glines:
        s, e = ln["n"][0], ln["n"][-1]
        for o, (d, j) in nearest_by_owner(e, 45).items():
            link(e, j, d)
        for o, (d, j) in nearest_by_owner(s, 45).items():
            link(j, s, d)
    for l in glifts:
        ends = [(l["a"], True), (l["b"], False)]
        for e, is_start in ends:
            for o, (d, j) in nearest_by_owner(e, 130).items():
                if is_start or l["both"]:
                    link(j, e, d)
                if not is_start or l["both"]:
                    link(e, j, d)
    # traversée des villages / fronts de neige entre remontées
    ends = [e for l in glifts for e in (l["a"], l["b"])]
    for a in ends:
        for b in ends:
            d = dist(nodes[a], nodes[b])
            if a != b and d < 350 and abs(nodes[a][2] - nodes[b][2]) < 35:
                link(a, b, d, 25)
    # champs de neige (pistes dessinées en surface)
    areas = []

    def crosses(a, b, ring, dense):
        """Vrai si la ligne droite a→b reste dans la surface (marge de 15 m)."""
        n = max(2, math.ceil(dist(a, b) / 20))
        for k in range(1, n):
            p = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]
            if not inside(p, ring) and min(dist(p, q) for q in dense) > 15:
                return False
        return True
    with_line = {i["gid"] for i in items if not i["poly"]}
    for i in items:
        # si la piste a aussi un tracé, c'est lui qu'on suit : pas de raccourci par la surface
        if not i["poly"] or i["gid"] in with_line:
            continue
        ring = i["c"]; bx = [min(p[0] for p in ring) - 4e-4, min(p[1] for p in ring) - 3e-4, max(p[0] for p in ring) + 4e-4, max(p[1] for p in ring) + 3e-4]
        dense = densify(ring, 15); portals = {}
        for k, p in enumerate(nodes):
            if not (bx[0] <= p[0] <= bx[2] and bx[1] <= p[1] <= bx[3]):
                continue
            d = min(dist(p, q) for q in dense)
            if d < (30 if k >= run_nodes else 12) or (k >= run_nodes and inside(p, ring)):
                for o in owner[k]:
                    portals.setdefault(o, []).append(k)
        # pour chaque piste touchant la surface : point le plus haut et le plus bas
        ks = sorted({f(v, key=lambda k: nodes[k][2]) for v in portals.values() for f in (min, max)})
        pairs = [[a, b, round(max(1, dist(nodes[a], nodes[b]) * 1.1), 1)] for a in ks for b in ks
                 if a != b and nodes[a][2] > nodes[b][2] and not (owner[a] & owner[b])
                 and crosses(nodes[a], nodes[b], ring, dense)]
        if pairs:
            areas.append({"g": i["gid"], "e": pairs})
    graph = {"nodes": nodes, "lines": glines, "lifts": glifts, "areas": areas,
             "links": [[a, b, d] for (a, b), d in links.items()]}
    return feats, lfeats, info, graph


def save(name, obj):
    path = os.path.join(DATA, name)
    with open(path + ".tmp", "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(path + ".tmp", path)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--from", dest="src")
    a = ap.parse_args()
    t = time.time()
    print("Téléchargement des pistes et remontées (OpenSkiMap / OpenStreetMap)…", flush=True)
    with cf.ThreadPoolExecutor(2) as ex:
        runs, lifts = ex.map(lambda k: load(k, a.src), ("runs", "lifts"))
    if len(runs) < 500 or len(lifts) < 80:
        sys.exit("Données incomplètes : les fichiers actuels sont conservés. Réessayez plus tard.")
    feats, lfeats, info, graph = build(runs, lifts)
    os.makedirs(DATA, exist_ok=True)
    save("pistes.geojson", {"type": "FeatureCollection", "features": feats})
    save("remontees.geojson", {"type": "FeatureCollection", "features": lfeats})
    save("infos.json", {"date": datetime.date.today().isoformat(), "items": info})
    save("graphe.json", graph)
    import build_sw
    build_sw.main()
    print("Terminé en %d s : %d pistes, %d remontées, %d points de graphe." % (
        time.time() - t, sum(i["kind"] == "piste" for i in info.values()), len(lfeats), len(graph["nodes"])))


if __name__ == "__main__":
    main()
