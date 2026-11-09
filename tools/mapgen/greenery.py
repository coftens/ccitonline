"""Planting plan (第六批 5.2): writes apps/client/public/campus/plants.json from the built world + manual.yaml `greenery`.

User requirements first (docs/任务-第六批.md §5.2):
  1. dorm green belts (campus.json `belts`, cut by build_world): a clipped hedge along the kerb, camphor / osmanthus
     / crape myrtle in the belt, flowering shrubs between them
  2. 梧桐 (London plane) on both sides of 北环 either side of the north gate: greenery.rows with kind wutong
  3. dense groves round the Amap POIs named …林 (校友林, 林内小憩点): greenery.groves
  4. a tulip field north of the library: greenery.tulips
then free planting:
  - an avenue of ginkgo down the 中轴 panels and tree arrays on the library plaza (greenery.plaza_trees)
  - street trees on the grass verge of every campus road, one species per road
  - weeping willows along the river banks
  - clumps of trees and shrubs on the bigger lawns
第七批 #7 (用户: 绿化接着做，好多草地现在还是空的), on whatever lawn is still bare after that:
  - lawn edges: runs of shrubs, ornamental grass and flower borders a metre in from the path, with gaps to walk through
  - tree groups (3–5 of one species, shrubs in front) — but the middle of every big lawn stays open
  - ground decor painted into the grass (rocks, pebbles, clover, wildflower drifts): campus.json `decor`
Every spot is checked against the ground (grass, with clearance from paths, roads, buildings), props, structures,
door walks and the other plants.
"""
import json, math, os, sys, zlib
import numpy as np
import yaml
from scipy import ndimage

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
P = lambda *a: os.path.join(ROOT, *a)

# trunk clearance (m) from anything that isn't lawn, and the spacing to other plants, per kind
CLEAR = {'wutong': 2.2, 'camphor': 2.0, 'ginkgo': 1.6, 'cherry': 1.6, 'metasequoia': 1.4, 'osmanthus': 1.2, 'cedar': 2.4,
         'magnolia': 1.8, 'crape': 1.0, 'maple': 1.2, 'cypress': 0.9, 'willow': 1.6, 'palm': 1.0, 'bamboo': 1.6,
         'boxwood': 0.7, 'privet': 0.7, 'photinia': 0.8, 'azalea': 0.7, 'rose': 0.6, 'hedge': 0.5, 'hedge_red': 0.5,
         'flowerbed': 0.8, 'tulips': 0.2, 'ginkgo_pit': 0, 'camphor_pit': 0, 'grass_clump': 0.5, 'border': 0.7}
SPACE = {'wutong': 7.0, 'camphor': 6.0, 'ginkgo': 4.5, 'cherry': 5.0, 'metasequoia': 3.5, 'osmanthus': 3.5, 'cedar': 6.5,
         'magnolia': 5.0, 'crape': 3.0, 'maple': 3.6, 'cypress': 2.2, 'willow': 6.0, 'palm': 3.0, 'bamboo': 3.0,
         'boxwood': 1.6, 'privet': 1.6, 'photinia': 1.8, 'azalea': 1.6, 'rose': 1.4, 'hedge': 0.0, 'hedge_red': 0.0,
         'flowerbed': 3.2, 'tulips': 0.0, 'ginkgo_pit': 4.5, 'camphor_pit': 6.0, 'grass_clump': 1.2, 'border': 3.2}
SHRUBS = {'boxwood', 'privet', 'photinia', 'azalea', 'rose', 'hedge', 'hedge_red', 'flowerbed', 'tulips', 'grass_clump', 'border'}


def rnd(*k):
    h = 2166136261
    for v in k:
        h = (h ^ (int(round(v * 100)) & 0xffffffff)) * 16777619 & 0xffffffff
    return h / 2 ** 32


class Planter:
    def __init__(self, meta, grid, res):
        self.m, self.g, self.res = meta, grid, res
        self.H, self.W = grid.shape
        ids = {c['key']: c['id'] for c in json.load(open(P('packages', 'shared', 'classes.json'), encoding='utf-8'))['classes']}
        self.ids = ids
        grass = grid == ids['grass']
        self.grass = grass
        # metres from the nearest non-grass cell, and from the nearest building / road (crowns must not sit on a roof)
        self.d_lawn = ndimage.distance_transform_edt(grass) * res
        hard = np.isin(grid, [ids['building'], ids['outer_building'], ids['asphalt'], ids['parking'], ids['water'], ids['wall']])
        self.d_hard = ndimage.distance_transform_edt(~hard) * res
        self.d_bld = ndimage.distance_transform_edt(~np.isin(grid, [ids['building'], ids['outer_building']])) * res
        self.water = grid == ids['water']
        self.plants = []
        self.decor = []                      # ground decor painted into the grass: {t, x, y, v}
        self.cell = {}                       # 4 m spatial hash of plants
        self.block = []                      # (x, y, r) no-plant discs: props, structures, door walks
        for p in meta.get('props', []):
            r = {'car': 3.0, 'bench': 1.4, 'bike': 1.0, 'lamp': 1.2, 'bin': 0.8}.get(p['t'], 1.0)
            self.block.append((p['x'], p['y'] - 0.5, r))
        for s in meta.get('structures', []):
            r = max(1.5, (s.get('w') or 2) / 2 + 1.0, (s.get('d') or 0) / 2 + 1.0)
            if s['t'] in ('fence', 'colonnade', 'sunken_plaza', 'bridge_rail'):
                continue                     # long / huge: handled by the ground test
            self.block.append((s['x'], s['y'] - 1, min(r, 12)))
        for b in meta.get('buildings', []):
            for d in b.get('doors', []) or []:
                for k in range(0, 9, 2):     # the walk straight out of each door
                    self.block.append((d['x'] + d['nx'] * k, d['y'] + d['ny'] * k, d['w'] / 2 + 1.5))
        for c in meta.get('crossings', []):
            self.block.append((c['x'], c['y'], c['w'] / 2 + 2.5))
        self.bhash = {}
        for i, (x, y, r) in enumerate(self.block):
            for gx in range(int((x - r) // 8), int((x + r) // 8) + 1):
                for gy in range(int((y - r) // 8), int((y + r) // 8) + 1):
                    self.bhash.setdefault((gx, gy), []).append(i)

    def at(self, arr, x, y):
        gx, gy = int(x / self.res), int(y / self.res)
        if not (0 <= gx < self.W and 0 <= gy < self.H):
            return None
        return arr[gy, gx]

    def blocked(self, x, y, pad=0.0):
        for i in self.bhash.get((int(x // 8), int(y // 8)), []):
            bx, by, r = self.block[i]
            if (x - bx) ** 2 + (y - by) ** 2 < (r + pad) ** 2:
                return True
        return False

    def near_plant(self, x, y, d):
        if d <= 0:
            return False
        for gx in range(int((x - d) // 4), int((x + d) // 4) + 1):
            for gy in range(int((y - d) // 4), int((y + d) // 4) + 1):
                for (px, py, k) in self.cell.get((gx, gy), []):
                    dd = max(d, SPACE[k] * 0.5 if k not in SHRUBS else 0)
                    if (x - px) ** 2 + (y - py) ** 2 < dd * dd:
                        return True
        return False

    def ok(self, kind, x, y, on=('grass',), clear=None, space=None, bld=None, hard=None):
        if any(a <= x <= c and b <= y <= d for a, b, c, d in KEEP_CLEAR):
            return False
        cls = self.at(self.g, x, y)
        if cls is None or cls not in [self.ids[k] for k in on]:
            return False
        c = CLEAR[kind] if clear is None else clear
        if 'grass' in on and len(on) == 1 and self.at(self.d_lawn, x, y) < c:
            return False
        if self.at(self.d_hard, x, y) < (hard if hard is not None else c if bld is None else bld):
            return False
        if kind not in SHRUBS and self.at(self.d_bld, x, y) < (bld if bld is not None else 2.5):
            return False
        if self.blocked(x, y):
            return False
        if self.near_plant(x, y, SPACE[kind] if space is None else space):
            return False
        return True

    def add(self, kind, x, y):
        self.plants.append({'t': kind, 'x': round(float(x), 2), 'y': round(float(y), 2)})
        self.cell.setdefault((int(x // 4), int(y // 4)), []).append((x, y, kind))

    def try_add(self, kind, x, y, **kw):
        if self.ok(kind, x, y, **kw):
            self.add(kind, x, y)
            return True
        return False


# manual.yaml greenery.keep_clear: [x0, y0, x1, y1] where nothing is planted (招牌、门牌前面不挡)
KEEP_CLEAR = []


def plant_dist(pl, res):
    """Metres from every grid cell to the nearest plant."""
    occ = np.zeros((pl.H, pl.W), bool)
    for p in pl.plants:
        gx, gy = int(p['x'] / res), int(p['y'] / res)
        if 0 <= gx < pl.W and 0 <= gy < pl.H:
            occ[gy, gx] = True
    return ndimage.distance_transform_edt(~occ) * res


def bare_report(pl, res, far=8.0):
    """How much lawn (m2) lies farther than `far` m from any plant, and its share of all lawn."""
    d = plant_dist(pl, res)
    lawn = pl.grass & (pl.d_lawn >= 1.0)
    bare = lawn & (d > far)
    return {'lawn_m2': int(lawn.sum() * res * res), 'bare_m2': int(bare.sum() * res * res),
            'bare_share': round(float(bare.sum()) / max(1, int(lawn.sum())), 3)}


def fill_bare(pl, cfg, count, res):
    """第七批 #7: plant the lawns that are still bare (see the module docstring)."""
    print('bare before', bare_report(pl, res))
    lab, n = ndimage.label(pl.grass)
    idx = np.arange(1, n + 1)
    sizes = ndimage.sum(pl.grass, lab, idx) * res * res
    deep = ndimage.maximum(pl.d_lawn, lab, idx)
    # the open middle of every big lawn: no trees or shrubs there (ground flowers only)
    core = np.zeros_like(pl.grass)
    for k in range(n):
        if sizes[k] >= 1500 and deep[k] >= 9:
            core |= (lab == k + 1) & (pl.d_lawn >= deep[k] * 0.62)
    mixes = cfg.get('lawn_mix', ['camphor', 'cherry', 'magnolia', 'osmanthus', 'maple', 'cedar', 'ginkgo', 'crape', 'palm', 'bamboo'])
    EDGE = ['boxwood', 'privet', 'azalea', 'photinia', 'border', 'grass_clump', 'rose', 'grass_clump']

    def in_core(x, y):
        return bool(pl.at(core, x, y))

    # 9. lawn edges: a metre in from the path, in runs (each 9 m cell either planted or left open to walk through)
    ys, xs = np.nonzero(pl.grass & (pl.d_lawn >= 0.95) & (pl.d_lawn <= 1.3))
    order = sorted(range(len(xs)), key=lambda i: rnd(xs[i], ys[i], 91))
    for i in order:
        x, y = (xs[i] + 0.5) * res, (ys[i] + 0.5) * res
        cx, cy = int(x // 9), int(y // 9)
        if rnd(cx, cy, 92) > 0.4:
            continue
        lab_i = pl.at(lab, x, y)
        if not lab_i or sizes[lab_i - 1] < 120:
            continue
        kind = EDGE[int(rnd(cx, cy, 93) * len(EDGE)) % len(EDGE)]
        sp = {'border': 3.6, 'grass_clump': 2.2}.get(kind, 2.3)
        if pl.try_add(kind, x, y + (0.5 if kind == 'border' else 0.3), clear=0.6, space=sp, hard=0.9):
            count('edge ' + kind, 1)

    # 10. tree groups where the lawn is still bare: 3-5 of one species, shrubs in front, never in an open middle
    dist = plant_dist(pl, res)
    ys, xs = np.nonzero(pl.grass & (pl.d_lawn >= 3.5) & (dist > 9.0) & ~core)
    order = sorted(range(len(xs)), key=lambda i: rnd(xs[i], ys[i], 94))
    for i in order:
        x, y = (xs[i] + 0.5) * res, (ys[i] + 0.5) * res
        if pl.near_plant(x, y, 8.0) or in_core(x, y):
            continue
        kind = mixes[int(rnd(int(x // 45), int(y // 45), 95) * len(mixes)) % len(mixes)]
        k = 3 + int(rnd(x, y, 96) * 3)
        got = 0
        for j in range(k * 4):
            if got >= k:
                break
            a = rnd(x, y, j, 97) * 6.283
            r = 0 if j == 0 else 2.5 + rnd(x, y, j, 98) * 3.5
            px, py = x + math.cos(a) * r, y + math.sin(a) * r * 0.8
            if in_core(px, py):
                continue
            if pl.try_add(kind, px, py, space=max(3.0, SPACE[kind] * 0.62), clear=2.0):
                got += 1
        if got:
            count('group ' + kind, got)
            for j in range(3):
                a = 0.6 + rnd(x, y, j, 99) * 1.9            # the south (front) side
                px, py = x + math.cos(a) * 5.2, y + math.sin(a) * 3.6
                if not in_core(px, py) and pl.try_add(['azalea', 'boxwood', 'photinia', 'grass_clump'][(j + got) % 4], px, py, space=1.7, clear=1.0):
                    count('group shrub', 1)

    # 11. ground decor painted into the grass: denser where it is still bare, a few flowers in the open middles
    dist = plant_dist(pl, res)
    ys, xs = np.nonzero(pl.grass & (pl.d_lawn >= 1.2))
    taken = set()
    for i in range(len(xs)):
        x, y = (xs[i] + 0.5) * res, (ys[i] + 0.5) * res
        bare = pl.at(dist, x, y) > 5.0
        if rnd(x, y, 101) > (0.03 if bare else 0.008):
            continue
        key = (int(x // 3), int(y // 3))
        if key in taken or pl.blocked(x, y):
            continue
        taken.add(key)
        r = rnd(x, y, 102)
        if in_core(x, y):
            t = 'drift' if r < 0.7 else 'clover'
        elif pl.at(dist, x, y) < 3.5:
            t = 'rock' if r < 0.35 else 'stones' if r < 0.65 else 'clover'      # at the foot of the plantings
        else:
            t = 'drift' if r < 0.45 else 'clover' if r < 0.7 else 'stones' if r < 0.88 else 'rock'
        pl.decor.append({'t': t, 'x': round(float(x), 2), 'y': round(float(y), 2), 'v': int(rnd(x, y, 103) * 8)})
        count('decor ' + t, 1)


def main():
    meta = json.load(open(P('apps', 'client', 'public', 'campus', 'campus.json'), encoding='utf-8'))
    res = meta['grid']['cell']
    grid = np.frombuffer(zlib.decompress(open(P('apps', 'client', 'public', 'campus', 'campus.bin'), 'rb').read()), np.uint8)
    grid = grid.reshape(meta['grid']['height'], meta['grid']['width'])
    cfg = (yaml.safe_load(open(P('data', 'manual.yaml'), encoding='utf-8')) or {}).get('greenery') or {}
    KEEP_CLEAR[:] = cfg.get('keep_clear') or []
    pl = Planter(meta, grid, res)
    stats = {}

    def count(tag, n):
        stats[tag] = stats.get(tag, 0) + n

    # 1. dorm belts: hedge along the kerb, trees down the middle, shrubs between
    for k, bl in enumerate(meta.get('belts', [])):
        y_in, y_out, sg = bl['y_in'], bl['y_out'], bl['side']
        width = abs(y_out - y_in)
        if width < 1.6:
            continue
        # hedge: its sprite stands on its south edge and is 0.8 m deep
        hy = y_out - 0.25 if sg > 0 else y_out + 1.05
        x = bl['x0'] + 0.2
        while x + 3 <= bl['x1'] + 0.05:
            if not pl.blocked(x + 1.5, hy - 0.4):
                pl.add('hedge_red' if (k % 3 == 1) else 'hedge', x + 1.5, hy)
                count('belt hedge', 1)
            x += 3.0
        ty = (y_in + y_out) / 2 + (0.6 if sg > 0 else 0.4) - (0.6 if sg > 0 else 0)
        trees = ['camphor', 'osmanthus', 'crape', 'osmanthus'] if k % 2 == 0 else ['osmanthus', 'cherry', 'osmanthus', 'camphor']
        x, i = bl['x0'] + 2.5, 0
        while x <= bl['x1'] - 2.0:
            kind = trees[i % len(trees)]
            if not pl.blocked(x, ty) and not pl.near_plant(x, ty, 3.0):
                pl.add(kind, x, ty); count('belt tree', 1)
            sx = x + 3.0
            if sx < bl['x1'] - 1 and width > 2.4 and not pl.blocked(sx, ty):
                pl.add(['azalea', 'photinia', 'boxwood', 'rose'][(i + k) % 4], sx, ty + 0.2); count('belt shrub', 1)
            x += 6.0; i += 1

    # 2. 北环梧桐 and other configured rows (every `every` m along a line, both sides if `both`)
    for row in cfg.get('rows', []):
        (ax, ay), (bx, by) = row['from'], row['to']
        L = math.hypot(bx - ax, by - ay)
        n = int(L // row.get('every', 8))
        for i in range(n + 1):
            t = i / max(1, n)
            x, y = ax + (bx - ax) * t, ay + (by - ay) * t
            if pl.try_add(row['kind'], x, y, clear=row.get('clear', 1.0), space=row.get('every', 8) * 0.6, bld=row.get('bld', 2.0)):
                count(row.get('name', 'row'), 1)

    # 3. groves round the …林 POIs: Poisson-disc sampling inside the polygon, mixed species
    for gv in cfg.get('groves', []):
        poly = np.array(gv['poly'], float)
        x0, y0 = poly.min(0); x1, y1 = poly.max(0)
        from matplotlib.path import Path
        path = Path(poly)
        mix = gv['mix']
        tries = int((x1 - x0) * (y1 - y0) / 4)
        for i in range(tries):
            x, y = x0 + rnd(i, 1, x0) * (x1 - x0), y0 + rnd(i, 2, y0) * (y1 - y0)
            if not path.contains_point((x, y)):
                continue
            kind = mix[int(rnd(i, 3, x1) * len(mix)) % len(mix)]
            if pl.try_add(kind, x, y, space=gv.get('space', SPACE[kind] * 0.7), clear=gv.get('clear', None)):
                count(gv['name'], 1)
        for i in range(tries // 2):                         # an understorey of shrubs
            x, y = x0 + rnd(i, 4, x0) * (x1 - x0), y0 + rnd(i, 5, y0) * (y1 - y0)
            if path.contains_point((x, y)):
                if pl.try_add(['azalea', 'boxwood', 'photinia'][i % 3], x, y, space=2.2):
                    count(gv['name'] + ' shrubs', 1)

    # 4. tulip field(s): patches of tulips on every 4 × 2.5 m of lawn inside the regions
    for tf in cfg.get('tulips', []):
        cx, cy, r = tf['ring']
        (x0, y0), (x1, y1) = tf['rect']
        y = y0 + 2.6
        while y <= y1:
            x = x0 + 2.2
            while x <= x1 - 2.0:
                if math.hypot(x - cx, y - 1.25 - cy) < r and all(
                        pl.at(pl.g, x + dx, y - dy) == pl.ids['grass'] and pl.at(pl.d_lawn, x + dx, y - dy) >= 0.6
                        for dx in (-2.0, 0, 2.0) for dy in (0.2, 1.25, 2.4)):
                    pl.add('tulips', x, y); count('tulips', 1)
                x += 4.0
            y += 2.5

    # 5. trees on the plazas: the 中轴 avenue and arrays on the library square (panel centres of the paving grid)
    for pt in cfg.get('plaza_trees', []):
        xs = np.arange(pt['x'][0], pt['x'][1] + 0.01, pt['x'][2])
        ys = np.arange(pt['y'][0], pt['y'][1] + 0.01, pt['y'][2])
        for x in xs:
            for y in ys:
                if pl.try_add(pt['kind'] + '_pit', float(x), float(y), on=('plaza',), clear=0, space=3.0, bld=3.0):
                    count(pt['name'], 1)

    # 6. street trees on the grass verge of the campus roads, one species per road
    street = cfg.get('street', ['camphor', 'ginkgo', 'camphor', 'metasequoia', 'camphor', 'cherry'])
    for k, rl in enumerate(meta['roads']):
        if not rl['campus'] or rl['w'] < 6:
            continue
        kind = street[k % len(street)]
        pts = np.array(rl['pts'], float)
        seg = np.hypot(*np.diff(pts, axis=0).T)
        cum = np.r_[0, np.cumsum(seg)]
        off = rl['w'] / 2 + 2.5 + 1.3
        t = 4.0 + (k % 3) * 2
        while t < cum[-1] - 4:
            i = int(np.clip(np.searchsorted(cum, t) - 1, 0, len(seg) - 1))
            u = (pts[i + 1] - pts[i]) / max(seg[i], 1e-6)
            q = pts[i] + u * (t - cum[i])
            for side in (1, -1):
                x, y = q[0] - u[1] * off * side, q[1] + u[0] * off * side
                if pl.try_add(kind, x, y, clear=0.9, space=6.5, bld=3.0):
                    count('street ' + kind, 1)
            t += 8.0

    # 7. weeping willows along the river banks
    ys, xs = np.nonzero(pl.water & (ndimage.binary_dilation(~pl.water, iterations=2)))
    order = np.argsort(xs)
    for j in order[::7]:
        x, y = (xs[j] + 0.5) * res, (ys[j] + 0.5) * res
        # step 2.5 m out of the water onto the bank
        for (dx, dy) in ((0, 2.5), (0, -2.5), (2.5, 0), (-2.5, 0), (0, 3.5), (0, -3.5)):
            if pl.try_add('willow', x + dx, y + dy, clear=0.8, space=11.0, bld=4.0, hard=1.5):
                count('willow', 1)
                break

    # 8. clumps on the bigger lawns: a tree with a ring of shrubs, species by area
    lab, n = ndimage.label(pl.grass)
    sizes = ndimage.sum(pl.grass, lab, range(1, n + 1)) * res * res
    mixes = cfg.get('lawn_mix', ['camphor', 'cherry', 'magnolia', 'osmanthus', 'maple', 'cedar', 'ginkgo', 'crape', 'palm', 'bamboo'])
    for i in range(60000):
        x, y = rnd(i, 7) * pl.W * res, rnd(i, 8) * pl.H * res
        l = pl.at(lab, x, y)
        if not l or sizes[l - 1] < 400 or pl.at(pl.d_lawn, x, y) < 4.0:
            continue
        kind = mixes[int(rnd(int(x // 60), int(y // 60), 9) * len(mixes)) % len(mixes)]
        if pl.try_add(kind, x, y, space=max(9.0, SPACE[kind] * 1.4), clear=3.0):
            count('lawn ' + kind, 1)
            for a in range(3):
                ang = rnd(i, a, 11) * 6.28
                pl.try_add(['boxwood', 'azalea', 'photinia', 'privet'][(i + a) % 4], x + math.cos(ang) * 2.6, y + 1.2 + math.sin(ang) * 1.4, space=1.6, clear=1.0)

    fill_bare(pl, cfg, count, res)

    pl.plants.sort(key=lambda p: (p['y'], p['x']))
    out = P('apps', 'client', 'public', 'campus', 'plants.json')
    json.dump({'version': 1, 'plants': pl.plants}, open(out, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    # ground decor goes into the world meta: the ground painter draws it into the grass
    meta['decor'] = pl.decor
    json.dump(meta, open(P('apps', 'client', 'public', 'campus', 'campus.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    from collections import Counter
    print('plants', len(pl.plants), dict(Counter(p['t'] for p in pl.plants)))
    print('by rule', stats)
    print('decor', len(pl.decor), dict(Counter(d['t'] for d in pl.decor)))
    print('bare after', bare_report(pl, res))


if __name__ == '__main__':
    main()
