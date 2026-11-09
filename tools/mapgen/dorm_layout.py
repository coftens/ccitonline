"""Numbered student dorms (1–6, 8–12号公寓): the owner's sketch docs/宿舍内部草图.pdf, applied to every slab.

The sketch is drawn for a dorm whose door faces south: one long corridor, toilets / stairs on the far (north) side,
the entrance hall on the near side. A north-facing dorm is the same plan turned upside down. The stair bumps traced
on the footprints sit at ~13 % / ~67 % of the length on 10–12号 (as drawn) and mirrored on 1–3号, so those slabs
are mirrored west–east too. 1F and 2F are special, 3F–7F identical. Each dorm room (门朝走廊): seen from its door,
on the left a bunk then two desks, on the right two bunks then a desk — three 上下床 and three desks.

10/11/12号 and 1/2/3号 are drawn outdoors as one merged sprite with 西辅楼 / 东辅楼; inside they are separate
buildings (用户 11-06: 没有连体楼，东、西辅楼内部不是连在一起的). Each plan keeps its own id (dorm_11 …) and names the
sprite it lifts in `host`. The auxiliary buildings have no interior.
"""
from copy import deepcopy
import math

from shapely.geometry import Polygon, box
from shapely.ops import unary_union


FLOORS = 7
CORR_W = 2.4
STAIR_W = 4.2
LAND_D = 1.9
ROOM_W = 3.6
# m a bunk's sprite stands up north of its footprint: its 17 px end face (apps/client/src/art/interior.ts bunk)
BUNK_UP = 1.15
KEYS = ('outline', 'wings', 'regions', 'rooms', 'stairs', 'open', 'halls', 'doors', 'regionsExact', 'furnishings')
# The sketch's stair centres as fractions of the length, from its west end (3F: 11.6 % / 65 %, 1F–2F: 17 % / 67 %).
SKETCH_STAIRS = (0.15, 0.665)

# id: (sprite building, slab core box, mirrored west–east, stair centres x from the footprint's stair bumps)
DORMS = {
    'dorm_1': ('dorm_1', (780.25, 609.25, 858.75, 627.25), True, (806.0, 847.75)),
    'dorm_2': ('dorm_1', (787.75, 565.75, 848.25, 583.75), True, None),
    'dorm_3': ('dorm_1', (780.25, 522.75, 858.75, 541.25), True, (806.25, 847.75)),
    'dorm_4': ('dorm_4', None, False, None),
    'dorm_5': ('dorm_5', None, False, None),
    'dorm_6': ('dorm_6', None, False, None),
    'dorm_8': ('dorm_8', None, False, None),
    'dorm_9': ('dorm_9', None, False, (479.75, 506.25)),
    'dorm_10': ('dorm_10', (372.25, 608.25, 450.75, 627.25), False, (382.75, 424.75)),
    'dorm_11': ('dorm_10', (382.75, 564.5, 443.25, 583.75), False, None),
    'dorm_12': ('dorm_10', (372.25, 521.75, 450.75, 541.25), False, (382.75, 424.75)),
}

# authored furniture footprints (packages/shared/src/interior.ts ITEM_SIZE)
SIZE = {'bunk': (0.9, 2.0), 'dorm_desk': (0.6, 1.2), 'washer': (0.7, 0.7), 'boiler': (1.0, 0.7), 'tv': (1.4, 0.4),
        'sofa': (1.8, 0.75), 'coffee_table': (1.0, 0.6), 'shower': (1.2, 1.2), 'bench': (1.6, 0.45),
        'office_desk': (1.4, 0.7), 'cabinet': (0.9, 0.45), 'washbasin': (1.6, 0.5), 'dispenser': (0.45, 0.4),
        'firebox': (0.75, 0.22), 'bin': (0.5, 0.35), 'noticeboard': (1.8, 0.2), 'plant': (0.5, 0.5),
        'stool': (0.45, 0.45)}


def _rings(shape):
    polygons = list(shape.geoms) if shape.geom_type == 'MultiPolygon' else [shape]
    out = []
    for polygon in polygons:
        out.append({'pts': [[round(x, 3), round(y, 3)] for x, y in list(polygon.exterior.coords)[:-1]], 'hole': False})
        out += [{'pts': [[round(x, 3), round(y, 3)] for x, y in list(r.coords)[:-1]], 'hole': True} for r in polygon.interiors]
    return out


def _footprint(building):
    shape = Polygon(building['rings'][0]['pts'])
    for ring in building['rings'][1:]:
        shape = shape.difference(Polygon(ring['pts'])) if ring['hole'] else shape.union(Polygon(ring['pts']))
    return shape.buffer(0)


def build_dorm(bid, building, name):
    host, core, mirror, bumps = DORMS[bid]
    door = next(d for d in building['doors'] if d.get('label') == bid)
    ring = _footprint(building)
    if core is None:
        core = ring.bounds
    X0, Y0, X1, Y1 = core
    L = X1 - X0
    south = door['ny'] > 0          # the sketch as drawn: door south, far row north
    # the entrance step out to the door line (1–3号 have a 1.5 m porch)
    hall_x0, hall_x1 = door['x'] - 3.5, door['x'] + 3.5
    porch = box(door['x'] - 4.25, door['y'], door['x'] + 4.25, Y1) if south and door['y'] > Y1 + .1 else \
        box(door['x'] - 4.25, Y0, door['x'] + 4.25, door['y']) if not south and door['y'] < Y0 - .1 else None
    slab = ring.intersection(unary_union([box(*core)] + ([porch] if porch is not None else []))).buffer(0)
    if slab.geom_type == 'MultiPolygon':
        slab = max(slab.geoms, key=lambda g: g.area)
    slab = slab.simplify(0.05)
    minx, miny, maxx, maxy = slab.bounds
    bounds = dict(x0=math.floor(minx) - 1, y0=math.floor(miny) - 1,
                  w=math.ceil(maxx) - math.floor(minx) + 2, h=math.ceil(maxy) - math.floor(miny) + 2)

    # rows: v across the slab, the corridor in the middle
    # partitions on the 0.25 m collision grid: a wall is then exactly one cell, on the higher region id's side
    snap = lambda v: round(v * 4) / 4
    mid = (Y0 + Y1) / 2
    c0, c1 = snap(mid - CORR_W / 2), snap(mid + CORR_W / 2)
    far = (Y0, c0) if south else (c1, Y1)          # toilets and stairs
    near = (c1, Y1) if south else (Y0, c0)         # the entrance side
    far_wall = c0 if south else c1                 # the far row's corridor wall
    near_wall = c1 if south else c0

    # sketch position s (0 = the sketch's west end) → world x
    X = (lambda s: X1 - s) if mirror else (lambda s: X0 + s)
    def span(s0, s1):
        a, b = snap(X(s0)), snap(X(s1))
        return min(a, b), max(a, b)
    S = lambda x: X1 - x if mirror else x - X0
    stair_s = sorted(S(x) for x in bumps) if bumps else [f * L for f in SKETCH_STAIRS]
    door_s = S(door['x'])
    # the hall (and the 值班室 on its east side in the sketch) along s
    hall_s0, hall_s1 = door_s - 3.5, door_s + 3.5
    duty_s1 = hall_s1 + 2.4

    plan_base = {'name': name, 'floors': FLOORS, 'host': host, **bounds, 'outline': _rings(slab),
                 'wings': [[0, 0, 0, bounds['x0'], bounds['y0'], bounds['x0'] + bounds['w'], bounds['y0'] + bounds['h']]],
                 'regionsExact': True}

    upper = ring.intersection(box(*core)).buffer(0)
    if upper.geom_type == 'MultiPolygon':
        upper = max(upper.geoms, key=lambda g: g.area)
    upper = upper.simplify(0.05)

    def floor_plan(f):
        plan = {**deepcopy(plan_base), 'regions': [], 'rooms': [], 'stairs': [], 'open': [], 'halls': [], 'doors': []}
        if f > 0:
            plan['outline'] = _rings(upper)
        rooms_meta = []   # (rid, rect, door side 'N'/'S', kind of furniture)
        next_id = [1]

        def opening(rect):
            plan['open'].append([0, *[round(v, 3) for v in rect]])

        def add(kind, s0, s1, row, title, typ, furn=None, door_at=None):
            x0, x1 = span(s0, s1)
            y0, y1 = row
            rect = [round(x0, 3), round(y0, 3), round(x1, 3), round(y1, 3)]
            region = box(*rect).intersection(slab)
            if region.is_empty or region.area < .5:
                return None
            rid = next_id[0]
            next_id[0] += 1
            plan['regions'].append({'id': rid, 'k': kind, 'w': 0, 'r': rect})
            c = region.representative_point()
            plan['rooms'].append({'id': rid, 'x': round(c.x, 3), 'y': round(c.y, 3), 'area': round(region.area, 1),
                                  'f': [[typ, title] for _ in range(FLOORS)]})
            on_corr = row in (far, near)
            if on_corr:
                wall = far_wall if row == far else near_wall
                dx = (x0 + x1) / 2 if door_at is None else door_at
                opening([dx - .55, wall - .65, dx + .55, wall + .65])
            rooms_meta.append((rid, rect, ('S' if row[1] <= c0 + 1e-6 else 'N'), furn))
            return rid

        def stair(s_c):
            x0, x1 = s_c - STAIR_W / 2, s_c + STAIR_W / 2
            wx0, wx1 = span(x0, x1)
            y0, y1 = far
            rid = 100 + len(plan['stairs']) + 1
            rect = [round(wx0, 3), round(y0, 3), round(wx1, 3), round(y1, 3)]
            plan['regions'].append({'id': rid, 'k': 'stairs', 'w': 0, 'r': rect})
            plan['rooms'].append({'id': rid, 'x': round((wx0 + wx1) / 2, 3), 'y': round((y0 + y1) / 2, 3),
                                  'area': round((wx1 - wx0) * (y1 - y0), 1), 'f': [['stairs', '楼梯间'] for _ in range(FLOORS)]})
            if south:     # flights run north, away from the corridor
                land = [wx0, far_wall - LAND_D, wx1, far_wall]
                fy0, fy1, d = y0 + .3, far_wall - LAND_D, [0, -1]
            else:
                land = [wx0, far_wall, wx1, far_wall + LAND_D]
                fy0, fy1, d = far_wall + LAND_D, y1 - .3, [0, 1]
            up = [wx0 + .25, fy0, wx0 + .25 + 1.7, fy1]
            down = [wx1 - .25 - 1.7, fy0, wx1 - .25, fy1]
            plan['stairs'].append({'id': rid, 'w': 0, 'd': d, 'land': [round(v, 3) for v in land],
                                   'up': [round(v, 3) for v in up], 'down': [round(v, 3) for v in down]})
            opening([wx0 + .3, far_wall - .65, wx1 - .3, far_wall + .65])

        # ---- far row: toilet | stair | … | stair | … | toilet (1F: … 辅导员办公室 电视房 | stair | toilet 淋浴室)
        s1, s2 = stair_s
        a0, a1 = s1 - STAIR_W / 2, s1 + STAIR_W / 2
        b0, b1 = s2 - STAIR_W / 2, s2 + STAIR_W / 2
        add('toilet', 0, a0, far, '卫生间', 'toilet')
        stair(s1)
        stair(s2)
        numbers = []
        def dorm_rooms(s0, s1, row):
            # never narrower than 3.5 m: two bunk rows and a 1.1 m aisle
            n = int((s1 - s0) / 3.5 + 1e-6)
            for k in range(n):
                rid = add('room', s0 + (s1 - s0) * k / n, s0 + (s1 - s0) * (k + 1) / n, row, '', 'dorm', 'dorm')
                if rid:
                    numbers.append(rid)
        if f == 0:
            dorm_rooms(a1, b0 - 10.8, far)
            add('room', b0 - 10.8, b0 - 5.4, far, '辅导员办公室', 'office')
            add('room', b0 - 5.4, b0, far, '电视房', 'meeting', 'tv')
            add('toilet', b1, b1 + 6, far, '卫生间', 'toilet')
            add('room', b1 + 6, L, far, '淋浴室', 'toilet', 'shower')
        else:
            dorm_rooms(a1, b0, far)
            dorm_rooms(b0 + STAIR_W, L - 6, far)
            add('toilet', L - 6, L, far, '卫生间', 'toilet')

        # ---- near row
        if f == 0:
            # west of the hall: dorm rooms, the 活动室 beside the hall
            dorm_rooms(0, hall_s0 - 7.5, near)
            add('room', max(0, hall_s0 - 7.5), hall_s0, near, '活动室', 'meeting')
            # the 值班室 stands in the hall, beside the way in; its window looks onto the hall
            x0, x1 = span(hall_s1, duty_s1)
            y0, y1 = near
            rid = next_id[0]; next_id[0] += 1
            rect = [round(x0, 3), round(y0, 3), round(x1, 3), round(y1, 3)]
            plan['regions'].append({'id': rid, 'k': 'room', 'w': 0, 'r': rect})
            region = box(*rect).intersection(slab)
            c = region.representative_point()
            plan['rooms'].append({'id': rid, 'x': round(c.x, 3), 'y': round(c.y, 3), 'area': round(region.area, 1),
                                  'f': [['office', '值班室'] for _ in range(FLOORS)]})
            hx = x0 if not mirror else x1          # its door faces the hall
            opening([hx - .65, (y0 + y1) / 2 - .55, hx + .65, (y0 + y1) / 2 + .55])
            rooms_meta.append((rid, rect, 'hall', 'duty'))
            s = duty_s1
            for title, typ, furn, w in [('值班室宿舍', 'dorm', 'duty_bed', 3.6), ('休息室', 'office', 'lounge', 3.6),
                                        ('开水房', 'storage', 'boiler', 3.3), ('洗衣房', 'storage', 'washer', 3.6),
                                        ('弱电间', 'storage', None, 3.0)]:
                if s + w > L + .01:
                    break
                add('room', s, s + w, near, title, typ, furn)
                s += w
            dorm_rooms(s, L, near)
            # the entrance hall itself is corridor floor (regionsExact: whatever no room claims)
        elif f == 1:
            # the open bay over the entrance (gray in the sketch): corridor floor out to the windows
            dorm_rooms(0, door_s - 5.4, near)
            dorm_rooms(door_s + 5.4, L, near)
        else:
            dorm_rooms(0, L, near)

        # room numbers: floor + two digits, far row then near row, along the sketch's west → east
        for k, rid in enumerate(numbers, 1):
            room = next(r for r in plan['rooms'] if r['id'] == rid)
            room['f'] = [['dorm', f'{g + 1}{k:02d}'] for g in range(FLOORS)]

        corr = next_id[0] + 200
        plan['regions'].append({'id': corr, 'k': 'corr', 'w': 0,
                                'r': [bounds['x0'], bounds['y0'], bounds['x0'] + bounds['w'], bounds['y0'] + bounds['h']]})
        plan['rooms'].append({'id': corr, 'x': round(X(L * .3), 3), 'y': round(mid, 3), 'area': 0,
                              'f': [['corridor', '走廊'] for _ in range(FLOORS)]})
        if f == 0:
            plan['doors'] = [{**{k: v for k, v in d.items() if k in ('x', 'y', 'nx', 'ny', 'w', 'name')},
                              'label': bid, 'ix': round(d['x'] - d['nx'] * 1.6, 3), 'iy': round(d['y'] - d['ny'] * 1.6, 3)}
                             for d in building['doors'] if d.get('label') == bid]
        plan['furnishings'] = _furnish(plan, rooms_meta, f, slab, corr, (c0, c1), mirror, far_wall, near_wall, stair_s, X, L, door_s, south)
        return plan

    plans = [floor_plan(f) for f in range(3)]
    ground = plans[0]
    ground['levels'] = [{**{k: deepcopy(p[k]) for k in KEYS}, 'from': a, 'to': b}
                        for p, a, b in [(plans[1], 1, 1), (plans[2], 2, FLOORS - 1)]]
    for level in ground['levels']:
        for g in level['furnishings']:
            g['from'], g['to'] = level['from'], level['to']
    ground['_unreached'] = 'verify using check-entrances'
    return ground


def _furnish(plan, rooms_meta, f, slab, corr, corridor, mirror, far_wall, near_wall, stair_s, X, L, door_s, south):
    """Authored furniture: dorm rooms per the sketch, the 1F service rooms, a few corridor fixtures."""
    groups = []
    ok_shapes = {}
    for rg in plan['regions']:
        if rg['k'] != 'corr':
            ok_shapes[rg['id']] = box(*rg['r']).intersection(slab).buffer(-.26)

    for rid, rect, side, furn in rooms_meta:
        if furn is None:
            continue
        items = []
        x0, y0, x1, y1 = rect
        # an end room under a recessed corner of the outline is shallower: furnish its full-width depth
        from shapely.geometry import LineString
        for x in (x0 + .05, x1 - .05):
            cut = LineString([(x, y0), (x, y1)]).intersection(slab)
            if not cut.is_empty:
                y0, y1 = max(y0, cut.bounds[1]), min(y1, cut.bounds[3])
        inner = ok_shapes[rid]

        def put(t, x, y, v=0):
            w, d = SIZE[t]
            if not inner.covers(box(x - w / 2, y - d / 2, x + w / 2, y + d / 2)):
                return False
            # a bunk's drawn top may rest on the north wall, never past it (a recessed corner's outline included)
            if t == 'bunk' and not inner.buffer(.26 + .25, join_style=2).covers(box(x - w / 2, y - d / 2 - BUNK_UP + .09, x + w / 2, y)):
                return False
            if any(abs(o['x'] - x) < (w + SIZE[o['t']][0]) / 2 + .02 and abs(o['y'] - y) < (d + SIZE[o['t']][1]) / 2 + .02 for o in items):
                return False
            items.append({'t': t, 'x': round(x, 3), 'y': round(y, 3), 'v': v})
            return True

        # the door wall (on the corridor) and the window wall; t = metres in from the door wall to an item's middle
        if side == 'hall':
            side = 'N' if south else 'S'
        door_y = y1 if side == 'S' else y0
        inward = -1 if side == 'S' else 1
        depth = y1 - y0
        Y = lambda t: door_y + inward * t
        cx = (x0 + x1) / 2
        seed = rid * 7 + f
        M = .27                              # clear of the 0.25 m wall cells; leaves a 1.16 m aisle in 3.5 m
        if furn in ('dorm', 'duty_bed'):
            # seen from the door, the left hand is west when walking in north (side 'S'), east walking in south
            left_x, right_x = (x0, x1) if side == 'S' else (x1, x0)
            sgn = 1 if side == 'S' else -1
            bw, bd = SIZE['bunk']
            dw, dd = SIZE['dorm_desk']
            lx, rx = left_x + sgn * (M + bw / 2), right_x - sgn * (M + bw / 2)
            ldx, rdx = left_x + sgn * (M + dw / 2), right_x - sgn * (M + dw / 2)
            win = depth - .45                   # t of the window wall's clear face (the outer wall band is thicker)
            # A bunk's sprite stands BUNK_UP north of its footprint (its end face, where the lower bunk shows). So
            # where the door wall is the north wall the beds keep off it, or they poke into the corridor (用户 11-06:
            # 床穿模), and two beds end to end keep as much of that between them as the room allows, or the south
            # one hides the north one's lower bunk. A shallow room closes the gaps up rather than lose a bed.
            first = BUNK_UP - .2 if side == 'N' else M    # its top edge within the wall band, never past it
            if furn == 'duty_bed':
                put('bunk', lx, Y(first + bd / 2), seed)
                put('dorm_desk', rdx, Y(win - dd / 2), seed)
            else:
                # left: a bunk by the door, two desks to the window; right: two bunks from the door, a desk at the
                # window — in a shallow end room (under a recessed corner) the third desk goes in the aisle
                def lay(f0, gap, aisle):
                    del items[:]
                    return (put('bunk', lx, Y(f0 + bd / 2), seed) + put('bunk', rx, Y(f0 + bd / 2), seed + 1)
                            + put('bunk', rx, Y(f0 + bd * 1.5 + gap), seed + 2)
                            + put('dorm_desk', ldx, Y(win - dd * 1.5 - .05), seed)
                            + put('dorm_desk', ldx, Y(win - dd / 2), seed + 1)
                            + put('dorm_desk', (lx + rx) / 2 if aisle else rdx, Y(win - dd / 2), seed + 2)) == 6
                any(lay(f0, gap, aisle) for aisle in (False, True) for f0 in (first, M)
                    for gap in (BUNK_UP, .9, .7, .6, .4, .1))
        elif furn == 'duty':
            put('office_desk', cx, Y(1.4))
            put('cabinet', cx, Y(depth - .6))
            put('stool', cx, Y(2.1))
        elif furn == 'tv':
            # the set on the south wall (beside the door when that is the door wall), sofas facing it
            south_y = y1
            tvx = x0 + M + .7 if side == 'S' else cx
            put('tv', tvx, south_y - M - .2)
            for k in range(3):
                put('sofa', cx, y0 + M + .6 + k * 1.4 if side == 'S' else y1 - 2.1 - k * 1.4, k)
        elif furn == 'lounge':
            put('sofa', cx, Y(depth - 1.0))
            put('coffee_table', cx, Y(depth - 2.2))
            put('dispenser', x1 - .6, Y(1.6))
        elif furn == 'boiler':
            for k, t in enumerate((depth - .75, depth - 1.9)):
                put('boiler', cx, Y(t), k)
            put('dispenser', x0 + .6, Y(1.6))
            put('bin', x1 - .6, Y(1.6))
        elif furn == 'washer':
            for k in range(9):
                t = 1.6 + k * .85
                put('washer', x0 + M + .35, Y(t), k)
                put('washer', x1 - M - .35, Y(t), k + 1)
        elif furn == 'shower':
            # cubicles along the window wall, a bench and basins towards the door
            n = 0
            for k in range(12):
                n += put('shower', x0 + M + .6 + k * 1.3, Y(depth - M - .6), k)
            put('bench', cx - 2.2, Y(depth / 2 - .4))
            put('bench', cx + 2.2, Y(depth / 2 - .4))
            put('washbasin', x0 + M + 1.2, Y(1.4))
            put('washbasin', x1 - M - 1.2, Y(1.4))
        if items:
            groups.append({'from': f, 'to': f, 'rooms': [rid], 'items': items})

    # corridor fixtures: a fire hose cabinet by each stair, dispensers and bins, a notice board at the hall
    c0, c1 = corridor
    citems = []
    corr_ok = slab.buffer(-.3)
    claimed = unary_union([box(*rg['r']) for rg in plan['regions'] if rg['k'] != 'corr'])
    free = corr_ok.difference(claimed.buffer(.25))

    def cput(t, x, y, v=0):
        w, d = SIZE[t]
        b = box(x - w / 2, y - d / 2, x + w / 2, y + d / 2)
        # never in front of a doorway (rooms, stairs, the 值班室's window)
        if any(b.intersects(box(o[1] - .7, o[2] - 1.4, o[3] + .7, o[4] + 1.4)) for o in plan['open']):
            return
        if free.covers(b) and not any(abs(o['x'] - x) < 1.6 and abs(o['y'] - y) < 1 for o in citems):
            citems.append({'t': t, 'x': round(x, 3), 'y': round(y, 3), 'v': v})
    near_side = c1 - .25 - .11 if south else c0 + .25 + .11
    far_side = c0 + .25 + .11 if south else c1 - .25 - .11
    for s in stair_s:
        for ds in (-3.2, 3.2):
            cput('firebox', X(s + ds), near_side)
    for k, s in enumerate(range(6, int(L) - 4, 9)):
        t = ('dispenser', 'bin')[k % 2]
        d = SIZE[t][1] / 2
        cput(t, X(s + 1.2), (c0 + .3 + d) if k % 2 == 0 else (c1 - .3 - d), k)
    if citems:
        groups.append({'from': f, 'to': f, 'rooms': [corr], 'items': citems})
    return groups


def draw_preview(plan, root):
    """A quick look at each floor kind: regions, doorways, stairs and the authored furniture."""
    from pathlib import Path
    import cv2
    import numpy as np
    out = Path(root) / 'data' / 'build' / 'interiors'
    out.mkdir(parents=True, exist_ok=True)
    s = 12
    levels = [(0, plan)] + [(lv['from'], lv) for lv in plan.get('levels', [])]
    for f, lv in levels:
        W, H = int(plan['w'] * s), int(plan['h'] * s)
        img = np.full((H, W, 3), 255, np.uint8)
        P = lambda x, y: (int((x - plan['x0']) * s), int((y - plan['y0']) * s))
        for ring in lv['outline']:
            cv2.polylines(img, [np.array([P(*p) for p in ring['pts']], np.int32)], True, (0, 0, 0), 2)
        colours = {'room': (210, 230, 250), 'toilet': (240, 220, 160), 'stairs': (120, 120, 230)}
        for rg in lv['regions']:
            if rg['k'] == 'corr':
                continue
            x0, y0, x1, y1 = rg['r']
            cv2.rectangle(img, P(x0, y0), P(x1, y1), colours.get(rg['k'], (200, 200, 200)), -1)
            cv2.rectangle(img, P(x0, y0), P(x1, y1), (90, 90, 90), 1)
        for o in lv['open']:
            cv2.rectangle(img, P(o[1], o[2]), P(o[3], o[4]), (60, 180, 60), -1)
        for st in lv['stairs']:
            for k, c in (('up', (80, 170, 90)), ('down', (60, 140, 230))):
                r = st[k]
                cv2.rectangle(img, P(r[0], r[1]), P(r[2], r[3]), c, 1)
        for g in lv.get('furnishings', []):
            for it in g['items']:
                w, d = SIZE[it['t']]
                cv2.rectangle(img, P(it['x'] - w / 2, it['y'] - d / 2), P(it['x'] + w / 2, it['y'] + d / 2),
                              (40, 90, 160) if it['t'] == 'bunk' else (30, 140, 200), -1)
        for d in lv.get('doors', []):
            cv2.circle(img, P(d['x'], d['y']), 6, (0, 0, 255), -1)
        name = f"{plan['name']}-{f + 1}F.png"
        cv2.imencode('.png', img)[1].tofile(str(out / name))
