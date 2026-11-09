"""
Hand-curated road network (data/roadnet.yaml) → clean raster masks + vector markings.

The roads used to be a raster union of CAD kerbs, OSM ways and Amap lanes, redrawn from its skeleton: widths
wobbled, junctions grew blobs, and zebras landed at odd angles (用户 11-03: 路很乱). Now every carriageway is a
centre line with one fixed width:

  nodes:  id → [x, y]                         world metres (x east, y south)
  roads:  - {w, path: [id | [x, y] | [x, y, r], …], curve?, city?, name?}
          - {w, ellipse: [cx, cy, a, b], at: [id, …], city?, name?}     a roundabout
  medians: - {line: [[x, y], …], w}                   planted strip: no sidewalk band here

A path runs through nodes and way-points; it is cut into separate arms at every node it passes, so one entry
can describe a whole street. Straight paths may round a way-point with a kerb-like arc ([x, y, r]);
`curve: true` draws a centripetal Catmull-Rom spline through the points instead. Ellipse nodes are snapped
onto the ring. Junction kerbs are rounded with a fixed radius, sidewalks are an even band along every kerb,
and zebras sit on each arm just past the kerb return, square to the road.
"""
import math

import cv2
import numpy as np
from scipy import ndimage

KERB_R, CITY_KERB_R = 4.0, 7.0       # kerb return radius at junctions
SIDEWALK, CITY_SIDEWALK = 2.5, 4.0


def catmull(P, step=0.75):
    """Centripetal Catmull-Rom through P (open), sampled about every `step` m → (points, index of each P)."""
    P = [np.asarray(p, float) for p in P]
    ext = [2 * P[0] - P[1]] + P + [2 * P[-1] - P[-2]]
    out, idx = [], []
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        idx.append(len(out))
        t0 = 0.0
        t1 = t0 + max(np.linalg.norm(p1 - p0), 1e-3) ** 0.5
        t2 = t1 + max(np.linalg.norm(p2 - p1), 1e-3) ** 0.5
        t3 = t2 + max(np.linalg.norm(p3 - p2), 1e-3) ** 0.5
        n = max(2, int(np.linalg.norm(p2 - p1) / step))
        for t in np.linspace(t1, t2, n, endpoint=False):
            a1 = (t1 - t) / (t1 - t0) * p0 + (t - t0) / (t1 - t0) * p1
            a2 = (t2 - t) / (t2 - t1) * p1 + (t - t1) / (t2 - t1) * p2
            a3 = (t3 - t) / (t3 - t2) * p2 + (t - t2) / (t3 - t2) * p3
            b1 = (t2 - t) / (t2 - t0) * a1 + (t - t0) / (t2 - t0) * a2
            b2 = (t3 - t) / (t3 - t1) * a2 + (t - t1) / (t3 - t1) * a3
            out.append((t2 - t) / (t2 - t1) * b1 + (t - t1) / (t2 - t1) * b2)
    idx.append(len(out))
    out.append(P[-1])
    return np.array(out), idx


def filleted(P, radii, step=0.75):
    """Straight segments through P, each way-point with a radius rounded by a tangent arc → (points, index of each P)."""
    P = [np.asarray(p, float) for p in P]
    out, idx = [P[0]], [0]
    for i in range(1, len(P) - 1):
        r = radii[i]
        if not r:
            idx.append(len(out)); out.append(P[i])
            continue
        u1 = P[i] - P[i - 1]; u1 /= np.linalg.norm(u1)
        u2 = P[i + 1] - P[i]; u2 /= np.linalg.norm(u2)
        turn = math.acos(max(-1.0, min(1.0, float(u1 @ u2))))
        if turn < 1e-3:
            idx.append(len(out)); out.append(P[i])
            continue
        t = r * math.tan(turn / 2)
        a, b = P[i] - u1 * t, P[i] + u2 * t
        side = 1 if u1[0] * u2[1] - u1[1] * u2[0] > 0 else -1
        c = a + side * r * np.array([-u1[1], u1[0]])
        a0, a1 = math.atan2(a[1] - c[1], a[0] - c[0]), math.atan2(b[1] - c[1], b[0] - c[0])
        da = (a1 - a0 + math.pi) % (2 * math.pi) - math.pi
        n = max(2, int(abs(da) * r / step))
        arc = [c + r * np.array([math.cos(a0 + da * k / n), math.sin(a0 + da * k / n)]) for k in range(n + 1)]
        idx.append(len(out) + n // 2)
        out.extend(arc)
    idx.append(len(out)); out.append(P[-1])
    return np.array(out), idx


def ellipse_pt(e, ang):
    cx, cy, a, b = e
    return np.array([cx + a * math.cos(ang), cy + b * math.sin(ang)])


def ellipse_ang(e, p):
    cx, cy, a, b = e
    return math.atan2((p[1] - cy) / b, (p[0] - cx) / a)


def resolve(rn):
    """Road arms with sampled centre lines: [{'pts': (n, 2), 'w', 'city', 'a', 'b', 'name'}], cut at nodes."""
    nodes = {k: np.asarray(v, float) for k, v in (rn.get('nodes') or {}).items()}
    for r in rn.get('roads') or []:                         # ring nodes sit exactly on their ellipse
        if 'ellipse' in r:
            for n in r['at']:
                nodes[n] = ellipse_pt(r['ellipse'], ellipse_ang(r['ellipse'], nodes[n]))
    out = []
    for r in rn.get('roads') or []:
        base = {'w': float(r['w']), 'city': bool(r.get('city')), 'name': r.get('name', '')}
        if 'ellipse' in r:
            e = r['ellipse']
            angs = sorted((ellipse_ang(e, nodes[n]), n) for n in r['at'])
            for k, (a0, n0) in enumerate(angs):
                a1, n1 = angs[(k + 1) % len(angs)]
                if a1 <= a0:
                    a1 += 2 * math.pi
                m = max(3, int((a1 - a0) * max(e[2], e[3]) / 0.75))
                pts = np.array([ellipse_pt(e, a0 + (a1 - a0) * i / m) for i in range(m + 1)])
                pts[0], pts[-1] = nodes[n0], nodes[n1]
                out.append(dict(base, pts=pts, a=n0, b=n1))
            continue
        ids = r['path']
        P = [nodes[p] if isinstance(p, str) else np.asarray(p[:2], float) for p in ids]
        if r.get('curve'):
            pts, idx = catmull(P)
        else:
            pts, idx = filleted(P, [p[2] if isinstance(p, list) and len(p) > 2 else 0 for p in ids])
        cuts = [k for k, p in enumerate(ids) if isinstance(p, str)]
        if not cuts or cuts[0] != 0:
            cuts = [0] + cuts
        if cuts[-1] != len(ids) - 1:
            cuts.append(len(ids) - 1)
        for c0, c1 in zip(cuts, cuts[1:]):
            seg = pts[idx[c0]:idx[c1] + 1]
            if len(seg) < 2:
                continue
            a = ids[c0] if isinstance(ids[c0], str) else None
            b = ids[c1] if isinstance(ids[c1], str) else None
            out.append(dict(base, pts=seg, a=a, b=b))
    return nodes, out


def stroke(mask, pts, width, res, val=1):
    cv2.polylines(mask, [np.round(np.asarray(pts) / res * 16).astype(np.int32)], False, val,
                  max(1, round(width / res)), cv2.LINE_8, shift=4)


def at_dist(pts, d):
    """Point and unit direction `d` m along a polyline."""
    seg = np.hypot(*np.diff(pts, axis=0).T)
    cum = np.r_[0, np.cumsum(seg)]
    d = min(max(d, 0), cum[-1])
    i = int(np.clip(np.searchsorted(cum, d) - 1, 0, len(seg) - 1))
    u = (pts[i + 1] - pts[i]) / max(seg[i], 1e-6)
    return pts[i] + u * (d - cum[i]), u, cum[-1]


def render(rn, shape, res, water=None):
    """→ dict(road, city, side, lines, crossings, nodes, roads, arms)."""
    nodes, roads = resolve(rn)
    road = np.zeros(shape, np.uint8)
    city = np.zeros(shape, np.uint8)
    for r in roads:
        stroke(road, r['pts'], r['w'], res)
        if r['city']:
            stroke(city, r['pts'], r['w'], res)
    arms = {}
    for k, r in enumerate(roads):
        if r['a']:
            arms.setdefault(r['a'], []).append((k, 0))
        if r['b']:
            arms.setdefault(r['b'], []).append((k, 1))
    # kerb returns: close the carriageway with a disc of the kerb radius, but only round the junctions
    fill = np.zeros(shape, bool)
    for rad, sel in ((KERB_R, False), (CITY_KERB_R, True)):
        k = int(round(rad / res))
        disc = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * k + 1, 2 * k + 1))
        closed = cv2.morphologyEx(road, cv2.MORPH_CLOSE, disc) > 0
        near = np.zeros(shape, np.uint8)
        for n, al in arms.items():
            if len(al) < 2:
                continue
            if any(roads[i]['city'] for i, _ in al) != sel:
                continue
            wmax = max(roads[i]['w'] for i, _ in al)
            x, y = nodes[n]
            cv2.circle(near, (round(x / res * 16), round(y / res * 16)), round((wmax / 2 + 2.5 * rad) / res * 16), 1, -1,
                       cv2.LINE_8, shift=4)
        fill |= closed & (near > 0) & (road == 0)
    road = (road > 0) | fill
    city = (city > 0) | (fill & (cv2.dilate(city, np.ones((9, 9), np.uint8)) > 0))
    # sidewalks: an even band along every kerb (wider along city streets)
    d_out = ndimage.distance_transform_edt(~road) * res
    d_city = ndimage.distance_transform_edt(~city) * res
    side = ((d_out <= SIDEWALK) | (d_city <= CITY_SIDEWALK)) & ~road
    for m in rn.get('medians') or []:                        # planted strips between dual carriageways
        md = np.zeros(shape, np.uint8)
        stroke(md, m['line'], m['w'], res)
        side &= md == 0
    # zebras on every arm of a real junction (3+ arms), just past the kerb return, square to the road
    crossings, skips = [], {}
    for n, al in arms.items():
        if len(al) < 3:
            continue
        for i, end in al:
            r = roads[i]
            others = [roads[j]['w'] for j, e in al if (j, e) != (i, end)]
            rad = CITY_KERB_R if any(roads[j]['city'] for j, _ in al) else KERB_R
            d = max(others) / 2 + rad + 1.3
            skips[(i, end)] = d + 1.2
            if r['w'] < 6:
                continue
            pts = r['pts'] if end == 0 else r['pts'][::-1]
            p, u, total = at_dist(pts, d)
            if total < d + 10:
                continue
            if water is not None and water[min(shape[0] - 1, int(p[1] / res)), min(shape[1] - 1, int(p[0] / res))]:
                continue
            crossings.append({'x': round(float(p[0]), 2), 'y': round(float(p[1]), 2),
                              'a': round(math.atan2(u[1], u[0]), 3), 'w': r['w']})
    lines = []
    for i, r in enumerate(roads):
        P = r['pts']
        if len(P) > 2:
            P = cv2.approxPolyDP(np.round(P * 100).astype(np.int32).reshape(-1, 1, 2), 8, False).reshape(-1, 2) / 100
        lines.append({'pts': [[round(float(x), 2), round(float(y), 2)] for x, y in P], 'w': r['w'], 'campus': not r['city'],
                      'ends': [round(skips.get((i, 0), 0), 1), round(skips.get((i, 1), 0), 1)]})
    return {'road': road, 'city': city, 'side': side, 'lines': lines, 'crossings': crossings, 'nodes': nodes,
            'roads': roads, 'arms': arms}
