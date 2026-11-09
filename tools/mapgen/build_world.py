"""Build the campus world pack: a 0.5 m ground-surface grid + vector extras (buildings, road markings, courts).

Inputs
  data/sources/osm_area_*.json      OSM (latest file wins)
  data/build/cad_segs_all.json      from `npm run mapgen:dwg` (all paving + building layers)
  data/sources/amap_sat_z18.jpg     reference imagery → plazas / missing water (never shipped)
  data/sources/amap_roads_z18.png   Amap road overlay → lanes missing from CAD/OSM (never shipped)
  data/buildings.yaml, data/manual.yaml, data/architecture.yaml, packages/shared/classes.json
Outputs
  apps/client/public/campus/campus.bin   zlib-compressed uint8 surface grid, row-major, north-up
  apps/client/public/campus/campus.json  meta + buildings (polygons, heights, styles), roads, crossings, pitches…
  data/build/preview.png                 coloured preview for eyeballing

Order of work (user, 2026-11-02): roads first from every source, then plazas/courts, greenery last (= grass).
"""
import glob, json, math, os, sys, time, zlib
import cv2
import numpy as np
import yaml
from scipy import ndimage
from shapely.geometry import LineString, Point, Polygon
from skimage.morphology import skeletonize

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
P = lambda *a: os.path.join(ROOT, *a)

# ---- frame: local equirectangular, metres, x east / y south, origin at the NW corner ----
W, S, E, N = 119.9445, 31.6766, 119.9550, 31.6835
RES = 0.5                       # metres per cell
LAT0 = (S + N) / 2
MX = 111412.84 * math.cos(math.radians(LAT0)) - 93.5 * math.cos(math.radians(3 * LAT0))   # m per degree lon
MY = 111132.92 - 559.82 * math.cos(math.radians(2 * LAT0)) + 1.175 * math.cos(math.radians(4 * LAT0))
GW, GH = round((E - W) * MX / RES), round((N - S) * MY / RES)

# CAD copy A (mm) → WGS84: pure translation anchored on the running-track centre (verified against OSM + imagery)
CAD_ANCHOR = (153508.0, 188391.0, 119.9467165, 31.678562)
CAMPUS_WAY = 570111937

ROAD_WIDTH = {'primary': 14, 'secondary': 12, 'tertiary': 9, 'busway': 7, 'primary_link': 7, 'secondary_link': 7,
              'tertiary_link': 7, 'residential': 7, 'unclassified': 7, 'service': 7}
FOOT_WIDTH = {'footway': 3, 'path': 3, 'cycleway': 3, 'pedestrian': 5, 'steps': 3}
NAMED_WIDTH = {'信息大道': 12, '创业大道': 10, '文枢路': 8}
BUILDING_CATS = {'admin', 'teach', 'lab', 'library', 'dorm', 'dining', 'sport', 'shop', 'service'}

# gameplay minimums (character is 0.75 m wide; a 2 m path reads as a crack at 16 px/m)
MIN_ROAD_M, MIN_PATH_M = 7.0, 3.0
CAD_ROAD_SPLIT_M = 5.5          # CAD strips at least this wide are carriageways, narrower ones are paths
SIDEWALK_M, CITY_SIDEWALK_M = 2.0, 4.0
# which paving a satellite-visible plaza gets, by the nearest named place
APRON_M = 2.0                   # paved apron round every campus building
FACE_MAX_M2 = 6000              # CAD faces up to this size are paved/lawn by imagery vote; bigger ones are lawns
PLAZA_BY_CAT = {'library': 'plaza', 'gate': 'plaza', 'landscape': 'plaza', 'bridge': 'plaza',
                'admin': 'tile', 'teach': 'plaza', 'lab': 'tile', 'dining': 'tile',     # 实拍 教学楼西侧: granite
                'sport': 'concrete', 'dorm': 'concrete', 'shop': 'concrete', 'service': 'concrete', 'utility': 'concrete'}


def ll2g(lon, lat):
    return (lon - W) * MX / RES, (N - lat) * MY / RES


def g2m(x, y):
    return x * RES, y * RES


def ll2m(lon, lat):
    return (lon - W) * MX, (N - lat) * MY


def adjust_campus_boundary(points, adjustments):
    """Apply explicit user corrections before the area, collision and visible fence are derived."""
    points = list(points)
    for change in adjustments:
        old_x, old_y = change['from']
        tolerance = change.get('tolerance', 0.05)
        matches = [i for i, point in enumerate(points)
                   if math.hypot(ll2m(*point)[0] - old_x, ll2m(*point)[1] - old_y) <= tolerance]
        if len(matches) != 1:
            raise ValueError(f"campus boundary adjustment matched {len(matches)} vertices: {change}")
        new_x, new_y = change['to']
        points[matches[0]] = (W + new_x / MX, N - new_y / MY)
    return points


def cad2ll(x, y):
    cx, cy, lon0, lat0 = CAD_ANCHOR
    return lon0 + (x - cx) / 1000 / MX, lat0 + (y - cy) / 1000 / MY


def pts_px(pts_ll):
    return np.round(np.array([ll2g(*p) for p in pts_ll]) * 16).astype(np.int32)


def fill(mask, pts_ll, val=1):
    cv2.fillPoly(mask, [pts_px(pts_ll)], val, cv2.LINE_8, shift=4)


def stroke(mask, pts_ll, width_m, val=1):
    cv2.polylines(mask, [pts_px(pts_ll)], False, val, max(1, round(width_m / RES)), cv2.LINE_8, shift=4)


def disk(r_cells):
    r = int(math.ceil(r_cells))
    y, x = np.ogrid[-r:r + 1, -r:r + 1]
    return (x * x + y * y <= r_cells * r_cells).astype(np.uint8)


def dil(mask, r_m):
    return cv2.dilate(mask.astype(np.uint8), disk(r_m / RES)) > 0


def circular_footprint(rings, circles, wings=None):
    """Join analytic drums to their wings without retaining an offset traced drum."""
    if not circles or not rings:
        return rings
    from shapely.ops import unary_union
    outlines = wings if wings is not None else [r['pts'] for r in rings if not r['hole']]
    g = unary_union([Polygon(pts).buffer(0) for pts in outlines] +
                    [Point(cx, cy).buffer(radius, quad_segs=24) for cx, cy, radius in circles]).simplify(0.05)
    geoms = list(g.geoms) if g.geom_type == 'MultiPolygon' else [g]
    return [{'hole': False, 'pts': [[round(x, 2), round(y, 2)] for x, y in gg.exterior.coords[:-1]]}
            for gg in geoms] + [r for r in rings if r['hole']]


def stadium_ring(cx, cy, ux, uy, half_l, r, n=48):
    """Closed stadium outline (metres): two straights of length 2·half_l along (ux, uy), semicircles of radius r."""
    nx, ny = -uy, ux
    pts = []
    for end, a0 in ((1, -90.0), (-1, 90.0)):
        ex, ey = cx + ux * half_l * end, cy + uy * half_l * end
        for k in range(n + 1):
            a = math.radians(a0 + 180.0 * k / n)
            dx, dy = ux * math.cos(a) + nx * math.sin(a), uy * math.cos(a) + ny * math.sin(a)
            pts.append((ex + dx * r, ey + dy * r))
    pts.append(pts[0])
    return pts


def fill_m(mask, pts_m, val=1):
    cv2.fillPoly(mask, [np.round(np.array(pts_m) / RES * 16).astype(np.int32)], val, cv2.LINE_8, shift=4)


def stroke_m(mask, pts_m, width_m, val=1):
    cv2.polylines(mask, [np.round(np.array(pts_m) / RES * 16).astype(np.int32)], False, val,
                  max(1, round(width_m / RES)), cv2.LINE_8, shift=4)


def drop_small(mask, min_cells):
    lab, n = ndimage.label(mask)
    if n == 0:
        return mask
    sizes = ndimage.sum(mask, lab, range(1, n + 1))
    keep = np.zeros(n + 1, bool)
    keep[1:] = sizes >= min_cells
    return keep[lab]


def neighbours(skel):
    k = np.ones((3, 3), np.float32); k[1, 1] = 0
    return np.rint(cv2.filter2D(skel.astype(np.float32), -1, k, borderType=cv2.BORDER_CONSTANT)).astype(np.int32)


def prune(skel, n):
    """Remove spurs shorter than n cells (also trims real dead ends by n — fine for widening)."""
    skel = skel.copy()
    for _ in range(n):
        skel &= ~(skel & (neighbours(skel) <= 1))
    return skel


def redraw(mask, lo_m, hi_m, smooth_m=6.0, spur_m=2.0):
    """Re-draw a strip network from its centre line: width = local width clipped to [lo, hi] and smoothed along
    the line, so ragged CAD/OSM unions come out as clean, even strips with round joins."""
    m = cv2.morphologyEx(mask.astype(np.uint8), cv2.MORPH_OPEN, np.ones((2, 2), np.uint8)) > 0
    sk = prune(skeletonize(m), int(spur_m / RES))
    dt = ndimage.distance_transform_edt(m)
    w = np.clip(dt * 2 * RES, lo_m, hi_m) * sk
    k = int(smooth_m / RES) | 1
    num = cv2.blur(w.astype(np.float32), (k, k))
    den = cv2.blur(sk.astype(np.float32), (k, k))
    w = np.where(sk, num / np.maximum(den, 1e-6), 0)
    out = np.zeros_like(mask, dtype=bool)
    for r in np.arange(lo_m / 2, hi_m / 2 + 0.25, 0.5):
        sel = sk & (np.abs(w / 2 - r) <= 0.25)
        if sel.any():
            out |= dil(sel, r)
    return out


def smooth_mask(mask, sigma_m):
    """Round off stair-steps and bumps: Gaussian blur of the mask, threshold at 0.5."""
    k = int(sigma_m / RES * 3) | 1
    return cv2.GaussianBlur(mask.astype(np.float32), (k, k), sigma_m / RES) > 0.5


def absorb_islands(grid, max_m2, keep_ids):
    """Small patches of any class (except keep_ids) take the class of the nearest bigger neighbour."""
    small = np.zeros(grid.shape, bool)
    for c in np.unique(grid):
        if c in keep_ids:
            continue
        lab, n = ndimage.label(grid == c)
        if n == 0:
            continue
        sizes = ndimage.sum(np.ones_like(lab), lab, range(n + 1))
        small |= (sizes[lab] * RES * RES < max_m2) & (lab > 0)
    if small.any():
        _, (iy, ix) = ndimage.distance_transform_edt(small, return_indices=True)
        grid[small] = grid[iy[small], ix[small]]
    return grid


def absorb(grid, sel, keep_ids):
    """Cells in sel take the class of the nearest cell outside sel whose class is not in keep_ids."""
    src = ~sel & ~np.isin(grid, list(keep_ids))
    if sel.any() and src.any():
        _, (iy, ix) = ndimage.distance_transform_edt(~src, return_indices=True)
        grid[sel] = grid[iy[sel], ix[sel]]
    return grid


def widen(mask, min_m):
    """Grow strips narrower than min_m to min_m around their centre line."""
    m = cv2.morphologyEx(mask.astype(np.uint8), cv2.MORPH_OPEN, np.ones((2, 2), np.uint8)) > 0
    sk = prune(skeletonize(m), int(3 / RES))
    dt = ndimage.distance_transform_edt(m)
    return mask | dil(sk & (dt * 2 * RES < min_m), min_m / 2)


def track_fence(ts):
    """田径场围网: a rounded rectangle cut open at the gates → straight runs ({t: fence, x, y, a, d, h})."""
    fz = ts.get('fence')
    if not fz:
        return []
    (x0, y0), (x1, y1) = fz['rect']
    r = fz.get('r', 8)
    ring = []
    for cx, cy, a0 in ((x1 - r, y0 + r, -90), (x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180)):
        for k in range(7):                                   # each corner in six chords
            ang = math.radians(a0 + 15 * k)
            ring.append((cx + r * math.cos(ang), cy + r * math.sin(ang)))
    ring.append(ring[0])
    line = LineString(ring)
    gaps = []
    for gx, gy, gw in fz.get('gates', []):
        t = line.project(Point(gx, gy))
        gaps.append((t - gw / 2, t + gw / 2))
    # arc-length positions of the vertices, then walk the ring and emit every straight piece outside the gaps
    cum = [0.0]
    for p, q in zip(ring, ring[1:]):
        cum.append(cum[-1] + math.dist(p, q))
    out = []
    for i in range(len(ring) - 1):
        spans = [(cum[i], cum[i + 1])]
        for g0, g1 in gaps:
            spans = [piece for a_, b_ in spans for piece in ((a_, min(b_, g0)), (max(a_, g1), b_)) if piece[1] - piece[0] > 0.05]
        for a_, b_ in spans:
            p, q = line.interpolate(a_), line.interpolate(b_)
            out.append({'t': 'fence', 'x': round((p.x + q.x) / 2, 2), 'y': round((p.y + q.y) / 2, 2),
                        'a': round(math.atan2(q.y - p.y, q.x - p.x), 4), 'd': round(b_ - a_, 2), 'h': fz.get('h', 3)})
    return out


def chaikin(P, n=2):
    """Corner-cutting smoothing that keeps both end points."""
    P = np.asarray(P, float)
    for _ in range(n):
        if len(P) < 3:
            break
        q = 0.75 * P[:-1] + 0.25 * P[1:]
        r = 0.25 * P[:-1] + 0.75 * P[1:]
        P = np.vstack([P[:1], np.column_stack([q, r]).reshape(-1, 2)[1:-1], P[-1:]])
    return P


def link_dead_ends(grid, C, width_m=3.0, rounds=4):
    """条条大路通罗马 (用户 11-03 第六批): every garden-path end must reach something. Each dead end is carried on
    straight ahead to the next paving / road / building within 30 m; failing that it is joined to the nearest one
    within 20 m in a straight line over lawn; failing that the spur (≤ 40 m) is taken out. → (grid, report)"""
    from scipy import ndimage as ndi
    dest_ids = [C[k] for k in ('asphalt', 'sidewalk', 'plaza', 'tile', 'concrete', 'parking', 'bridge', 'court', 'court_green')]
    report = {'ahead': 0, 'nearest': 0, 'cut': 0, 'left': 0}
    wpx = max(1, round(width_m / RES))
    for _ in range(rounds):
        path = grid == C['path']
        sk = skeletonize(path)
        nb = ndi.convolve(sk.astype(np.uint8), np.ones((3, 3), np.uint8), mode='constant') - sk
        dest = np.isin(grid, dest_ids)
        near_dest = ndi.binary_dilation(dest, iterations=int(2 / RES)) | ndi.binary_dilation(grid == C['building'], iterations=int(2 / RES))
        ends = [tuple(e) for e in np.argwhere(sk & (nb == 1) & ~near_dest)]
        if not ends:
            break
        lawn = grid == C['grass']
        comp, _n = ndi.label(path, structure=np.ones((3, 3)))
        paint = np.zeros(grid.shape, np.uint8)
        erase = np.zeros(grid.shape, np.uint8)
        H, W = grid.shape

        def clear(y0, x0, y1, x1):
            n = int(max(abs(y1 - y0), abs(x1 - x0)))
            for k in range(1, n):
                yy, xx = int(round(y0 + (y1 - y0) * k / n)), int(round(x0 + (x1 - x0) * k / n))
                if not (lawn[yy, xx] or path[yy, xx] or dest[yy, xx]):
                    return False
            return True
        for ey, ex in ends:
            # walk back along the skeleton for the direction (and to know the spur)
            seen, cur, spur = {(ey, ex)}, (ey, ex), [(ey, ex)]
            for _k in range(80):
                nxt = [(cur[0] + dy, cur[1] + dx) for dy in (-1, 0, 1) for dx in (-1, 0, 1) if (dy or dx)
                       and 0 <= cur[0] + dy < H and 0 <= cur[1] + dx < W and sk[cur[0] + dy, cur[1] + dx] and (cur[0] + dy, cur[1] + dx) not in seen]
                if len(nxt) != 1:
                    break
                cur = nxt[0]; seen.add(cur); spur.append(cur)
            back = spur[min(len(spur) - 1, 12)]
            dy, dx = ey - back[0], ex - back[1]
            L = math.hypot(dy, dx)
            done = False
            own = comp[ey, ex]
            if L > 2:
                dy, dx = dy / L, dx / L
                for t in range(1, int(30 / RES)):
                    yy, xx = int(round(ey + dy * t)), int(round(ex + dx * t))
                    if not (0 <= yy < H and 0 <= xx < W):
                        break
                    if dest[yy, xx] or grid[yy, xx] == C['building'] or (path[yy, xx] and comp[yy, xx] != own):
                        cv2.line(paint, (ex, ey), (xx, yy), 1, wpx); report['ahead'] += 1; done = True
                        break
                    if not (lawn[yy, xx] or path[yy, xx]):
                        break
            if not done:
                # nearest paving / road / other garden path within 20 m, joined straight over the lawn
                r = int(20 / RES)
                y0, y1, x0, x1 = max(0, ey - r), min(H, ey + r + 1), max(0, ex - r), min(W, ex + r + 1)
                win = dest[y0:y1, x0:x1] | (path[y0:y1, x0:x1] & (comp[y0:y1, x0:x1] != own))
                cand = np.argwhere(win)
                if len(cand):
                    d2 = (cand[:, 0] + y0 - ey) ** 2 + (cand[:, 1] + x0 - ex) ** 2
                    for k in np.argsort(d2)[:40]:
                        if d2[k] > r * r:
                            break
                        qy, qx = int(cand[k, 0] + y0), int(cand[k, 1] + x0)
                        if clear(ey, ex, qy, qx):
                            cv2.line(paint, (ex, ey), (qx, qy), 1, wpx); report['nearest'] += 1; done = True
                            break
            if not done:
                if len(spur) * RES <= 40:
                    for yy, xx in spur[:-3]:
                        cv2.circle(erase, (xx, yy), wpx // 2 + 2, 1, -1)
                    report['cut'] += 1
                else:
                    report['left'] += 1
        grid[(paint > 0) & (grid == C['grass'])] = C['path']
        grid[(erase > 0) & (grid == C['path']) & ~(paint > 0)] = C['grass']
    return grid, report


def paving_bands(grid, C, cfg):
    """Regular paving (用户 11-03: 学 jlu 的规整): granite plazas get a brick band along their outline and, where
    they are wide enough, a brick grid on fixed lines (symmetric about the campus axis), so a square reads as
    designed panels instead of one endless sheet. Returned as vectors for the ground painter, which clips them to
    the granite pixels: frames = closed outlines (m), lines = [x0, y0, x1, y1] grid runs (m)."""
    period = float(cfg.get('period', 6))
    ox, oy = cfg.get('origin', [557, 236])
    plaza = (grid == C['plaza'])
    frames, lines = [], []
    # the outline against lawn / paths / roads only: plaza edges against a building stay plain
    solid = plaza | (grid == C['building'])
    lab, n = ndimage.label(plaza, structure=np.ones((3, 3)))
    sizes = ndimage.sum(plaza, lab, range(1, n + 1)) * RES * RES
    big = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s >= cfg.get('min_area_m2', 120)])
    blab, _ = ndimage.label(solid & ~plaza)
    touch = np.unique(blab[cv2.dilate(big.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0])
    outline = big | np.isin(blab, touch[touch > 0])
    cnts, _ = cv2.findContours(outline.astype(np.uint8), cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    for c in cnts:
        if cv2.contourArea(c) * RES * RES < cfg.get('min_area_m2', 120):
            continue
        ap = cv2.approxPolyDP(c, 0.5 / RES, True).reshape(-1, 2)
        if len(ap) >= 3:
            frames.append([[round((x + 0.5) * RES, 2), round((y + 0.5) * RES, 2)] for x, y in ap])
    # grid runs only inside the parts at least 2·open_m across
    r = int(cfg.get('open_m', 4) / RES)
    wide = cv2.morphologyEx(plaza.astype(np.uint8), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))) > 0
    wide &= big
    min_run = cfg.get('min_run_m', 5) / RES

    def runs(v):
        d = np.diff(np.concatenate([[0], v.astype(np.int8), [0]]))
        return zip(np.flatnonzero(d == 1), np.flatnonzero(d == -1))
    gh, gw = grid.shape
    x = ox - period * math.floor(ox / period)
    while x < gw * RES:
        col = int(x / RES)
        if 0 <= col < gw:
            for a, b in runs(wide[:, col]):
                if b - a >= min_run:
                    lines.append([round(x, 2), round(a * RES, 2), round(x, 2), round(b * RES, 2)])
        x += period
    y = oy - period * math.floor(oy / period)
    while y < gh * RES:
        row = int(y / RES)
        if 0 <= row < gh:
            for a, b in runs(wide[row, :]):
                if b - a >= min_run:
                    lines.append([round(a * RES, 2), round(y, 2), round(b * RES, 2), round(y, 2)])
        y += period
    return {'frames': frames, 'lines': lines}


def tidy_paths(path, near_road, width_m=3.0):
    """Garden paths re-stroked from their centre lines at one width (用户 11-03: 路乱): crumbs and spurs are
    dropped, and so are lanes that mostly run alongside a road (the sidewalk already does that job)."""
    m = cv2.morphologyEx(path.astype(np.uint8), cv2.MORPH_OPEN, np.ones((2, 2), np.uint8)) > 0
    lines, nb = trace(skeletonize(m))
    out = np.zeros(path.shape, np.uint8)
    for l in lines:
        P = np.array(l, float)
        L = float(np.hypot(*np.diff(P, axis=0).T).sum()) * RES if len(P) > 1 else 0
        free0, free1 = nb[l[0][1], l[0][0]] <= 1, nb[l[-1][1], l[-1][0]] <= 1
        if (free0 and free1 and L < 14) or ((free0 or free1) and L < 6):
            continue
        if np.mean([near_road[y, x] for x, y in l]) > 0.5:
            continue
        ap = cv2.approxPolyDP(P.astype(np.int32).reshape(-1, 1, 2), 0.6 / RES, False).reshape(-1, 2)
        Q = chaikin((ap + 0.5) * RES, 2)
        cv2.polylines(out, [np.round(Q / RES * 16).astype(np.int32)], False, 1, max(1, round(width_m / RES)),
                      cv2.LINE_8, shift=4)
    return out > 0


OFFS = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]


def trace(skel):
    """Skeleton → polylines (lists of (x, y) cells) split at junctions/ends; pure loops come out closed."""
    nb = neighbours(skel)
    ys, xs = np.nonzero(skel)
    on = set(zip(ys.tolist(), xs.tolist()))
    node = {p for p in on if nb[p] != 2}
    used, lines = set(), []

    def walk(a, b):
        path, prev, cur = [a, b], a, b
        while cur not in node and len(path) < 50000:
            nxt = [(cur[0] + dy, cur[1] + dx) for dy, dx in OFFS]
            nxt = [q for q in nxt if q in on and q != prev and q not in path[-3:]]
            if not nxt:
                break
            prev, cur = cur, nxt[0]
            path.append(cur)
        return path
    for a in node:
        for dy, dx in OFFS:
            b = (a[0] + dy, a[1] + dx)
            if b in on and (a, b) not in used:
                path = walk(a, b)
                used.add((a, b)); used.add((path[-1], path[-2]))
                lines.append(path)
    covered = {p for l in lines for p in l}
    for p in sorted(on - covered):                           # loops with no junction or end
        if p in covered:
            continue
        nxt = [(p[0] + dy, p[1] + dx) for dy, dx in OFFS if (p[0] + dy, p[1] + dx) in on]
        if nxt:
            node.add(p)
            path = walk(p, nxt[0])
            node.discard(p)
            covered.update(path)
            lines.append(path)
    return [[(x, y) for (y, x) in l] for l in lines], nb


def poly_m(cnt):
    return [[round((float(x) + 0.5) * RES, 2), round((float(y) + 0.5) * RES, 2)] for x, y in cnt.reshape(-1, 2)]


# ---------------------------------------------------------------- OSM
class OSM:
    def __init__(self, path):
        d = json.load(open(path, encoding='utf-8'))
        self.nodes = {e['id']: (e['lon'], e['lat']) for e in d['elements'] if e['type'] == 'node'}
        self.ways = {e['id']: e for e in d['elements'] if e['type'] == 'way'}
        self.rels = [e for e in d['elements'] if e['type'] == 'relation']

    def coords(self, way):
        return [self.nodes[n] for n in way['nodes'] if n in self.nodes]

    def rings(self, rel, role):
        """Assemble closed rings from a multipolygon relation's member ways."""
        parts = [self.coords(self.ways[m['ref']]) for m in rel['members']
                 if m['type'] == 'way' and m.get('role') == role and m['ref'] in self.ways]
        rings = []
        while parts:
            ring = parts.pop()
            changed = True
            while ring[0] != ring[-1] and changed:
                changed = False
                for i, p in enumerate(parts):
                    if p[0] == ring[-1]:
                        ring += p[1:]
                    elif p[-1] == ring[-1]:
                        ring += p[::-1][1:]
                    elif p[-1] == ring[0]:
                        ring = p + ring[1:]
                    elif p[0] == ring[0]:
                        ring = p[::-1] + ring[1:]
                    else:
                        continue
                    parts.pop(i)
                    changed = True
                    break
            if len(ring) > 3:
                rings.append(ring)
        return rings


def main():
    t0 = time.time()
    sys.path.insert(0, os.path.dirname(__file__))
    import roads as R
    cls_json = json.load(open(P('packages', 'shared', 'classes.json'), encoding='utf-8'))['classes']
    C = {c['key']: c['id'] for c in cls_json}
    blocked_ids = {c['id'] for c in cls_json if c['blocked']}
    osm_path = sorted(glob.glob(P('data', 'sources', 'osm_area_*.json')))[-1]
    osm = OSM(osm_path)
    cad = json.load(open(P('data', 'build', 'cad_segs_all.json'), encoding='utf-8'))
    manual = yaml.safe_load(open(P('data', 'manual.yaml'), encoding='utf-8'))
    places = yaml.safe_load(open(P('data', 'buildings.yaml'), encoding='utf-8'))
    arch = yaml.safe_load(open(P('data', 'architecture.yaml'), encoding='utf-8'))
    z = lambda: np.zeros((GH, GW), np.uint8)
    rect_ll = lambda r: [(r[0][0], r[0][1]), (r[1][0], r[0][1]), (r[1][0], r[1][1]), (r[0][0], r[1][1])]

    campus_ll = adjust_campus_boundary(osm.coords(osm.ways[CAMPUS_WAY]), manual.get('campus_boundary_adjustments_m', []))
    campus = z(); fill(campus, campus_ll); campus = campus > 0
    campus_buf = dil(campus, 3)

    # ---- imagery ------------------------------------------------------------------------------------------
    sat = cv2.imread(P('data', 'sources', 'amap_sat_z18.jpg'))
    sat = cv2.resize(sat, (GW, GH), interpolation=cv2.INTER_AREA).astype(np.float32)
    b, g, r = sat[..., 0], sat[..., 1], sat[..., 2]
    v = sat.max(axis=2)
    nexg = (2 * g - r - b) / (r + g + b + 1e-3)          # paved < 0.06, lawns/canopy > 0.2 (sampled 2026-11-02)
    sat_paved = cv2.medianBlur(((nexg < 0.06) & (v > 70)).astype(np.uint8), 5) > 0
    dark = cv2.medianBlur((v < manual['water_from_sat']['sat_dark_v']).astype(np.uint8), 5) > 0

    # ---- CAD: building footprints (copy A, filled), water corridor ---------------------------------------
    cad_bl = z()
    for s in cad.get('新建筑', []):
        if all(p[0] < 950000 for p in s):
            cv2.polylines(cad_bl, [pts_px([cad2ll(*p) for p in s])], False, 1, 1, cv2.LINE_8, shift=4)
    closed = cv2.morphologyEx(cad_bl, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    cad_bld = cv2.morphologyEx(ndimage.binary_fill_holes(closed).astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    cad_bld = drop_small((cad_bld > 0) & campus_buf, 40 / RES ** 2)
    corridor = z()
    for s in cad.get('水', []):
        if all(p[0] < 950000 for p in s):
            stroke(corridor, [cad2ll(*p) for p in s], 2 * manual['water_from_sat']['half_width_m'])

    # ---- OSM areas ---------------------------------------------------------------------------------------
    water, track, pitch, court, court_g, parking, osm_bld_mask = z(), z(), z(), z(), z(), z(), z()
    osm_bld_ids = {o['way'] for o in manual.get('osm_buildings', [])}
    outer_buildings, pitches, tracks, parkings = [], [], [], []
    mpoly = lambda pts: [[round(c, 2) for c in ll2m(*p)] for p in pts]
    for wid, w in osm.ways.items():
        t = w.get('tags', {})
        pts = osm.coords(w)
        if len(pts) < 4 or w['nodes'][0] != w['nodes'][-1]:
            continue
        if t.get('natural') == 'water':
            fill(water, pts)
        elif t.get('leisure') == 'track':
            fill(track, pts); tracks.append(mpoly(pts))
        elif t.get('leisure') == 'pitch':
            area = abs(sum(a[0] * b_[1] - b_[0] * a[1] for a, b_ in zip(mpoly(pts), mpoly(pts)[1:]))) / 2
            sport = t.get('sport', '') or ('soccer' if area > 2000 else 'basketball')
            sport = 'soccer' if sport == 'athletics' and area > 2000 else sport
            target = court if sport in ('basketball', 'futsal') else court_g if sport in ('tennis', 'volleyball', 'badminton') else pitch
            fill(target, pts)
            pitches.append({'sport': sport, 'poly': mpoly(pts)})
        elif t.get('amenity') == 'parking':
            fill(parking, pts); parkings.append(mpoly(pts))
        elif 'building' in t:
            tmp = z(); fill(tmp, pts)
            if wid in osm_bld_ids or (tmp & campus).sum() >= 0.5 * max(1, tmp.sum()):
                osm_bld_mask |= tmp
            else:
                lv = t.get('building:levels', '')
                floors = int(float(lv)) if lv.replace('.', '', 1).isdigit() else None
                outer_buildings.append({'id': f'osm{wid}', 'pts': pts, 'floors': floors})
    for rel in osm.rels:
        t = rel.get('tags', {})
        if t.get('type') == 'multipolygon' and t.get('natural') == 'water':
            for rr in osm.rings(rel, 'outer'):
                fill(water, rr)
            for rr in osm.rings(rel, 'inner'):
                fill(water, rr, 0)
    # ---- 田径场: replace the traced campus track with an exact standard track -------------------------------
    std_track = None
    ts = manual.get('track_std')
    st_ll = next((e['pos'] for e in places.get('buildings', []) or [] if e['id'] == 'stadium' and 'pos' in e), None)
    if ts and tracks and st_ll:
        sx, sy = ll2m(*st_ll)
        best = min(range(len(tracks)), key=lambda i: math.dist(np.mean(tracks[i], axis=0), (sx, sy)))
        poly = np.array(tracks[best], float)
        c0 = poly.mean(0)
        evals, evecs = np.linalg.eigh(np.cov((poly - c0).T))
        ux, uy = evecs[:, 1]
        if uy < 0:
            ux, uy = -ux, -uy
        du, dn = (poly - c0) @ np.array([ux, uy]), (poly - c0) @ np.array([-uy, ux])
        cx = c0[0] + ux * (du.min() + du.max()) / 2 - uy * (dn.min() + dn.max()) / 2
        cy = c0[1] + uy * (du.min() + du.max()) / 2 + ux * (dn.min() + dn.max()) / 2
        if ts.get('centre_m'):                               # hand-tuned to fit the road around it (11-03)
            cx, cy = ts['centre_m']
        if 'axis_deg' in ts:
            ux, uy = math.cos(math.radians(ts['axis_deg'])), math.sin(math.radians(ts['axis_deg']))
        hl, r_in = ts['straight_m'] / 2, ts['r_inner_m']
        r_lanes = r_in + ts['lanes'] * ts['lane_m']
        r_out = r_lanes + ts['apron_m']
        old = z(); fill_m(old, tracks[best]); old = dil(old > 0, 3)
        track[old] = 0; pitch[old] = 0
        fill_m(track, stadium_ring(cx, cy, ux, uy, hl, r_out))
        std_mask = z(); fill_m(std_mask, stadium_ring(cx, cy, ux, uy, hl, r_out))
        infield = z(); fill_m(infield, stadium_ring(cx, cy, ux, uy, hl, r_in))
        track[infield > 0] = 0; pitch[infield > 0] = 1
        tracks[best] = [[round(x, 2), round(y, 2)] for x, y in stadium_ring(cx, cy, ux, uy, hl, r_out)]
        # the football pitch: an exact rectangle on the axis, replacing the traced one
        pl, pw = ts['pitch_m'][0] / 2, ts['pitch_m'][1] / 2
        rect = [(cx + ux * a - uy * b, cy + uy * a + ux * b) for a, b in ((-pl, -pw), (pl, -pw), (pl, pw), (-pl, pw), (-pl, -pw))]
        pitches[:] = [pc for pc in pitches if not (pc['sport'] == 'soccer' and math.dist(np.mean(pc['poly'], axis=0), (cx, cy)) < 40)]
        pitches.append({'sport': 'soccer', 'poly': [[round(x, 2), round(y, 2)] for x, y in rect]})
        std_track = (cx, cy, ux, uy, hl, r_in, ts['lanes'], ts['lane_m'])
        print(f'track: centre ({cx:.1f}, {cy:.1f}) axis {math.degrees(math.atan2(uy, ux)):.1f}°, lanes to R {r_lanes:.2f} m')
    sports = (track | pitch | court | court_g) > 0
    # streams OSM lacks: the channel between the CAD 水 bank lines, wet where the imagery is dark along the
    # centre line (voted over 8 m stretches) → banks are the drawn ones, ends are clean cuts across the channel
    wl = R.cad_lines(['水'], path=P('data', 'build', 'cad_segs_all.json'))['水']
    chan = R.cad_thin(wl, max_width_m=2 * manual['water_from_sat']['half_width_m']) & campus_buf & (corridor > 0)
    csk = skeletonize(chan)
    k = int(8 / RES) | 1
    num = cv2.blur((dark & chan).astype(np.float32), (k, k))
    den = cv2.blur(chan.astype(np.float32), (k, k))
    wet = csk & (num / np.maximum(den, 1e-6) > 0.45)
    _, (iy, ix) = ndimage.distance_transform_edt(~csk, return_indices=True)
    extra_water = smooth_mask(chan & wet[iy, ix], 1.0) & chan
    extra_water = drop_small(extra_water & ~(water > 0), manual['water_from_sat']['min_area_m2'] / RES ** 2)
    water = (water > 0) | extra_water
    # river reaches the sources miss: the channel runs on under every bridge (用户 11-03: 河道被截断了，肯定是桥)
    river_fill = z()
    for rv in manual.get('river', []) or []:
        fill_m(river_fill, rv['poly_m'])
    river_fill = river_fill > 0
    water |= river_fill

    # ---- buildings ----------------------------------------------------------------------------------------
    # OSM campus footprints are traced from current imagery and win over the old CAD wherever they overlap;
    # the 工业互联网 site (vehicle zone) was empty land in the CAD, so only the hand-traced rects count there.
    vz = z()
    for zone in manual.get('vehicle_zones', []):
        fill(vz, rect_ll(zone['rect']))
    man_bld = z()
    replaced = z()
    cut = z()                                               # manual `cut: true` shapes: courtyards, gaps
    for m in manual.get('buildings', []):
        if m.get('cut'):
            if 'circle_m' in m:
                cx, cy, rad = m['circle_m']
                cv2.circle(cut, (round(cx / RES * 16), round(cy / RES * 16)), round(rad / RES * 16), 1, -1, cv2.LINE_8, shift=4)
            elif 'poly_m' in m:
                fill_m(cut, m['poly_m'])
            elif 'rect_m' in m:
                (x0, y0), (x1, y1) = m['rect_m']
                cut[int(y0 / RES):int(y1 / RES), int(x0 / RES):int(x1 / RES)] = 1
            continue
        if 'replace_m' in m:                                # this footprint replaces whatever OSM/CAD had here
            (x0, y0), (x1, y1) = m['replace_m']
            replaced[int(y0 / RES):int(y1 / RES), int(x0 / RES):int(x1 / RES)] = 1
        if 'rect_m' in m:                                   # world metres (traced on the satellite grid)
            (x0, y0), (x1, y1) = m['rect_m']
            man_bld[int(y0 / RES):int(y1 / RES), int(x0 / RES):int(x1 / RES)] = 1
        elif 'circle_m' in m:
            cx, cy, rad = m['circle_m']
            cv2.circle(man_bld, (round(cx / RES * 16), round(cy / RES * 16)), round(rad / RES * 16), 1, -1, cv2.LINE_8, shift=4)
        elif 'poly_m' in m:
            fill_m(man_bld, m['poly_m'])
        elif 'rect' in m:
            fill(man_bld, rect_ll(m['rect']))
    cad_bld &= ~(replaced > 0)
    osm_bld_mask[replaced > 0] = 0
    cad_bld &= ~(cut > 0)
    osm_bld_mask[cut > 0] = 0
    man_bld[cut > 0] = 0
    cad_bld &= ~(vz > 0)
    lab, n = ndimage.label(cad_bld)
    if n:
        cov = ndimage.sum(dil(osm_bld_mask > 0, 4), lab, range(1, n + 1)) / ndimage.sum(cad_bld, lab, range(1, n + 1))
        cad_bld &= ~np.r_[False, cov >= 0.5][lab]
    bld = cad_bld | (osm_bld_mask > 0) | (man_bld > 0)
    outer_mask = z()
    for ob in outer_buildings:
        fill(outer_mask, ob['pts'])
    outer_mask = (outer_mask > 0) & ~bld

    # ---- ROADS (all sources) ------------------------------------------------------------------------------
    # 1. CAD paving linework → strips between lines, with their real widths
    lines = R.cad_lines(path=P('data', 'build', 'cad_segs_all.json'))
    all_lines = z()
    for m in lines.values():
        all_lines |= m
    thin = R.cad_thin(all_lines) & campus_buf & ~dil(sports, 1.5) & ~bld
    sk = skeletonize(thin)
    dt = ndimage.distance_transform_edt(thin)
    wsk = np.where(sk, dt * 2 * RES, 0)
    _, (iy, ix) = ndimage.distance_transform_edt(~sk, return_indices=True)
    wmap = wsk[iy, ix]
    # strips whose nearest kerb is a landscape-design line (amphitheatre tiers, plaza rings) are paving, not roads
    d_des = ndimage.distance_transform_edt(lines['设计'] == 0)
    d_oth = ndimage.distance_transform_edt((all_lines & (lines['设计'] == 0)) == 0)
    des_strip = thin & (d_des < d_oth)
    cad_road = drop_small(thin & (wmap >= CAD_ROAD_SPLIT_M) & ~des_strip, 40 / RES ** 2)
    des_plaza = thin & (wmap >= CAD_ROAD_SPLIT_M) & des_strip
    cad_path = drop_small(thin & ~cad_road & ~des_plaza, 10 / RES ** 2)

    # 2. OSM highways: a way already drawn by CAD is skipped as a whole (no double edges)
    osm_road, osm_foot, bridge_mask, osm_centre, osm_vcentre = z(), z(), z(), z(), z()
    crossings, bridge_mids = [], []
    ring = LineString(campus_ll)
    cad_known = dil(thin, 4)
    for wid, w in osm.ways.items():
        t = w.get('tags', {})
        hw = t.get('highway')
        if not hw:
            continue
        pts = osm.coords(w)
        if len(pts) < 2 or t.get('tunnel') in ('yes', 'culvert') or t.get('layer', '0').startswith('-'):
            continue
        if hw in FOOT_WIDTH:
            width, target = FOOT_WIDTH[hw], osm_foot
        elif hw in ROAD_WIDTH:
            width, target = NAMED_WIDTH.get(t.get('name'), ROAD_WIDTH[hw]), osm_road
        else:
            continue
        cl = z(); stroke(cl, pts, RES); cl = cl > 0
        n_in = int((cl & campus_buf).sum())
        osm_centre |= cl
        if target is osm_road:
            osm_vcentre |= cl
        if t.get('bridge') == 'yes':
            stroke(bridge_mask, pts, width)
            mid = LineString(pts).interpolate(0.5, normalized=True)
            bridge_mids.append((mid.x, mid.y))
        line = LineString(pts)
        if line.crosses(ring):
            inter = line.intersection(ring)
            for p in getattr(inter, 'geoms', [inter]):
                if p.geom_type == 'Point':
                    crossings.append(((p.x, p.y), width / 2 + 1.5))
        if target is osm_foot and n_in and (cl & cad_known).sum() > 0.7 * n_in and cl.sum() - n_in < 10:
            continue                                          # CAD already has this path with its real width
        stroke(target, pts, width)

    # 3. Amap lanes nobody else has (canopy-hidden garden paths, the new 工业互联网 site roads)
    known = thin | osm_centre.astype(bool) | (osm_road > 0) | (osm_foot > 0)
    am = R.amap_centre()['white'] & campus_buf & ~dil(known, 4) & ~bld
    am = am & drop_small(dil(am, 0.5), 30)
    am_road = dil(am & (vz > 0), MIN_ROAD_M / 2)
    am_path = dil(am & ~(vz > 0), 1.75)

    # 4. merge + gameplay widths
    road = cad_road | (osm_road > 0) | am_road
    # carriageways: spurs under 7 m (CAD lay-bys, kerb notches) are dropped so roads run as clean strips
    road = ((smooth_mask(redraw(road, MIN_ROAD_M, 14, spur_m=7.0), 1.2) & campus_buf) | (road & ~campus_buf)) & ~bld
    # carriageway pieces that don't join the street network are CAD planting-bed strips / amphitheatre tiers:
    # keep them paved, but as plaza paving
    lab, n = ndimage.label(road)
    net = np.unique(lab[dil(osm_vcentre > 0, 3) | am_road | ~campus_buf])
    sizes = ndimage.sum(road, lab, range(n + 1))
    keep = np.isin(lab, net[net > 0]) | (sizes[lab] * RES * RES >= 2500)
    road_frag = road & ~keep
    road &= keep
    # 5. the curated network (data/roadnet.yaml) replaces the derived carriageways: one centre line and a fixed
    #    width per road, round kerbs, even sidewalks, square zebras (用户 11-03: 路很乱，要整齐、错落有致)
    rnet, old_road = None, np.zeros_like(road)
    if os.path.exists(P('data', 'roadnet.yaml')):
        import roadnet as RNET
        rnet = RNET.render(yaml.safe_load(open(P('data', 'roadnet.yaml'), encoding='utf-8')), (GH, GW), RES, water=water)
        old_road = road
        road = rnet['road'] & ~bld
        old_road &= ~dil(road, 3.5)                           # where the derived lanes were and the network isn't
    path = (cad_path | (osm_foot > 0) | am_path) & ~road
    path = ((smooth_mask(redraw(path, MIN_PATH_M, 5), 0.8) & campus_buf) | (path & ~campus_buf)) & ~bld & ~road
    # where several CAD strips run side by side the paths fuse into a promenade: pave it as a plaza, not a lane
    pdt = ndimage.distance_transform_edt(path) * RES
    promenade = dil(pdt > 3.5, 3.5) & path
    path &= ~promenade
    # the central landscape is redrawn from measured primitives (manual.yaml landscape): drop derived paths there
    lzone = z()
    land = manual.get('landscape') or {}
    if land.get('zone'):
        fill_m(lzone, land['zone'])
    lzone = lzone > 0
    path &= ~lzone
    if rnet:
        bridge_mask[:] = 0                                  # the curated network: only the hand-drawn bridges below
    for m in manual.get('bridges', []) or []:
        stroke(bridge_mask, m['line'], m['width_m'])
        pm = z(); stroke(pm, m['line'], m['width_m']); path |= pm > 0
    # road bridges (world metres): the whole width is deck, the carriageway on it stays asphalt
    for br in manual.get('bridges_m', []) or []:
        stroke_m(bridge_mask, br['line'], br['w'])
        if not br.get('road'):
            pm = z(); stroke_m(pm, br['line'], br['w']); path |= pm > 0
    for pt in manual.get('paths_m', []) or []:              # hand-drawn garden paths (world metres)
        m = z(); stroke_m(m, pt['line'], pt['w']); path |= (m > 0) & ~road & ~bld
    path &= ~(river_fill & ~(bridge_mask > 0))              # old paths across a filled-in reach are under water now
    if rnet:
        # paths cross water only on a real bridge; then one even width, no crumbs, no lanes shadowing a road
        path &= ~(water & ~(bridge_mask > 0))
        path = tidy_paths(path, dil(road, RNET.SIDEWALK + 5.0)) & ~road & ~bld & ~(water & ~(bridge_mask > 0))
        # a path network that reaches neither a road, a building nor the central landscape is a broken CAD
        # dash line under the trees: drop it
        lab, n = ndimage.label(dil(path, 0.5))
        if n:
            reach = dil(road, RNET.SIDEWALK + 2.0) | dil(bld, APRON_M + 2.0) | dil(bridge_mask > 0, 1.0) | lzone
            ok = np.zeros(n + 1, bool); ok[np.unique(lab[reach & (lab > 0)])] = True; ok[0] = False
            path &= ok[lab]

    # ---- plazas: the CAD linework cuts the ground into faces and each face is paved or lawn by an imagery vote,
    # so paving edges are the drawn kerbs, not the photo's blotches. In big faces (no CAD detail: new sites, wide
    # lawns) only large paved areas count, redrawn as straight-edged polygons. Every building gets a paved apron.
    free = campus & ~bld & ~water & ~sports & ~road & ~path
    face_wall = dil((all_lines | wl) > 0, 0.5)
    flab, fn = ndimage.label(free & ~face_wall)
    fidx = np.arange(1, fn + 1)
    farea = ndimage.sum(np.ones_like(flab), flab, fidx) * RES * RES
    ffrac = ndimage.mean(sat_paved, flab, fidx)
    paved_face = np.r_[False, (farea >= 15) & (farea <= FACE_MAX_M2) & (ffrac >= 0.55)]
    plaza_any = cv2.morphologyEx(paved_face[flab].astype(np.uint8), cv2.MORPH_CLOSE, disk(2)) > 0
    big = np.r_[False, farea > FACE_MAX_M2][flab]
    blob = cv2.morphologyEx((sat_paved & big).astype(np.uint8), cv2.MORPH_OPEN, disk(2 / RES))
    blob = drop_small(blob > 0, 150 / RES ** 2).astype(np.uint8)
    cnts, _ = cv2.findContours(blob, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    blob = z()
    cv2.fillPoly(blob, [cv2.approxPolyDP(c, 1.5 / RES, True) for c in cnts], 1)
    apron = dil(bld, APRON_M) & ~bld
    plaza_any = (plaza_any | (blob > 0) | apron | (road_frag & ~path) | promenade | des_plaza) & free & ~lzone
    plaza_any &= ~(old_road & ~apron)                       # lanes the curated network dropped go back to lawn
    for lw in manual.get('lawns_m', []) or []:              # photo-voted paving blobs that are really lawn
        m = z(); fill_m(m, lw['poly_m']); plaza_any &= ~((m > 0) & ~apron)
        if lw.get('clear_paths'):                           # …and the derived garden paths through them
            path &= ~(m > 0)
    for pt in manual.get('paths_m', []) or []:              # the hand-drawn ones stay
        line = chaikin(np.array(pt['line'], float), 3) if pt.get('curve') else pt['line']
        m = z(); stroke_m(m, line, pt['w']); path |= (m > 0) & ~road & ~bld & ~(water & ~(bridge_mask > 0))
    yy, xx = np.mgrid[0:GH, 0:GW]
    land_items = []
    for it in land.get('items', []) or []:
        m = z()
        if 'rect' in it:
            (x0, y0), (x1, y1) = it['rect']
            m[int(y0 / RES):int(y1 / RES), int(x0 / RES):int(x1 / RES)] = 1
        elif 'ring' in it or 'disc' in it:
            cx, cy, rad = it.get('ring') or it['disc']
            d = np.hypot((xx + 0.5) * RES - cx, (yy + 0.5) * RES - cy)
            m[(np.abs(d - rad) <= it['w'] / 2) if 'ring' in it else (d <= rad)] = 1
        elif 'line' in it:
            (ax, ay), (bx, by) = it['line']
            cv2.line(m, (round(ax / RES * 16), round(ay / RES * 16)), (round(bx / RES * 16), round(by / RES * 16)), 1,
                     max(1, round(it['w'] / RES)), cv2.LINE_8, shift=4)
        elif 'poly' in it:
            fill_m(m, it['poly'])
        if 'clip' in it:
            (x0, y0), (x1, y1) = it['clip']
            c = z(); c[int(y0 / RES):int(y1 / RES), int(x0 / RES):int(x1 / RES)] = 1
            m &= c
        land_items.append((it['kind'], m > 0))
        if it['kind'] == 'path':
            path |= (m > 0) & ~road & ~bld
    print(f'faces {fn}, paved {int(paved_face.sum())}, big-face blobs {len(cnts)}')
    designed = {k: z() for k in ('plaza', 'tile', 'concrete', 'path')}

    for pz in manual.get('plazas', []):
        m = designed[pz['kind']]
        if 'rect_m' in pz:
            (x0, y0), (x1, y1) = pz['rect_m']
            m[int(y0 / RES):int(y1 / RES), int(x0 / RES):int(x1 / RES)] = 1
        elif 'poly_m' in pz:
            cv2.fillPoly(m, [np.round(np.array(pz['poly_m']) / RES * 16).astype(np.int32)], 1, cv2.LINE_8, shift=4)
        elif 'ring_m' in pz:
            cx, cy, rad, wd = pz['ring_m']
            d = np.hypot(xx * RES - cx, yy * RES - cy)
            m[(d >= rad - wd / 2) & (d <= rad + wd / 2)] = 1
    seeds = np.zeros((GH, GW), np.int32)
    seed_kind = ['concrete']
    for section in ('gates', 'buildings', 'landmarks', 'bridges', 'utilities'):
        for e in places.get(section, []) or []:
            if 'pos' in e:
                gx, gy = ll2g(*e['pos'])
                if 0 <= gx < GW and 0 <= gy < GH:
                    seed_kind.append(PLAZA_BY_CAT.get(e.get('category', ''), 'concrete'))
                    seeds[int(gy), int(gx)] = len(seed_kind) - 1
    _, (sy, sx) = ndimage.distance_transform_edt(seeds == 0, return_indices=True)
    near = seeds[sy, sx]
    kind_arr = np.array(seed_kind)

    # sidewalks hug carriageways where the verge would otherwise be grass; a garden path running right beside
    # a road is the same walk, so it joins the sidewalk (one even band instead of brick + a ragged cobble strip)
    if rnet:
        # an even band along every kerb (roadnet.py); over water it is part of the bridge deck
        sidewalk_all = rnet['side'] & ~bld
        sidewalk = sidewalk_all & ~water
    else:
        sidewalk = ((dil(road, SIDEWALK_M) & campus) | (dil(road, CITY_SIDEWALK_M) & ~campus)) & ~road
        side_path = path & dil(road, SIDEWALK_M + 3.5) & ~lzone & campus
        path &= ~side_path
        sidewalk = smooth_mask(sidewalk | side_path, 1.0) & ~road & ~bld & ~water
        sidewalk_all = sidewalk

    # ---- campus fence with gaps where ways cross it -----------------------------------------------------
    wall = z(); stroke(wall, campus_ll, 1.0)
    for (lon, lat), rad in crossings:
        gx, gy = ll2g(lon, lat)
        cv2.circle(wall, (int(gx), int(gy)), int(rad / RES), 0, -1)
    for (x0, y0), (x1, y1) in manual.get('fence_cuts', []) or []:
        wall[int(y0 / RES):int(y1 / RES), int(x0 / RES):int(x1 / RES)] = 0
    wall = (wall > 0) & ~bld & ~water & ~road

    # painted parking (第六批 用户 #32 红框, data/manual.yaml parking_m): stall asphalt wins over the sidewalk it
    # crosses; saw-tooth bays push the sidewalk back behind the stalls
    stalls, park_cars = [], []
    if manual.get('parking_m'):
        import parking as PARK
        pk, side_add, stalls, park_cars = PARK.layout(manual['parking_m'], road, RES)
        pk &= ~road & ~bld & ~water
        parking[pk] = 1
        sidewalk = (sidewalk | (side_add & ~road & ~bld & ~water)) & ~pk
        print('parking stalls', len(stalls), 'cars', len(park_cars))

    # ---- compose (later wins) -----------------------------------------------------------------------------
    grid = np.full((GH, GW), C['grass'], np.uint8)
    for key in ('plaza', 'tile', 'concrete'):
        grid[plaza_any & (kind_arr[near] == key)] = C[key]
    grid[parking > 0] = C['parking']
    if not rnet:
        grid[sidewalk & ~plaza_any & ~(parking > 0)] = C['sidewalk']
    grid[path] = C['path']
    grid[track > 0] = C['track']
    grid[pitch > 0] = C['pitch']
    grid[court > 0] = C['court']
    grid[court_g > 0] = C['court_green']
    for key, m in designed.items():
        grid[(m > 0) & ~road & ~bld] = C[key]
    land_any = np.zeros_like(road)
    for key, m in land_items:
        grid[m & ~road & ~bld & ~water] = C[key]
        land_any |= m
    if rnet:
        # the kerb-side band wins over lawn, paving and garden paths: every road gets the same brick edge
        grid[sidewalk & ~(parking > 0) & ~sports & ~land_any] = C['sidewalk']
    grid[road] = C['asphalt']
    grid[water] = C['water']
    deck = (bridge_mask > 0) | road
    if not rnet:
        deck |= path | sidewalk_all                         # (the curated network draws every bridge it needs)
    grid[water & deck] = C['bridge']
    grid[water & road] = C['asphalt']                     # every carriageway keeps its asphalt across a bridge
    # where each hand-drawn bridge spans the water (for its parapets)
    bridge_spans = []
    for br in manual.get('bridges_m', []) or []:
        line = LineString(br['line'])
        on = [t for t in np.arange(0, line.length, 0.25)
              if water[int(line.interpolate(t).y / RES), int(line.interpolate(t).x / RES)]]
        if not on:
            continue
        a, b_ = line.interpolate(max(0, on[0] - 0.8)), line.interpolate(min(line.length, on[-1] + 0.8))
        bridge_spans.append({'t': 'bridge_rail', 'x': round((a.x + b_.x) / 2, 2), 'y': round((a.y + b_.y) / 2, 2),
                             'a': round(math.atan2(b_.y - a.y, b_.x - a.x), 4), 'd': round(a.distance(b_), 2),
                             'w': br['w'], 'text': br.get('name', '')})
    grid[wall] = C['wall']
    grid[outer_mask] = C['outer_building']
    grid[bld] = C['building']
    keep = {C['building'], C['wall'], C['outer_building'], C['bridge'], C['water']}
    # grass strips under 2 m wide (between kerb lines, plaza and road) are drawing artefacts: pave them over
    g = (grid == C['grass']).astype(np.uint8)
    sliver = (g > 0) & ~(cv2.morphologyEx(g, cv2.MORPH_OPEN, disk(1.0 / RES)) > 0) & campus
    grid = absorb(grid, sliver, keep | {C['grass']})
    grid = absorb_islands(grid, 12, keep)
    # pass-throughs: the ground floor is open here (用户 11-03 蓝线) — walkable under the building, which is drawn as
    # before and fades when it hides the player
    for ps in manual.get('passages', []) or []:
        m = z(); stroke_m(m, ps['line'], ps['w'])
        grid[(m > 0) & (grid == C['building'])] = C[ps.get('kind', 'tile')]
    if rnet:
        grid, rep = link_dead_ends(grid, C)
        print('path dead ends', rep)
    grid[0, :] = grid[-1, :] = grid[:, 0] = grid[:, -1] = C['void']
    paving = paving_bands(grid, C, manual.get('paving') or {})
    print('paving', len(paving['frames']), 'frames', len(paving['lines']), 'grid runs')

    # ---- labels -------------------------------------------------------------------------------------------
    comp, ncomp = ndimage.label(bld)
    claims, entries = {}, []
    for section in ('gates', 'buildings', 'landmarks', 'bridges', 'utilities'):
        for e in places.get(section, []) or []:
            if 'pos' not in e:
                continue
            gx, gy = ll2g(*e['pos'])
            entries.append((section, e, gx, gy))
            if e.get('category') in BUILDING_CATS and e.get('snap', True):   # snap: false — a structure, not a building
                rr = int(20 / RES)
                y0, y1, x0, x1 = max(0, int(gy) - rr), min(GH, int(gy) + rr), max(0, int(gx) - rr), min(GW, int(gx) + rr)
                ids, counts = np.unique(comp[y0:y1, x0:x1], return_counts=True)
                best = [(c, i) for i, c in zip(ids, counts) if i]
                if best:
                    claims.setdefault(max(best)[1], []).append(e['id'])
    owner = {cid: ids[0] for cid, ids in claims.items() if len(ids) == 1}
    claimed = {eid: cid for cid, ids in claims.items() for eid in ids}
    centroids = dict(zip(range(1, ncomp + 1), ndimage.center_of_mass(bld, comp, range(1, ncomp + 1))))
    labels = []
    for section, e, gx, gy in entries:
        snapped = next((cid for cid, eid in owner.items() if eid == e['id']), None)
        if section == 'bridges' and bridge_mids and e.get('pos_src') == 'plan2022':   # only eyeballed positions
            bx, by = min((ll2g(*m) for m in bridge_mids), key=lambda p: (p[0] - gx) ** 2 + (p[1] - gy) ** 2)
            if math.hypot(bx - gx, by - gy) * RES < 40:
                gx, gy, snapped = bx, by, -1
        elif snapped:
            cy, cx = centroids[snapped]
            gx, gy = cx, cy
        elif e['id'] in claimed and not str(e.get('pos_src', '')).startswith('osm'):
            cid, wx, wy = claimed[e['id']], int(30 / RES), int(6 / RES)
            y0, x0 = max(0, int(gy) - wy), max(0, int(gx) - wx)
            win = comp[y0:int(gy) + wy, x0:int(gx) + wx] == cid
            if win.sum() > 20:
                cy, cx = ndimage.center_of_mass(win)
                gx, gy, snapped = x0 + cx, y0 + cy, cid
        x, y = g2m(gx, gy)
        labels.append({'id': e['id'], 'name': e['name'], 'category': e.get('category', section.rstrip('s')),
                       'kind': section.rstrip('s'), 'x': round(x, 1), 'y': round(y, 1), 'snapped': bool(snapped),
                       'aliases': e.get('aliases') or [], 'contains': e.get('contains') or [], 'occupants': e.get('occupants') or []})

    # ---- buildings → polygons with height/style -----------------------------------------------------------
    cat_of = {e['id']: e.get('category') for sec in ('buildings', 'gates', 'utilities') for e in places.get(sec, []) or []}
    name_of = {e['id']: e['name'] for sec in ('buildings', 'gates', 'utilities') for e in places.get(sec, []) or []}

    def spec(bid, cat):
        s = dict(arch['defaults'].get(cat, arch['defaults']['unknown']))
        s.update(arch.get('buildings', {}).get(bid, {}) or {})
        return s
    buildings = []
    for cid in range(1, ncomp + 1):
        mask = (comp == cid).astype(np.uint8)
        if mask.sum() * RES * RES < 30:
            continue
        ids = claims.get(cid, [])
        bid = ids[0] if ids else f'b{cid}'
        cat = cat_of.get(bid, 'service' if not ids else 'unknown')
        sp = spec(bid, cat)
        cnts, hier = cv2.findContours(mask, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
        rings = []
        for i, c in enumerate(cnts):
            hole = bool(hier[0][i][3] >= 0)
            if len(c) < 3 or (hole and cv2.contourArea(c) * RES * RES < 12):
                continue
            ap = cv2.approxPolyDP(c, 0.8, True)
            if len(ap) >= 3:
                rings.append({'hole': hole, 'pts': poly_m(ap)})
        # round buildings: the traced outline is a coarse polygon (≈ 9 m chords on r = 25 m) — union in the exact
        # circles (manual circle_m footprints, circle_m parts) so drums stay round
        circles = [m['circle_m'] for m in manual.get('buildings', []) if m.get('id') in ids and 'circle_m' in m] +                   [p['circle_m'] for p in sp.get('parts', []) or [] if 'circle_m' in p]
        rings = circular_footprint(rings, circles, sp.get('wings_m'))
        cy, cx = centroids[cid]
        parts = []
        for p in sp.get('parts', []) or []:
            if 'circle' in p:
                lon, lat, rad = p['circle']
                x, y = ll2m(lon, lat)
                parts.append({'circle': [round(x, 2), round(y, 2), rad], 'floors': p['floors'], 'style': p.get('style')})
            elif 'circle_m' in p:
                parts.append({'circle': p['circle_m'], 'floors': p['floors'], 'style': p.get('style')})
            elif 'rect' in p or 'rect_m' in p:
                if 'rect' in p:
                    x0, y0 = ll2m(*p['rect'][0]); x1, y1 = ll2m(*p['rect'][1])
                else:
                    (x0, y0), (x1, y1) = p['rect_m']
                parts.append({'rect': [round(min(x0, x1), 2), round(min(y0, y1), 2), round(max(x0, x1), 2), round(max(y0, y1), 2)],
                              'floors': p['floors'], 'style': p.get('style')})
            if p.get('roof'):
                parts[-1]['roof'] = p['roof']
        out = {'id': bid, 'names': [name_of.get(i, i) for i in ids], 'cat': cat, 'style': sp['style'],
               'floors': sp['floors'], 'floorH': sp['floor_h'], 'rings': rings, 'parts': parts,
               'c': [round(cx * RES, 1), round(cy * RES, 1)], '_ids': ids}
        for key in ('roof', 'pitch'):
            if sp.get(key):
                out[key] = sp[key]
        if sp.get('canopy'):
            # the traced outline is the canopy; the walls stand inset_m inside it, the ring between is a paved arcade
            cpy = sp['canopy']
            outer = Polygon([tuple(q) for q in rings[0]['pts']], [[tuple(q) for q in r['pts']] for r in rings[1:] if r['hole']])
            # only the outer edge is inset (a courtyard keeps its own size: the canopy rings the outside)
            col_lines = []
            if cpy.get('sides'):
                # 教学楼 (用户 11-03 + 实拍 教学楼D幢门头): only the walls facing these sides stand back under the eave;
                # the columns carry the roof edge along them
                from shapely.ops import unary_union
                want = {'W': (-1, 0), 'E': (1, 0), 'N': (0, -1), 'S': (0, 1)}
                ext = list(outer.exterior.coords)
                sgn = 1 if outer.exterior.is_ccw else -1
                strips = []
                for (px_, py_), (qx_, qy_) in zip(ext, ext[1:]):
                    L = math.hypot(qx_ - px_, qy_ - py_)
                    if L < 3:
                        continue
                    nx_, ny_ = sgn * (qy_ - py_) / L, -sgn * (qx_ - px_) / L       # outward normal
                    if not any(nx_ * wx_ + ny_ * wy_ > 0.5 for wx_, wy_ in (want[k] for k in cpy['sides'])):
                        continue
                    d_ = cpy['inset_m']
                    strips.append(Polygon([(px_, py_), (qx_, qy_), (qx_ - nx_ * d_, qy_ - ny_ * d_), (px_ - nx_ * d_, py_ - ny_ * d_)]).buffer(0.01))
                    if L >= 6:
                        col_lines.append(((px_, py_), (qx_, qy_), (nx_, ny_), L))
                core = Polygon(outer.exterior).difference(unary_union(strips)).buffer(0)
            else:
                core = Polygon(outer.exterior).buffer(-cpy['inset_m'], join_style=2)
            if core.geom_type == 'MultiPolygon':
                core = max(core.geoms, key=lambda g: g.area)
            for h in outer.interiors:
                core = core.difference(Polygon(h))
            # whole corners open underneath (教学楼E 西南角: the floors above run on, the ground floor is open) and
            # stair drums standing in them
            opens = [Polygon(op).intersection(Polygon(outer.exterior)) for op in cpy.get('open_m', []) or []]
            for op in opens:
                core = core.difference(op.buffer(0.3, join_style=2))
            for dcx, dcy, dr in cpy.get('core_add_m', []) or []:
                core = core.union(Point(dcx, dcy).buffer(dr, quad_segs=16))
            core = core.buffer(0).simplify(0.25)
            core_parts = list(core.geoms) if core.geom_type == 'MultiPolygon' else [core]
            core_parts = [g for g in core_parts if g.area > 4]
            core_r = z()
            for g in core_parts:
                # (courtyards are holes in the footprint too: the core needs no holes of its own here)
                cv2.fillPoly(core_r, [np.round(np.array(g.exterior.coords) / RES * 16).astype(np.int32)], 1, cv2.LINE_8, shift=4)
            arcade = (mask > 0) & (core_r == 0)
            grid[arcade] = C[cpy.get('paving', 'tile')]
            bld &= ~arcade
            ci, every = cpy.get('col_inset_m', 2.5), cpy.get('col_every_m', 12)
            cols = []
            if cpy.get('sides'):
                for (px_, py_), (qx_, qy_), (nx_, ny_), L in col_lines:
                    n = max(1, round(L / every))
                    for k in range(n + 1):
                        t = min(max(L * k / n, 0.7), L - 0.7) / L
                        cx_, cy_ = px_ + (qx_ - px_) * t - nx_ * ci, py_ + (qy_ - py_) * t - ny_ * ci
                        if all(math.dist((cx_, cy_), c_) > 2.0 for c_ in cols):
                            cols.append([round(cx_, 2), round(cy_, 2)])
                # the open corners: columns along their free rim, every ~5 m
                for op in opens:
                    rim = op.buffer(-ci - 0.1, join_style=2)
                    if rim.is_empty:
                        continue
                    rim = max(rim.geoms, key=lambda g: g.area) if rim.geom_type == 'MultiPolygon' else rim
                    n = max(3, round(rim.exterior.length / 5))
                    for k in range(n):
                        pt = rim.exterior.interpolate(k / n, normalized=True)
                        if core.distance(pt) > 1.5 and all(math.dist((pt.x, pt.y), c_) > 2.5 for c_ in cols):
                            cols.append([round(pt.x, 2), round(pt.y, 2)])
            else:
                rim = outer.buffer(-ci, join_style=2)
                rim = max(rim.geoms, key=lambda g: g.area) if rim.geom_type == 'MultiPolygon' else rim
                n = max(4, int(rim.exterior.length / every))
                avoid = core.buffer(1.5)
                for k in range(n):
                    pt = rim.exterior.interpolate(k / n, normalized=True)
                    if not avoid.contains(pt):
                        cols.append([round(pt.x, 2), round(pt.y, 2)])
            out['canopy'] = {'rings': rings, 'h': cpy['height_m'], 'cols': cols,
                             **({'roof': True} if cpy.get('roof') else {}), **({'granite': True} if cpy.get('granite') else {})}
            out['rings'] = [r_ for g in core_parts for r_ in
                            [{'hole': False, 'pts': [[round(x, 2), round(y, 2)] for x, y in list(g.exterior.coords)[:-1]]}] +
                            [{'hole': True, 'pts': [[round(x, 2), round(y, 2)] for x, y in list(h.coords)[:-1]]} for h in g.interiors]]
            print('canopy', bid, 'core m2', round(core.area), 'arcade m2', round(arcade.sum() * RES * RES), 'columns', len(cols))
        buildings.append(out)
    import doors as D
    walk_ids = {c['id'] for c in cls_json if not c['blocked']}
    paved_ids = {C[k] for k in ('plaza', 'tile', 'concrete', 'sidewalk', 'path', 'asphalt', 'parking', 'bridge')}
    cad_dr = D.cad_doors(P('data', 'build', 'cad_db.json'), lambda x, y: ll2m(*cad2ll(x, y)))
    D.find_doors(buildings, labels, grid, RES, walk_ids, paved_ids, arch, cad_dr)
    od = arch['defaults']['outer']
    for ob in outer_buildings:
        pts = mpoly(ob['pts'][:-1])
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        if max(xs) < 0 or min(xs) > GW * RES or max(ys) < 0 or min(ys) > GH * RES:
            continue
        buildings.append({'id': ob['id'], 'names': [], 'cat': 'outer', 'style': od['style'], 'floors': ob['floors'] or od['floors'],
                          'floorH': od['floor_h'], 'rings': [{'hole': False, 'pts': pts}], 'parts': [],
                          'c': [round(sum(xs) / len(xs), 1), round(sum(ys) / len(ys), 1)]})

    # ---- campus fence: thin 'buildings' along the boundary (iron railing on a stone base), gaps at gates
    ring_m = [ll2m(*p) for p in campus_ll]
    gaps = [(ll2m(lon, lat), rad) for (lon, lat), rad in crossings]
    fence_cuts = manual.get('fence_cuts', []) or []          # world-metre rects where a gate structure replaces the railing
    fence_n = 0
    run = []

    def flush_run():
        nonlocal fence_n
        if len(run) >= 2 and sum(math.hypot(b_[0] - a[0], b_[1] - a[1]) for a, b_ in zip(run, run[1:])) > 1.5:
            line = LineString(run)
            poly = line.buffer(0.28, cap_style=2, join_style=2)
            if poly.geom_type == 'Polygon' and poly.area > 0.3:
                pts = [[round(x, 2), round(y, 2)] for x, y in list(poly.exterior.coords)[:-1]]
                cx, cy = line.interpolate(0.5, normalized=True).coords[0]
                buildings.append({'id': f'fence{fence_n}', 'names': [], 'cat': 'fence', 'style': 'fence', 'floors': 1,
                                  'floorH': 1.9, 'rings': [{'hole': False, 'pts': pts}], 'parts': [], 'c': [round(cx, 1), round(cy, 1)]})
                fence_n += 1
    for a, b_ in zip(ring_m, ring_m[1:]):
        L = math.hypot(b_[0] - a[0], b_[1] - a[1])
        n = max(1, int(L / 0.5))
        for i in range(n + 1):
            p = (a[0] + (b_[0] - a[0]) * i / n, a[1] + (b_[1] - a[1]) * i / n)
            gx, gy = int(p[0] / RES), int(p[1] / RES)
            blocked_here = 0 <= gx < GW and 0 <= gy < GH and (bld[gy, gx] or water[gy, gx])
            in_gap = any(math.hypot(p[0] - g[0][0], p[1] - g[0][1]) < g[1] for g in gaps) or                 any(c[0][0] <= p[0] <= c[1][0] and c[0][1] <= p[1] <= c[1][1] for c in fence_cuts)
            if in_gap or blocked_here:
                flush_run(); run.clear()
                continue
            run.append(p)
            if len(run) >= 40:                               # ~20 m pieces stream nicely
                flush_run(); run[:] = [p]
    flush_run()

    # ---- road centre lines (markings) and zebra crossings ------------------------------------------------
    if rnet:
        road_lines, crossings_out = rnet['lines'], rnet['crossings']
    else:                                                    # no curated network: trace the raster
        rsk = prune(skeletonize(cv2.morphologyEx(road.astype(np.uint8), cv2.MORPH_OPEN, disk(2)) > 0), int(4 / RES))
        rdt = ndimage.distance_transform_edt(road)
        lines_px, nbm = trace(rsk)
        road_lines = []
        for l in lines_px:
            if len(l) * RES < 6:
                continue
            ap = cv2.approxPolyDP(np.array(l, np.int32).reshape(-1, 1, 2), 1.0, False).reshape(-1, 2)
            w = float(np.median([rdt[y, x] * 2 * RES for x, y in l]))
            mx_, my_ = l[len(l) // 2]
            road_lines.append({'pts': [[round((x + 0.5) * RES, 2), round((y + 0.5) * RES, 2)] for x, y in ap],
                               'w': round(w, 1), 'campus': bool(campus[my_, mx_]),
                               'ends': [int(nbm[l[0][1], l[0][0]] >= 3), int(nbm[l[-1][1], l[-1][0]] >= 3)]})
        crossings_out = []
        for rl in road_lines:
            if rl['w'] < 6 or not rl['campus']:
                continue
            pts = np.array(rl['pts'])
            seglen = np.hypot(*np.diff(pts, axis=0).T)
            if seglen.sum() < 25:
                continue
            for end in (0, 1):
                if not rl['ends'][end]:
                    continue
                d = rl['w'] / 2 + 3.5                              # step back from the junction box
                p, sl = (pts, seglen) if end == 0 else (pts[::-1], seglen[::-1])
                cum = np.r_[0, np.cumsum(sl)]

                def at(dd):
                    i = int(np.clip(np.searchsorted(cum, dd) - 1, 0, len(sl) - 1))
                    return p[i] + (p[i + 1] - p[i]) * ((dd - cum[i]) / max(sl[i], 1e-6))
                if cum[-1] < d + 8:
                    continue
                (x, y), (x2, y2) = at(d), at(d + 8)            # direction from a longer stretch, not the junction kink
                ang = math.atan2(y2 - y, x2 - x)
                if water[min(GH - 1, int(y / RES)), min(GW - 1, int(x / RES))]:
                    continue                                   # no zebra on a bridge deck (毗陵桥, 用户 11-03)
                crossings_out.append({'x': round(float(x), 2), 'y': round(float(y), 2), 'a': round(ang, 3), 'w': rl['w']})

    # ---- 第六批（用户 #33：宿舍楼门口的方向都是绿化带）----------------------------------------------------------
    # on the side of each dorm that has its door onto a lane: 2.5 m of paving at the foot of the wall (bikes, lockers),
    # then green belt all the way to the kerb (the sidewalk folds into it); a paved walk 2 m either side of the door
    # runs straight out to the road. The belts go to campus.json for the planting script.
    belts = []
    soft = [C['sidewalk'], C['concrete'], C['plaza'], C['tile'], C['path']]
    for b in buildings:
        if b.get('cat') != 'dorm':
            continue
        pts = [p for r_ in b['rings'] if not r_['hole'] for p in r_['pts']]
        bx0, bx1 = min(p[0] for p in pts), max(p[0] for p in pts)
        for d in b.get('doors', []):
            if abs(d['ny']) < 0.9:
                continue
            sg = 1 if d['ny'] > 0 else -1
            run, runs = [], []
            for gx in range(int(math.ceil(bx0 / RES)), int(bx1 / RES)):
                x = (gx + 0.5) * RES
                if abs(x - d['x']) <= d['w'] / 2 + 2.0:
                    if run: runs.append(run); run = []
                    continue
                # this column's wall: the outermost building cell within 5 m of the door's wall line
                gy, wall = int((d['y'] - sg * 5) / RES), None
                for k in range(int(10 / RES)):
                    yy = gy + sg * k
                    if 0 <= yy < GH and grid[yy, gx] == C['building']:
                        wall = yy
                if wall is None:
                    if run: runs.append(run); run = []
                    continue
                y_in = wall + sg * int(round(2.5 / RES)) + sg
                yy, conv = y_in, []
                while 0 <= yy < GH and abs(yy - y_in) < int(14 / RES) and grid[yy, gx] in soft:
                    conv.append(yy); yy += sg
                if not conv or not (0 <= yy < GH) or grid[yy, gx] not in (C['asphalt'], C['parking']):
                    if run: runs.append(run); run = []
                    continue                                # only where the belt reaches a road
                for c_ in conv:
                    grid[c_, gx] = C['grass']
                y_inner = conv[0] * RES if sg > 0 else (conv[0] + 1) * RES
                y_outer = (conv[-1] + 1) * RES if sg > 0 else conv[-1] * RES
                run.append((x, y_inner, y_outer))
            if run: runs.append(run)
            for r_ in runs:
                if len(r_) * RES < 3:
                    continue
                belts.append({'x0': round(r_[0][0] - RES / 2, 2), 'x1': round(r_[-1][0] + RES / 2, 2),
                              'y_in': round(float(np.median([q[1] for q in r_])), 2), 'y_out': round(float(np.median([q[2] for q in r_])), 2),
                              'side': sg, 'bid': b['id']})
    print('dorm belts', len(belts), 'm', round(sum(bl['x1'] - bl['x0'] for bl in belts)))

    # ---- props (non-greenery street furniture; trees/shrubs are planted by hand later) --------------------
    walk_ok = {C[k] for k in ('sidewalk', 'grass', 'plaza', 'tile', 'path', 'concrete')}
    near_bld = dil(bld | outer_mask | water, 1.5)
    taken = []

    def free_at(x, y, clear=1.2):
        gx, gy = int(x / RES), int(y / RES)
        if not (0 < gx < GW - 1 and 0 < gy < GH - 1) or grid[gy, gx] not in walk_ok or near_bld[gy, gx]:
            return False
        return all((x - tx) ** 2 + (y - ty) ** 2 > clear ** 2 for tx, ty in taken[-400:])

    props = []

    def along(pts, step, start):
        """Points every `step` m along a polyline: (x, y, ux, uy)."""
        pts = np.array(pts, float)
        seg = np.hypot(*np.diff(pts, axis=0).T)
        cum = np.r_[0, np.cumsum(seg)]
        t = start
        while t < cum[-1]:
            i = int(np.clip(np.searchsorted(cum, t) - 1, 0, len(seg) - 1))
            u = (pts[i + 1] - pts[i]) / max(seg[i], 1e-6)
            q = pts[i] + u * (t - cum[i])
            yield q[0], q[1], u[0], u[1], t, cum[-1]
            t += step
    # street lamps (alternating sides) + a bin by every other lamp
    for k, rl in enumerate(road_lines):
        if rl['w'] < 6:
            continue
        spacing = 28 if rl['campus'] else 34
        n = 0
        for x, y, ux, uy, t, total in along(rl['pts'], spacing, 8 + (k % 3) * 5):
            # ends: metres kept clear at a junction (curated network) or 1 = junction (traced raster)
            near0 = rl['ends'][0] and t < max(rl['ends'][0], rl['w'] / 2 + 4) + 2
            near1 = rl['ends'][1] and total - t < max(rl['ends'][1], rl['w'] / 2 + 4) + 2
            if near0 or near1:
                continue
            side = 1 if n % 2 == 0 else -1
            n += 1
            off = rl['w'] / 2 + 0.9
            lx, ly = x - uy * off * side, y + ux * off * side
            if free_at(lx, ly, 6):
                props.append({'t': 'lamp', 'x': round(lx, 2), 'y': round(ly, 2), 's': side if abs(uy) > abs(ux) else 0})
                taken.append((lx, ly))
                bx, by = lx + ux * 1.6, ly + uy * 1.6
                if n % 2 == 0 and rl['campus'] and free_at(bx, by):
                    props.append({'t': 'bin', 'x': round(bx, 2), 'y': round(by, 2)})
                    taken.append((bx, by))
    # benches beside garden paths, facing the path
    psk = prune(skeletonize(path), int(3 / RES))
    pdt2 = ndimage.distance_transform_edt(path) * RES
    plines, _ = trace(psk)
    for k, l in enumerate(plines):
        if len(l) * RES < 18:
            continue
        pts = [((x + 0.5) * RES, (y + 0.5) * RES) for x, y in l[::4]]
        if len(pts) < 3:
            continue
        for x, y, ux, uy, t, total in along(pts, 26, 9 + (k % 4) * 3):
            if total - t < 6:
                continue
            hw = float(pdt2[int(y / RES), int(x / RES)])
            side = 1 if (k + int(t)) % 2 else -1
            bx, by = x - uy * (hw + 0.7) * side, y + ux * (hw + 0.7) * side
            if free_at(bx, by, 4):
                # bench orientation: horizontal ('h') when the path runs east-west
                props.append({'t': 'bench', 'x': round(bx, 2), 'y': round(by, 2), 'o': 'h' if abs(ux) >= abs(uy) else 'v'})
                taken.append((bx, by))
    # bike rows in front of dorms
    for b in buildings:
        if b['cat'] != 'dorm':
            continue
        outer_ring = next((r['pts'] for r in b['rings'] if not r['hole']), None)
        if not outer_ring:
            continue
        xs = [p[0] for p in outer_ring]
        x0, x1 = min(xs) + 4, max(xs) - 4
        x = x0
        while x < x1 - 4:
            # the southmost footprint point at this x (vertical line ∩ ring), then 2.2 m further south
            ys = []
            for (ax, ay), (bx, by) in zip(outer_ring, outer_ring[1:] + outer_ring[:1]):
                if (ax - x) * (bx - x) <= 0 and ax != bx:
                    ys.append(ay + (x - ax) / (bx - ax) * (by - ay))
            if ys:
                yb = max(ys) + 2.2
                if all(free_at(x + i * 0.75, yb, 0.5) for i in range(6)):
                    for i in range(6):
                        props.append({'t': 'bike', 'x': round(x + i * 0.75, 2), 'y': round(yb, 2), 'v': (i * 7 + int(x)) % 4})
                        taken.append((x + i * 0.75, yb))
            x += 14
    # fire hydrants: every ~90 m along campus roads, on the verge opposite the lamps
    for k, rl in enumerate(road_lines):
        if rl['w'] < 6 or not rl['campus']:
            continue
        for n, (x, y, ux, uy, t, total) in enumerate(along(rl['pts'], 90, 20 + (k % 5) * 7)):
            side = -1 if n % 2 == 0 else 1
            off = rl['w'] / 2 + 1.4
            hx, hy = x - uy * off * side, y + ux * off * side
            if free_at(hx, hy, 2.5):
                props.append({'t': 'hydrant', 'x': round(hx, 2), 'y': round(hy, 2)})
                taken.append((hx, hy))
    # wooden signposts at campus junctions (one per junction, on a corner of the verge)
    ends = []
    for rl in road_lines:
        if rl['w'] < 6 or not rl['campus']:
            continue
        for e, q in zip(rl['ends'], (rl['pts'][0], rl['pts'][-1])):
            if e:
                ends.append((q[0], q[1], rl['w']))
    posts = []
    for x, y, w in ends:
        if any(math.hypot(x - a_, y - b_) < 45 for a_, b_ in posts):
            continue
        for ang in (0.785, 2.356, 3.927, 5.498):
            for r in (w / 2 + 3.5, w / 2 + 5, w / 2 + 7):
                sx, sy = x + math.cos(ang) * r, y + math.sin(ang) * r
                if free_at(sx, sy, 2.0):
                    break
            else:
                continue
            props.append({'t': 'signpost', 'x': round(sx, 2), 'y': round(sy, 2), 'v': len(posts) % 3})
            taken.append((sx, sy)); posts.append((x, y))
            break
    props += park_cars
    # parked cars: stalls are 2.5 m strips across each lot's long axis (same geometry the client paints)
    for poly in parkings:
        Q = np.array(poly, float)
        e = np.diff(Q, axis=0)
        k = int(np.argmax((e ** 2).sum(1)))
        ang = math.atan2(e[k][1], e[k][0])
        ux, uy = math.cos(ang), math.sin(ang)
        cx, cy = Q.mean(0)
        tt = (Q[:, 0] - cx) * ux + (Q[:, 1] - cy) * uy
        nn = -(Q[:, 0] - cx) * uy + (Q[:, 1] - cy) * ux
        rows = [(nn.min() + nn.max()) / 2] if nn.max() - nn.min() < 8 else [nn.min() + 2.6, nn.max() - 2.6]
        vertical = abs(ux) >= abs(uy)                 # lot runs east–west → cars point north–south
        for t in np.arange(tt.min() + 1 + 1.25, tt.max() - 1.2, 2.5):
            for nrow in rows:
                if (int(t * 10) * 73856093 ^ int(nrow * 10 + 1000) * 19349663 ^ int(cx) * 83492791) % 100 > 68:
                    continue
                x, y = cx + ux * t - uy * nrow, cy + uy * t + ux * nrow
                gx, gy = int(x / RES), int(y / RES)
                if not (0 < gx < GW - 1 and 0 < gy < GH - 1) or grid[gy, gx] != C['parking']:
                    continue
                half = 2.2 if vertical else 0.9
                props.append({'t': 'car', 'x': round(float(x), 2), 'y': round(float(y + half), 2), 'o': 'v' if vertical else 'h',
                              'v': (int(x) * 31 + int(y) * 17) % 6})
    # keep entrance steps clear of lamps, bins and benches
    doors_all = [d for b in buildings for d in b.get('doors', [])]

    def on_steps(p):
        for d in doors_all:
            dx, dy = p['x'] - d['x'], p['y'] - d['y']
            if abs(dx) > 20 or abs(dy) > 20:
                continue
            v, u = dx * d['nx'] + dy * d['ny'], abs(-dx * d['ny'] + dy * d['nx'])
            reach, half = ((17 if d['grand'] == 'lib_north' else 9), d['w'] / 2 + 15.5) if d.get('grand') else (3.4, d['w'] / 2 + 1.9)
            if -0.5 < v < reach and u < half:
                return True
        return False
    props = [p for p in props if not on_steps(p)]
    in_belt = lambda p: any(bl['x0'] <= p['x'] <= bl['x1'] and min(bl['y_in'], bl['y_out']) - 0.3 <= p['y'] <= max(bl['y_in'], bl['y_out']) + 0.3 for bl in belts)
    props = [p for p in props if p['t'] in ('lamp', 'hydrant') or not in_belt(p)]
    from collections import Counter
    print('props', dict(Counter(p['t'] for p in props)))

    # running-track lane lines: exact rings for the standard track (+ finish line across the home straight),
    # iso-distance contours for any other traced track
    track_lines = []
    if std_track:
        cx, cy, ux, uy, hl, r_in, lanes, lane_m = std_track
        for k in range(lanes + 1):
            track_lines.append([[round(x, 2), round(y, 2)] for x, y in stadium_ring(cx, cy, ux, uy, hl, r_in + k * lane_m)][:-1])
        # finish line at the end of the west straight (the home straight faces the stand)
        side = 1 if -uy < 0 else -1            # pick the straight on the −x side
        fx, fy = cx + ux * hl, cy + uy * hl
        nx, ny = -uy * side, ux * side
        track_lines.append([[round(fx + nx * r_in, 2), round(fy + ny * r_in, 2)], [round(fx + nx * (r_in + lanes * lane_m), 2), round(fy + ny * (r_in + lanes * lane_m), 2)]])
        tm = ((track > 0) & ~dil(std_mask > 0, 2)).astype(np.uint8)
    else:
        tm = (track > 0).astype(np.uint8)
    if tm.any():
        tdt = ndimage.distance_transform_edt(tm) * RES
        for k in range(1, 9):
            cs, _ = cv2.findContours(((tdt >= k * 1.22) & (tm > 0)).astype(np.uint8), cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)
            for c in cs:
                if len(c) * RES > 40:
                    ap = cv2.approxPolyDP(c, 0.6, True)
                    track_lines.append(poly_m(ap))

    # ---- landmark structures: hand-placed (manual.yaml) + sports gear derived from the pitches --------------
    structures = [dict(st) for st in manual.get('structures', []) or []] + bridge_spans + track_fence(manual.get('track_std') or {})
    # every entrance: steps + landing on the ground and a name plaque (on the wall above a south door, on a post
    # beside any other); grand entrances (manual) are drawn by their own painters
    cat_of_label = {l['id']: l['category'] for l in labels}
    for b in buildings:
        for d in b.get('doors', []):
            a = round(math.atan2(d['ny'], d['nx']), 3)
            teach = cat_of_label.get(d['label']) == 'teach'
            sign = d['text'].replace('幢', '座') if teach else d['text']
            if d.get('grand'):
                structures.append({'t': d['grand'], 'x': d['x'], 'y': d['y'], 'a': a, 'w': d['w'], 'text': d['text'], **({'d': d['r']} if d.get('r') else {})})
                continue
            structures.append({'t': 'entrance', 'x': d['x'], 'y': d['y'], 'a': a, 'w': d['w'], 'v': 1 if d.get('main') else 0})
            if d['ny'] > 0.9:
                # door top ≈ 0.8 storey (facade painter), plaque just above its canopy (a slanting wall would put
                # the board across the corner, under the next wall to the south: 用户 11-03 阶梯教室门牌重叠)
                structures.append({'t': 'plaque', 'x': d['x'], 'y': round(d['y'] + 0.05, 2), 'a': a, 'text': sign,
                                   'h': round(b['floorH'] * 0.94, 2), 'v': 0, 'w': d['w'], **({'k': 'teach'} if teach else {})})
            else:
                if teach:   # 实拍 教学楼统一西侧门头: the same maroon box over the door as on the south side
                    structures.append({'t': 'head_box', 'x': d['x'], 'y': d['y'], 'a': a, 'w': d['w'], 'h': round(b['floorH'], 2)})
                # post sign on the landing, to the side of the door: always the side nearer the camera (south), and
                # past the end of a door-head box, or the box (drawn in front) hides the board (用户 11-03 教学楼C座东门)
                side = d['w'] / 2 + (2.3 if teach else 0.9)
                tx, ty = -d['ny'], d['nx']
                if ty < 0 or (abs(ty) < 1e-6 and tx < 0):
                    tx, ty = -tx, -ty
                out = 1.6 + 2.2 * abs(d['nx'])                       # clear of an east / west wall's projection
                sx, sy = d['x'] + d['nx'] * out + tx * side, d['y'] + d['ny'] * out + ty * side
                structures.append({'t': 'plaque', 'x': round(sx, 2), 'y': round(sy, 2), 'a': a, 'text': sign, 'v': 1,
                                   **({'k': 'teach'} if teach else {})})
    # 第六批（用户：学吉大宿舍的细节——快递柜、垃圾桶、单车棚）：宿舍楼南 / 北门两侧沿墙一边快递柜、一边垃圾分类桶，
    # 再往外找一段空墙放一个单车棚（每栋一个）；只放在铺装上，不压路、不压已有的小品
    pave_ok = [C[k] for k in ('sidewalk', 'plaza', 'tile', 'concrete', 'path')]

    def ground_ok(x0, y0, x1, y1):
        i0, i1, j0, j1 = int(x0 / RES), int(math.ceil(x1 / RES)), int(y0 / RES), int(math.ceil(y1 / RES))
        if i0 < 0 or j0 < 0 or i1 > GW or j1 > GH:
            return False
        win = grid[j0:j1, i0:i1]
        return win.size > 0 and bool(np.isin(win, pave_ok).all())
    taken = []

    def free(box):
        if any(box[0] - 0.4 < pr['x'] < box[2] + 0.4 and box[1] - 0.4 < pr['y'] < box[3] + 0.4 for pr in props):
            return False
        return all(box[2] <= t[0] or box[0] >= t[2] or box[3] <= t[1] or box[1] >= t[3] for t in taken)
    amen = {}
    for b in buildings:
        if b.get('cat') != 'dorm':
            continue
        shed = False
        for d in b.get('doors', []):
            if abs(d['ny']) < 0.9:
                continue
            south = d['ny'] > 0
            back = d['y'] + (0.35 if south else -0.35)
            span = lambda depth: (back, back + depth) if south else (back - depth, back)
            for kind, w, depth, side in (('parcel_locker', 3.6, 0.6, 1), ('sort_bins', 2.9, 0.6, -1)):
                for extra in (1.8, 3.0, 4.5, 6.0):
                    cx = d['x'] + side * (d['w'] / 2 + extra + w / 2)
                    y0, y1 = span(depth)
                    box = (cx - w / 2, y0, cx + w / 2, y1)
                    if ground_ok(*box) and free(box):
                        structures.append({'t': kind, 'x': round(cx, 2), 'y': round(y1, 2), 'w': w})
                        taken.append(box)
                        amen[kind] = amen.get(kind, 0) + 1
                        break
            for side in (1, -1):
                for extra in (8, 11, 14, 18, 22):
                    if shed:
                        break
                    L = 9.0
                    cx = d['x'] + side * (d['w'] / 2 + extra + L / 2)
                    y0, y1 = span(2.4)
                    box = (cx - L / 2, y0, cx + L / 2, y1)
                    if ground_ok(*box) and free(box):
                        structures.append({'t': 'bike_shed', 'x': round(cx, 2), 'y': round(y1, 2), 'w': L})
                        taken.append(box)
                        amen['bike_shed'] = amen.get('bike_shed', 0) + 1
                        shed = True
    print('door amenities', amen)

    # ---- 第六批 · 方案书 §4.1：公告栏（内容在后台改）和自动售货机（交互点） --------------------------------------
    # 公告栏: on the paved ground near the busiest squares, the first free spot found spiralling out from the label
    lab = {l_['id']: l_ for l_ in labels}

    def spot_near(cx0, cy0, w, depth, r_max=24):
        for r_ in np.arange(0, r_max, 1.0):
            for k in range(max(1, int(r_ * 3))):
                a = 2 * math.pi * k / max(1, int(r_ * 3))
                cx, cy = cx0 + r_ * math.cos(a), cy0 + r_ * math.sin(a)
                box = (cx - w / 2 - 0.6, cy - depth - 0.4, cx + w / 2 + 0.6, cy + 1.6)   # room to stand in front
                if ground_ok(*box) and free(box):
                    return cx, cy, box
        return None
    for lid, dx, dy in (('plaza_center', 0, 12), ('plaza_club', 0, 0), ('plaza_library', -14, 0), ('canteen1', -18, 14),
                        ('jxl_c', -26, 8)):
        if lid not in lab:
            continue
        hit = spot_near(lab[lid]['x'] + dx, lab[lid]['y'] + dy, 2.4, 0.4)
        if hit:
            cx, cy, box = hit
            structures.append({'t': 'notice_board', 'x': round(cx, 2), 'y': round(cy, 2), 'w': 2.4})
            taken.append(box)
            amen['notice_board'] = amen.get('notice_board', 0) + 1
    # 自动售货机: against the wall beside a main door of the buildings people queue at
    for b in buildings:
        if b['id'] not in ('canteen1', 'canteen2', 'library', 'sx_a', 'gym', 'jxl_c', 'aux_west', 'aux_east', 'dorm_5', 'dorm_9', 'gyhlw'):
            continue
        placed = 0
        for d in b.get('doors', []):
            if placed or abs(d['ny']) < 0.9 or d.get('grand'):
                continue
            south = d['ny'] > 0
            back = d['y'] + (0.35 if south else -0.35)
            for side in (-1, 1):
                for extra in (1.2, 2.2, 3.5, 5.0):
                    cx = d['x'] + side * (d['w'] / 2 + extra + 0.5)
                    y0, y1 = (back, back + 0.8) if south else (back - 0.8, back)
                    box = (cx - 0.55, y0, cx + 0.55, y1)
                    if ground_ok(*box) and free(box):
                        structures.append({'t': 'vending', 'x': round(cx, 2), 'y': round(y1, 2), 'v': len(structures) % 3})
                        taken.append(box)
                        placed = 1
                        break
                if placed:
                    break
        amen['vending'] = amen.get('vending', 0) + placed
    print('boards / vending', {k: amen.get(k, 0) for k in ('notice_board', 'vending')})
    for pch in pitches:
        poly = np.array(pch['poly'], np.float32)
        if poly[:, 0].max() < 0 or poly[:, 0].min() > GW * RES or poly[:, 1].max() < 0 or poly[:, 1].min() > GH * RES:
            continue
        (cx, cy), (w_, h_), ang = cv2.minAreaRect(poly)
        a = math.radians(ang)
        ux, uy = math.cos(a), math.sin(a)
        if w_ < h_:                                     # long axis along u
            ux, uy, w_, h_ = -uy, ux, h_, w_
        hl, hw = w_ / 2, h_ / 2
        if pch['sport'] == 'basketball':
            L = min(14, hl - 0.6)
            if L < 3:
                continue
            for sgn in (-1, 1):                         # pole 1 m behind each baseline, board facing the court
                d = sgn * (L + 1.0)
                structures.append({'t': 'hoop', 'x': round(cx + ux * d, 2), 'y': round(cy + uy * d, 2),
                                   'a': round(math.atan2(-uy * sgn, -ux * sgn), 3)})
        elif pch['sport'] == 'soccer':
            L = hl - 1
            for sgn in (-1, 1):
                d = sgn * L
                structures.append({'t': 'goal', 'x': round(cx + ux * d, 2), 'y': round(cy + uy * d, 2),
                                   'a': round(math.atan2(-uy * sgn, -ux * sgn), 3), 'w': 7.32})
        elif pch['sport'] == 'tennis':
            Wd = min(5.485, hw - 0.5)
            structures.append({'t': 'net', 'x': round(cx, 2), 'y': round(cy, 2), 'a': round(math.atan2(uy, ux), 3), 'w': round(2 * Wd + 1, 2)})
    print('structures', dict(Counter(st['t'] for st in structures)))

    spawns = [{'id': s['id'], 'name': s['name'], 'x': round(g2m(*ll2g(*s['pos']))[0], 1),
               'y': round(g2m(*ll2g(*s['pos']))[1], 1)} for s in manual.get('spawns', [])]
    for s in spawns:
        if grid[int(s['y'] / RES), int(s['x'] / RES)] in blocked_ids:
            sys.exit(f"spawn {s['id']} lands on a blocked cell")

    # Explicit user-requested bikes survive map regeneration; preserve original bicycle indexes.
    for extra in manual.get('shared_bikes', []) or []:
        if grid[int(extra['y'] / RES), int(extra['x'] / RES)] in blocked_ids:
            sys.exit(f"shared bike lands on a blocked cell: {extra}")
        props.append({'t': 'bike', **extra})

    # ---- write ---------------------------------------------------------------------------------------------
    out_dir = P('apps', 'client', 'public', 'campus')
    os.makedirs(out_dir, exist_ok=True)
    blob = zlib.compress(grid.tobytes(), 9)
    open(os.path.join(out_dir, 'campus.bin'), 'wb').write(blob)
    meta = {
        'version': 2,
        'generated': time.strftime('%Y-%m-%d %H:%M:%S'),
        'grid': {'width': GW, 'height': GH, 'cell': RES, 'encoding': 'zlib-uint8'},
        'projection': {'type': 'equirect', 'bbox': [W, S, E, N], 'mPerDegLon': MX, 'mPerDegLat': MY},
        'sources': {'osm': os.path.basename(osm_path), 'cad': 'data/build/cad_segs_all.json'},
        'attribution': '地图数据 © OpenStreetMap 贡献者（ODbL 1.0）；校园平面图与 CAD 来自常州信息职业技术大学',
        'labels': labels, 'spawns': spawns, 'buildings': buildings, 'roads': road_lines,
        'crossings': crossings_out, 'pitches': pitches, 'tracks': tracks, 'parking': parkings,
        'trackLines': track_lines, 'props': props, 'structures': structures, 'paving': paving, 'stalls': stalls, 'belts': belts,
    }
    json.dump(meta, open(os.path.join(out_dir, 'campus.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

    lut = np.zeros((256, 3), np.uint8)
    for c in cls_json:
        col = c['color']
        lut[c['id']] = [int(col[5:7], 16), int(col[3:5], 16), int(col[1:3], 16)]
    prev = lut[grid].copy()
    for rl in road_lines:
        if rl['w'] >= 6:
            cv2.polylines(prev, [np.round(np.array(rl['pts']) / RES).astype(np.int32)], False, (60, 200, 230), 1)
    for c in crossings_out:
        cv2.circle(prev, (int(c['x'] / RES), int(c['y'] / RES)), 3, (255, 255, 255), -1)
    os.makedirs(P('data', 'build'), exist_ok=True)
    cv2.imwrite(P('data', 'build', 'preview.png'), prev)

    hist = {c['key']: round(float((grid == c['id']).sum()) * RES * RES) for c in cls_json}
    print(f'grid {GW}x{GH} @ {RES} m, bin {len(blob) / 1024:.0f} KB, json {os.path.getsize(os.path.join(out_dir, "campus.json")) / 1024:.0f} KB, '
          f'labels {len(labels)}, buildings {len(buildings)}, road lines {len(road_lines)}, crossings {len(crossings_out)}, '
          f'wall gaps {len(crossings)}, {time.time() - t0:.1f}s')
    print('area m2:', hist)


if __name__ == '__main__':
    main()
    import greenery                                   # planting plan (plants.json) from the world just written
    greenery.main()
