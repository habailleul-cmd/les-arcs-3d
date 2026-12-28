#!/usr/bin/env python3
"""Met à jour les pistes et remontées de Paradiski (Les Arcs / Peisey-Vallandry / La Plagne).

Source : OpenSkiMap (données OpenStreetMap, licence ODbL).
Aucune dépendance : Python 3.8+ suffit.
  python3 scripts/update_data.py                 télécharge puis reconstruit
  python3 scripts/update_data.py --from DOSSIER  utilise runs.geojson / lifts.geojson déjà téléchargés
"""
import argparse, collections, heapq, concurrent.futures as cf, datetime, json, math, os, sys, time, urllib.request, zlib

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


def main_paths(segs):
    """Tracé principal de chaque partie d'un seul tenant d'une piste : le plus long parcours du haut vers le bas."""
    key = lambda p: (round(p[0], 5), round(p[1], 5))
    pt, nxt, near = {}, collections.defaultdict(list), collections.defaultdict(set)
    for s in segs:
        s = s if z(s[0]) >= z(s[-1]) else s[::-1]
        for p in s:
            pt.setdefault(key(p), p)
        for a, b in zip(s, s[1:]):
            a, b = key(a), key(b)
            near[a].add(b); near[b].add(a)
            hi, lo = (a, b) if (z(pt[a]), a) >= (z(pt[b]), b) else (b, a)
            if hi != lo:
                nxt[hi].append((lo, dist(a, b)))
    best, step = {}, {}
    for k in sorted(pt, key=lambda k: (z(pt[k]), k)):
        best[k], step[k] = max([(d + best[n], n) for n, d in nxt[k]] or [(0, None)], key=lambda x: x[0])
    out, seen = [], set()
    for k in pt:
        if k in seen:
            continue
        part, todo = set(), [k]
        while todo:
            n = todo.pop()
            if n not in part:
                part.add(n); todo += near[n]
        seen |= part
        n, line = max(part, key=lambda q: best[q]), []
        while n:
            line.append(pt[n]); n = step[n]
        if len(line) > 1:
            out.append(line)
    return out


def smooth(c):
    """Tracé adouci pour l'affichage : on retire les zigzags de moins de 5 m, puis on arrondit les angles."""
    def dp(a, b):
        m, k = 0, None
        for i in range(a + 1, b):
            L = dist(c[a], c[b]) or 1e-9
            t = max(0, min(1, (((c[i][0] - c[a][0]) * KX * (c[b][0] - c[a][0]) * KX) + (c[i][1] - c[a][1]) * KY * (c[b][1] - c[a][1]) * KY) / L ** 2))
            d = dist(c[i], [c[a][0] + (c[b][0] - c[a][0]) * t, c[a][1] + (c[b][1] - c[a][1]) * t])
            if d > m:
                m, k = d, i
        return dp(a, k)[:-1] + dp(k, b) if m > 5 else [c[a], c[b]]
    c = dp(0, len(c) - 1)
    for _ in range(2):
        if len(c) < 3:
            break
        o = [c[0]]
        for a, b in zip(c, c[1:]):
            o += [[a[j] * .75 + b[j] * .25 for j in range(3)], [a[j] * .25 + b[j] * .75 for j in range(3)]]
        c = o + [c[-1]]
    return [[round(p[0], 6), round(p[1], 6), round(z(p), 1)] for p in c]


def connect(big, nodes, glines, glifts, links, near, info):
    """Vue de loin : ajoute les raccords sans lesquels une grande piste s'arrêterait dans le vide."""
    down, up = collections.defaultdict(list), collections.defaultdict(list)
    for l in glines:
        if info[l["g"]]["d"] in ("horspiste", "snowpark"):
            continue
        for a, b in zip(l["n"], l["n"][1:]):
            d = dist(nodes[a], nodes[b])
            for x, y in ((a, b), (b, a)) if l["both"] else ((a, b),):
                down[x].append((y, d, l["g"])); up[y].append((x, d, l["g"]))
    for (a, b), d in links.items():
        if d <= 45:
            down[a].append((b, d, None)); up[b].append((a, d, None))
    on = collections.defaultdict(set)  # nœud -> grandes pistes qui y passent
    for k, m in enumerate(big):
        for p in densify(m, 25):
            for _, i in near(p, 22):
                on[i].add(k)
    base = {i for l in glifts for _, i in near(nodes[l["a"]], 130)}
    summit = {i for l in glifts for _, i in near(nodes[l["b"]], 130)}
    out, done = [], set()
    for k, m in enumerate(big):
        for end, adj, goal in ((m[-1], down, base), (m[0], up, summit)):
            start = [i for _, i in near(end, 30)]
            ok = lambda i: i in goal or on[i] - {k}
            if not start or any(ok(i) for i in start):
                continue
            D, prev, heap, hit = {i: 0 for i in start}, {}, [(0, i) for i in start], None
            while heap:
                c, i = heapq.heappop(heap)
                if c > D[i] or c > 2500:
                    continue
                if ok(i):
                    hit = i; break
                for j, d, g in adj[i]:
                    n = c + d * (1 if g else 2)
                    if n < D.get(j, 1e9):
                        D[j] = n; prev[j] = (i, g); heapq.heappush(heap, (n, j))
            seg = []
            while hit in prev:
                i, g = prev[hit]; seg.append((i, hit, g)); hit = i
            seg.reverse(); run = []
            for i, j, g in seg + [(None, None, None)]:
                if run and g != run[-1][2]:
                    g0 = run[0][2]; key = (g0, run[0][0], run[-1][1])
                    if g0 and key not in done:
                        done.add(key); c = [nodes[x[0]] for x in run] + [nodes[run[-1][1]]]
                        c = c if adj is down else c[::-1]
                        t = info[g0]
                        out.append({"type": "Feature", "properties": {"id": g0, "name": t["name"] or "", "d": t["d"], "sector": t["sector"], "r": 1, "m": 2},
                                    "geometry": {"type": "LineString", "coordinates": smooth([[p[0], p[1], p[2]] for p in c])}})
                    run = []
                if g or (i is not None and not run):
                    run.append((i, j, g))
    return out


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
    info, feats, big = {}, [], []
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
        # affichage : r = 1 visible de loin, 2 en zoomant un peu, 3 de près (raccords, variantes)
        name, d, ln = its[0]["name"], its[0]["d"], info[gid]["len"]
        rank = 3 if d not in ("verte", "bleue", "rouge", "noire") else 1 if ln >= (600 if name else 1000) else 2 if name or ln >= 400 else 3
        props = {"id": gid, "name": name or "", "d": d, "sector": info[gid]["sector"]}
        mains = main_paths(segs) if segs else []
        shown = {(round(p[0], 5), round(p[1], 5)) for m in mains for p in m}
        for m in mains:
            r = rank if length(m) >= .25 * ln else max(rank, 2)
            if r == 1:
                big.append(m)
            feats.append({"type": "Feature", "properties": {**props, "r": r, "m": 1}, "geometry": {"type": "LineString", "coordinates": smooth(m)}})
        for i in its:
            i["gid"] = gid
            if not i["poly"]:
                out = sum((round(p[0], 5), round(p[1], 5)) not in shown for p in i["c"])
                if out > 0:  # variante : tronçon qui n'est pas dans le tracé principal
                    feats.append({"type": "Feature", "properties": {**props, "r": min(3, rank + 1), "m": 0}, "geometry": {"type": "LineString", "coordinates": smooth(i["c"])}})
            elif not segs:  # zone sans tracé ; les autres doublonnent leur piste
                feats.append({"type": "Feature", "properties": {**props, "r": max(2, rank), "m": 0}, "geometry": i["geom"]})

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
                       "minor": t in ("magic_carpet", "rope_tow"), "r": 3 if t in ("magic_carpet", "rope_tow") else 2 if t in ("platter", "drag_lift", "t-bar") else 1, "sector": info[gid]["sector"]}, "geometry": g})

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
    feats += connect(big, nodes, glines, glifts, links, near, info)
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
