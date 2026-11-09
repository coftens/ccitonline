"""Building entrances: where each campus building's doors are, for the facade painter, the entrance steps,
the name plaques (门牌) and the NPC routes.

Sources, best first:
  1. architecture.yaml  buildings.<id>.doors: [{at: [x, y], side?, name?, w?, grand?, r?, n?}]   (world metres, snapped
     to the wall; side = E/SE/S/…/NE only considers walls facing that way (the 2022 plan's door marks are a few metres
     off, so "the west wall near here" is the robust reading); axis = [dx, dy] intersects the end wall along a corridor
     from an interior anchor instead of snapping to the nearest wall; n = [nx, ny] overrides the outward normal)
  2. CAD door symbols (copy A, layer 新建筑): blocks with a door-leaf arc, width from the insert scale; only those
     within 1 m of the final footprint's outer wall count (buildings rebuilt since the CAD simply get none)
  3. a guess: the stretch of wall with the most paving in front of it, south side preferred
"""
import json, math
import numpy as np
from shapely.geometry import LineString, Point, Polygon

DOOR_LEAF_MM = (450, 1300)      # one door leaf (arc radius × insert scale)
SNAP_M = 1.0                    # a CAD door this close to the outer wall is an exterior door
MERGE_M = 4.0                   # door symbols closer than this along the wall are one entrance
MAX_DOORS = 4
MIN_GAP_M = 8.0                 # between two kept entrances
NAMED_CATS = {'admin', 'teach', 'lab', 'library', 'dorm', 'dining', 'sport', 'shop', 'service'}


def _xf(p, ins, base):
    sx, sy = ins.get('xScale', 1), ins.get('yScale', 1)
    x, y = (p[0] - base[0]) * sx, (p[1] - base[1]) * sy
    c, s = math.cos(ins.get('rotation', 0)), math.sin(ins.get('rotation', 0))
    return ins['insertionPoint']['x'] + x * c - y * s, ins['insertionPoint']['y'] + x * s + y * c


def cad_doors(db_path, to_m):
    """Door symbols → [(x, y, width_m)] in world metres. to_m maps CAD mm (copy A) to world metres."""
    db = json.load(open(db_path, encoding='utf-8'))
    blocks = {b['name']: b for b in db['tables']['BLOCK_RECORD']['entries']}
    out = []
    for e in db['entities']:
        if e['type'] != 'INSERT' or e.get('layer') != '新建筑' or e['insertionPoint']['x'] >= 900000:
            continue
        b = blocks.get(e['name'])
        if not b:
            continue
        ents = b.get('entities', [])
        arcs = [x for x in ents if x['type'] == 'ARC']
        if not arcs or len(arcs) > 4 or len(ents) > 14:
            continue
        sc = abs(e.get('xScale', 1))
        leaf = max(a['radius'] for a in arcs) * sc
        if not DOOR_LEAF_MM[0] <= leaf <= DOOR_LEAF_MM[1]:
            continue
        base = (b.get('basePoint') or {'x': 0, 'y': 0})
        base = (base['x'], base['y'])
        pts = []
        for x in ents:
            if x['type'] == 'LINE':
                pts += [(x['startPoint']['x'], x['startPoint']['y']), (x['endPoint']['x'], x['endPoint']['y'])]
            elif x['type'] == 'ARC':
                c, r = x['center'], x['radius']
                pts += [(c['x'] - r, c['y']), (c['x'] + r, c['y']), (c['x'], c['y'] - r), (c['x'], c['y'] + r)]
        if not pts:
            continue
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        width = (max(xs) - min(xs)) * sc / 1000
        cx, cy = _xf(((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2), e, base)
        x, y = to_m(cx, cy)
        out.append((x, y, max(0.8, min(width, 4.0))))
    return out


def _side(nx, ny):
    a = math.degrees(math.atan2(ny, nx)) % 360            # y points south
    return '东' if a < 45 or a >= 315 else '南' if a < 135 else '西' if a < 225 else '北'


def _snap(poly, x, y):
    """Nearest point on the outer wall and the outward unit normal there."""
    ext = poly.exterior
    t = ext.project(Point(x, y))
    p = ext.interpolate(t)
    a, b = ext.interpolate(max(0, t - 0.6)), ext.interpolate(min(ext.length, t + 0.6))
    dx, dy = b.x - a.x, b.y - a.y
    L = math.hypot(dx, dy) or 1
    nx, ny = dy / L, -dx / L
    if poly.contains(Point(p.x + nx * 0.4, p.y + ny * 0.4)):
        nx, ny = -nx, -ny
    return p.x, p.y, nx, ny, t


SIDES = {'E': 0, 'SE': 45, 'S': 90, 'SW': 135, 'W': 180, 'NW': 225, 'N': 270, 'NE': 315}   # degrees, y points south


def _snap_side(poly, x, y, side):
    """Nearest point to (x, y) on a wall whose outward normal is within 60° of `side`."""
    a = math.radians(SIDES[side])
    wx, wy = math.cos(a), math.sin(a)
    pts = list(poly.exterior.coords)
    best = None
    for (ax, ay), (bx, by) in zip(pts, pts[1:]):
        dx, dy = bx - ax, by - ay
        L = math.hypot(dx, dy)
        if L < 0.3:
            continue
        nx, ny = dy / L, -dx / L
        mx, my = (ax + bx) / 2, (ay + by) / 2
        if poly.contains(Point(mx + nx * 0.3, my + ny * 0.3)):
            nx, ny = -nx, -ny
        if nx * wx + ny * wy < 0.5:
            continue
        t = max(0.0, min(1.0, ((x - ax) * dx + (y - ay) * dy) / (L * L)))
        t = max(0.4 / L, min(1 - 0.4 / L, t)) if L > 1 else 0.5        # keep off the corners
        px, py = ax + dx * t, ay + dy * t
        d = math.hypot(px - x, py - y)
        if best is None or d < best[0]:
            best = (d, px, py, nx, ny)
    if not best:
        return _snap(poly, x, y)
    _, px, py, nx, ny = best
    return px, py, nx, ny, poly.exterior.project(Point(px, py))


def _snap_axis(poly, x, y, axis):
    """Intersect the corridor centreline with its end wall, including a recessed entrance.

    The anchor is inside the wing. Unlike nearest-wall snapping this cannot jump to the
    neighbouring side wall or the corner of an entrance recess.
    """
    length = math.hypot(*axis)
    if length < 1e-6 or not poly.covers(Point(x, y)):
        raise ValueError(f'entrance axis must start inside its footprint: {(x, y)}')
    dx, dy = axis[0] / length, axis[1] / length
    span = math.hypot(poly.bounds[2] - poly.bounds[0], poly.bounds[3] - poly.bounds[1]) + 1
    hits = poly.exterior.intersection(LineString([(x, y), (x + dx * span, y + dy * span)]))
    points = list(hits.geoms) if hasattr(hits, 'geoms') else [hits]
    points = [p for p in points if p.geom_type == 'Point' and not p.is_empty]
    if not points:
        raise ValueError(f'entrance axis misses its outer wall: {(x, y)}')
    p = min(points, key=lambda p: p.distance(Point(x, y)))
    return _snap(poly, p.x, p.y)


def find_doors(buildings, labels, grid, res, walk_ids, paved_ids, arch, cads):
    """Adds b['doors'] = [{x, y, nx, ny, w, name, label, text, main, grand?}] (x, y on the wall) to campus buildings.
    A footprint can hold several named buildings (教学楼 A–E share one): each wall point belongs to the nearest
    of its labels, and every label gets its own entrances on its stretch of wall."""
    H, W = grid.shape
    lab_by_id = {l['id']: l for l in labels}

    def cls(x, y):
        gx, gy = int(x / res), int(y / res)
        return grid[gy, gx] if 0 <= gx < W and 0 <= gy < H else 0

    def approach(x, y, nx, ny):
        """Paving in front of a wall point: fraction of samples 1.5–8 m out (and ±2 m sideways) that are paved;
        0 when a fence, wall or another building stands within 6 m straight out (nobody builds a door there)."""
        for d in (1.5, 2.5, 3.5, 4.5, 6):
            if cls(x + nx * d, y + ny * d) not in walk_ids:
                return 0.0
        n = hit = 0
        for d in (1.5, 3, 4.5, 6, 8):
            for s in (-2, 0, 2):
                px, py = x + nx * d - ny * s, y + ny * d + nx * s
                n += 1
                hit += cls(px, py) in paved_ids
        return hit / n

    cad_arr = np.array(cads) if cads else np.zeros((0, 3))
    stats = {'manual': 0, 'cad': 0, 'guess': 0, 'none': 0}
    for b in buildings:
        b['doors'] = []
        ids = b.pop('_ids', None) or [b['id']]
        labs = [lab_by_id[i] for i in ids if i in lab_by_id and lab_by_id[i]['category'] in NAMED_CATS]
        if b['cat'] not in NAMED_CATS or not labs or b.get('style') in ('stand', 'fence'):
            continue
        # under a roof-edge canopy (教学楼) the doors open at the column line, where the steps and the door head are
        src = b['canopy']['rings'] if (b.get('canopy') or {}).get('roof') else b['rings']
        outer = next((r for r in src if not r['hole']), None)
        if not outer or len(outer['pts']) < 3:
            continue
        poly = Polygon(outer['pts']).buffer(0)
        if poly.geom_type == 'MultiPolygon':
            poly = max(poly.geoms, key=lambda g: g.area)
        ext = poly.exterior

        def owner(x, y):
            return min(labs, key=lambda l: (l['x'] - x) ** 2 + (l['y'] - y) ** 2)['id']
        x0, y0, x1, y1 = poly.bounds
        sel = cad_arr[(cad_arr[:, 0] > x0 - 2) & (cad_arr[:, 0] < x1 + 2) & (cad_arr[:, 1] > y0 - 2) & (cad_arr[:, 1] < y1 + 2)] \
            if len(cad_arr) else []
        cad_cand = []
        for x, y, w in sel:
            if ext.distance(Point(x, y)) > SNAP_M:
                continue
            sx, sy, nx, ny, t = _snap(poly, x, y)
            if cls(sx + nx * 1.5, sy + ny * 1.5) not in walk_ids:
                continue
            cad_cand.append({'x': sx, 'y': sy, 'nx': nx, 'ny': ny, 't': t, 'w': float(w), 'label': owner(sx, sy)})
        for lab in labs:
            found = []
            spec = (arch.get('buildings', {}) or {}).get(lab['id'], {}) or {}
            # Explicit [] is intentional (the 文博楼 label denotes the connecting corridor,
            # not another entrance); do not invent a CAD/guessed door for it.
            if 'doors' in spec and not spec['doors']:
                continue
            if spec.get('doors'):
                for d in spec['doors']:
                    if d.get('axis'):
                        x, y, nx, ny, t = _snap_axis(poly, *d['at'], d['axis'])
                    else:
                        x, y, nx, ny, t = _snap_side(poly, *d['at'], d['side']) if d.get('side') else _snap(poly, *d['at'])
                    if d.get('n'):
                        L = math.hypot(*d['n'])
                        nx, ny = d['n'][0] / L, d['n'][1] / L
                    found.append({'x': x, 'y': y, 'nx': nx, 'ny': ny, 't': t, 'w': d.get('w', 3.0), 'name': d.get('name'),
                                  'grand': d.get('grand'), 'r': d.get('r'), 'main': bool(d.get('main'))})
                stats['manual'] += 1
            else:
                # merge leaves / double doors along the wall into entrances
                cand = sorted((c for c in cad_cand if c['label'] == lab['id']), key=lambda c: c['t'])
                groups = []
                for c in cand:
                    if groups and c['t'] - groups[-1][-1]['t'] < MERGE_M:
                        groups[-1].append(c)
                    else:
                        groups.append([c])
                for g in groups:
                    t0, t1 = g[0]['t'] - g[0]['w'] / 2, g[-1]['t'] + g[-1]['w'] / 2
                    x, y, nx, ny, t = _snap(poly, *ext.interpolate((t0 + t1) / 2).coords[0])
                    found.append({'x': x, 'y': y, 'nx': nx, 'ny': ny, 't': t, 'w': max(1.6, t1 - t0), 'score': approach(x, y, nx, ny)})
                # keep the entrances people use: paved approach, wide, spaced out
                found.sort(key=lambda d: -(d['score'] * 2 + min(d['w'], 4) / 4))
                kept = []
                for d in found:
                    if d['score'] < 0.25:
                        continue
                    if all(math.hypot(d['x'] - k['x'], d['y'] - k['y']) >= MIN_GAP_M for k in kept):
                        kept.append(d)
                    if len(kept) >= MAX_DOORS:
                        break
                found = kept
                if found:
                    stats['cad'] += 1
            if not found:
                # guess: wall points every metre on this label's stretch, scored by paving in front,
                # south-facing and close-to-the-label first
                best, bs = None, -1
                for k in range(int(ext.length)):
                    x, y, nx, ny, t = _snap(poly, *ext.interpolate(k + 0.5).coords[0])
                    if owner(x, y) != lab['id'] or cls(x + nx * 1.5, y + ny * 1.5) not in walk_ids:
                        continue
                    s = approach(x, y, nx, ny) + (0.35 if ny > 0.7 else 0.1 if ny > -0.3 else 0) \
                        - 0.004 * math.hypot(x - lab['x'], y - lab['y'])
                    if s > bs:
                        best, bs = (x, y, nx, ny, t), s
                if best:
                    x, y, nx, ny, t = best
                    found = [{'x': x, 'y': y, 'nx': nx, 'ny': ny, 't': t, 'w': 3.0}]
                    stats['guess'] += 1
            if not found:
                stats['none'] += 1
                continue
            if not any(d.get('main') for d in found):
                max(found, key=lambda d: d['w'] + d.get('score', 0))['main'] = True
            sides = {}
            for d in found:
                sides.setdefault(_side(d['nx'], d['ny']), []).append(d)
            for side, ds in sides.items():
                ds.sort(key=lambda d: -d['w'])
                for i, d in enumerate(ds):
                    if not d.get('name'):
                        d['name'] = f'{side}门' if i == 0 else f'{side}侧门'
            for d in sorted(found, key=lambda d: not d.get('main')):
                d.update(label=lab['id'], text=lab['name'])
                b['doors'].append({k: (round(v, 2) if isinstance(v, float) else v) for k, v in d.items()
                                   if k not in ('t', 'score') and v is not None})
    print('doors:', stats, 'total', sum(len(b['doors']) for b in buildings))
