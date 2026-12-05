"""Build frontend/src/data/cantonMap.json from the swiss-maps TopoJSON.

Source: swiss-maps 4.7.0 (Interactive Things, BSD-3-Clause), geometry from
swisstopo swissBOUNDARIES3D, file 2026/ch-combined.json (WGS84 lon/lat).

Standard library only. Usage (from the repo root):
    npm pack swiss-maps@4.7.0 && tar xzf swiss-maps-4.7.0.tgz
    python3 -I frontend/scripts/build_canton_map.py package/2026/ch-combined.json frontend/src/data/cantonMap.json

Borders are simplified per shared arc, so neighbouring cantons still meet
exactly. Coordinates are projected to a 1000-unit-wide viewBox.
"""
import json
import math
import sys

# BFS canton numbers -> abbreviations.
BFS = ["ZH", "BE", "LU", "UR", "SZ", "OW", "NW", "GL", "ZG", "FR", "SO", "BS", "BL",
       "SH", "AR", "AI", "SG", "GR", "AG", "TG", "TI", "VD", "VS", "NE", "GE", "JU"]
WIDTH = 1000
TOLERANCE = 0.9  # viewBox units
MIN_LAKE_AREA = 40  # square viewBox units; drops the smallest lakes


def decode_arcs(topo):
    sx, sy = topo["transform"]["scale"]
    tx, ty = topo["transform"]["translate"]
    arcs = []
    for arc in topo["arcs"]:
        x = y = 0
        pts = []
        for dx, dy in arc:
            x += dx
            y += dy
            pts.append((x * sx + tx, y * sy + ty))
        arcs.append(pts)
    return arcs


def simplify(points, tol):
    """Douglas-Peucker, keeping both end points."""
    if len(points) < 3:
        return points
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        a, b = stack.pop()
        (ax, ay), (bx, by) = points[a], points[b]
        dx, dy = bx - ax, by - ay
        norm = math.hypot(dx, dy)
        best, idx = 0.0, -1
        for i in range(a + 1, b):
            px, py = points[i]
            d = abs(dy * px - dx * py + bx * ay - by * ax) / norm if norm else math.hypot(px - ax, py - ay)
            if d > best:
                best, idx = d, i
        if best > tol:
            keep[idx] = True
            stack += [(a, idx), (idx, b)]
    return [p for p, k in zip(points, keep) if k]


def flat(nested):
    for x in nested:
        if isinstance(x, list):
            yield from flat(x)
        else:
            yield x


def ring_area(ring):
    return sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(ring, ring[1:] + ring[:1])) / 2


def inside(pt, ring):
    x, y = pt
    hit = False
    for (x0, y0), (x1, y1) in zip(ring, ring[1:] + ring[:1]):
        if (y0 > y) != (y1 > y) and x < (x1 - x0) * (y - y0) / (y1 - y0) + x0:
            hit = not hit
    return hit


def edge_distance(pt, rings):
    x, y = pt
    best = math.inf
    for ring in rings:
        for (x0, y0), (x1, y1) in zip(ring, ring[1:] + ring[:1]):
            dx, dy = x1 - x0, y1 - y0
            t = max(0.0, min(1.0, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy or 1)))
            best = min(best, math.hypot(x - x0 - t * dx, y - y0 - t * dy))
    return best


def label_point(poly):
    """The point inside the polygon (holes excluded) farthest from its edges, on a 2-unit grid."""
    outer, holes = poly[0], poly[1:]
    xs, ys = [p[0] for p in outer], [p[1] for p in outer]
    best, spot = -1.0, (sum(xs) / len(xs), sum(ys) / len(ys))
    step = 2.0
    y = min(ys)
    while y <= max(ys):
        x = min(xs)
        while x <= max(xs):
            if inside((x, y), outer) and not any(inside((x, y), h) for h in holes):
                d = edge_distance((x, y), poly)
                if d > best:
                    best, spot = d, (x, y)
            x += step
        y += step
    return spot


def main(src, dst):
    topo = json.load(open(src, encoding="utf-8"))
    arcs = decode_arcs(topo)

    # Equirectangular, scaled for the latitude of Switzerland.
    lat0 = math.radians(46.8)
    # Bounds of the cantons only: lakes such as the Bodensee reach beyond the border.
    used = {i if i >= 0 else ~i for g in topo["objects"]["cantons"]["geometries"] for i in flat(g["arcs"])}
    xs = [p[0] for i in used for p in arcs[i]]
    ys = [p[1] for i in used for p in arcs[i]]
    min_x, max_x, max_y = min(xs), max(xs), max(ys)
    k = WIDTH / ((max_x - min_x) * math.cos(lat0))

    def project(p):
        return ((p[0] - min_x) * math.cos(lat0) * k, (max_y - p[1]) * k)

    height = (max_y - min(ys)) * k
    projected = [simplify([project(p) for p in arc], TOLERANCE) for arc in arcs]

    def ring(indices):
        pts = []
        for i in indices:
            arc = projected[i] if i >= 0 else projected[~i][::-1]
            pts.extend(arc if not pts else arc[1:])
        return pts

    def polygons(geom):
        if geom["type"] == "Polygon":
            return [[ring(r) for r in geom["arcs"]]]
        if geom["type"] == "MultiPolygon":
            return [[ring(r) for r in poly] for poly in geom["arcs"]]
        return []

    def path(polys, min_area=0.0):
        parts = []
        for poly in polys:
            for r in poly:
                if len(r) < 3 or abs(ring_area(r)) < min_area:
                    continue
                parts.append("M" + "L".join(f"{x:.1f},{y:.1f}" for x, y in r[:-1]) + "Z")
        return "".join(parts)

    cantons = {}
    for g in topo["objects"]["cantons"]["geometries"]:
        code = BFS[int(g["id"]) - 1]
        polys = polygons(g)
        main_poly = max(polys, key=lambda p: abs(ring_area(p[0])))
        lx, ly = label_point(main_poly)
        cantons[code] = {"d": path(polys, 1.0), "label": [round(lx, 1), round(ly, 1)]}

    lakes = "".join(path(polygons(g), MIN_LAKE_AREA) for g in topo["objects"]["lakes"]["geometries"])

    out = {
        "source": "swiss-maps 4.7.0 (2026, swisstopo swissBOUNDARIES3D), simplified by frontend/scripts/build_canton_map.py",
        "viewBox": [0, 0, WIDTH, round(height)],
        "cantons": dict(sorted(cantons.items())),
        "lakes": lakes,
    }
    with open(dst, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
