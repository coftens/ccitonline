"""Industrial Internet Building: measured 2F/3F/4F/10F evacuation plans.

Coordinates are registered to the existing game slab, not survey dimensions.
See docs/工业互联网大楼室内.md for the measured/derived floor distinction.
This module owns only gyhlw; it never regenerates the outdoor campus pack.
"""
from copy import deepcopy
import math
from pathlib import Path

from shapely.geometry import Polygon, box
from shapely.ops import unary_union


SLAB = box(134.5, 229, 222, 254)
KEYS = ('outline', 'wings', 'regions', 'rooms', 'stairs', 'open', 'halls', 'doors', 'regionsExact', 'furnishings')
FLOORS = 11


def _rings(shape):
    polygons = list(shape.geoms) if shape.geom_type == 'MultiPolygon' else [shape]
    result = []
    for polygon in polygons:
        result.append({'pts': [[round(x, 3), round(y, 3)] for x, y in list(polygon.exterior.coords)[:-1]], 'hole': False})
        result += [{'pts': [[round(x, 3), round(y, 3)] for x, y in list(ring.coords)[:-1]], 'hole': True} for ring in polygon.interiors]
    return result


def _annex():
    # The 2F sign draws this short platform. It does not identify the long blue-roof hall.
    shapes = [box(127.5, 254, 192, 265.6)]
    for cx, cy, radius in [(143.4, 263.17, 4), (176.18, 263.08, 3.95)]:
        arc = [(cx + radius * math.cos(a * math.pi / 32), cy + radius * math.sin(a * math.pi / 32)) for a in range(65)]
        shapes.append(Polygon(arc))
    return unary_union(shapes)


def _facilities(plan, geometry_floor):
    """Use the owner's floor programme; only 1010 has an individually confirmed layout."""
    occupied = [room for room in plan['rooms'] if room['f'][0][0] == 'meeting']
    for room in occupied:
        for floor in range(FLOORS):
            typ = 'computer' if 1 <= floor <= 6 else 'classroom' if floor == 8 else 'office'
            use = {'computer': '机房教室', 'classroom': '实训空教室', 'office': '办公室'}[typ]
            room['f'][floor] = [typ, use]
        if geometry_floor == 9 and room['id'] == 32:
            room['f'][9] = ['office', '1010 办公室']

    region_by_id = {region['id']: region for region in plan['regions']}
    room_ids = [room['id'] for room in occupied]
    shell = unary_union([Polygon(ring['pts']) for ring in plan['outline'] if not ring['hole']])
    for ring in plan['outline']:
        if ring['hole']:
            shell = shell.difference(Polygon(ring['pts']))
    # Authoring uses the same first-match region priority as the shared collision code.
    claimed = Polygon()
    available = {}
    for region in plan['regions']:
        if region['k'] == 'corr':
            continue
        shape = box(*region['r']).intersection(shell).difference(claimed)
        available[region['id']] = shape.buffer(-.3)
        claimed = claimed.union(box(*region['r']).intersection(shell))
    sizes = {'office_desk_e': (.7,1.4), 'office_long_table_e': (1.15,2.0), 'stool_e': (.45,.45),
             'whiteboard': (1.6,.35), 'lectern': (1.4,.6), 'cabinet': (.9,.45), 'printer': (.6,.5)}
    groups = []
    for floor in range(FLOORS):
        if 1 <= floor <= 6:
            continue  # Normal computer-room furnishing provides monitors, desks/chairs and a whiteboard.
        items = []
        def put(t, x, y, v=0):
            width, depth = sizes[t]
            if available[rid].covers(box(x-width/2, y-depth/2, x+width/2, y+depth/2)):
                items.append({'t': t, 'x': round(x, 3), 'y': round(y, 3), 'v': v})
        for rid in room_ids:
            x0, y0, x1, y1 = region_by_id[rid]['r']
            width, depth = x1-x0, y1-y0
            if floor == 8:
                # Training rooms are intentionally empty, with teaching fixtures rather than student rows.
                if width >= 4 and depth >= 3:
                    put('whiteboard', x0+1.2, y0+depth*.5)
                    put('lectern', x0+2.5, y0+depth*.5+1.2)
                continue
            if geometry_floor == 9 and floor == 9 and rid == 32:
                # 2026-11-08 correction: 3+3+3+3, chairs west of each desk, facing east.
                # Keep the northern double doors and the route to balcony 64 clear.
                for i, (x, y) in enumerate([(151.55,244.15),(153.85,244.15),(157.75,244.15),
                                           (150.55,246.1),(154.65,246.1),(157.75,246.1),
                                           (150.55,248.2),(154.65,248.2),(157.75,248.2),
                                           (153.25,251.10),(155.55,251.10),(157.85,251.10)]):
                    put('office_desk_e', x, y, i%3)
                # Preserve four sections while leaving the northern doors a 2.35 m approach.
                # West-side stools face the table, with space for the office aisle.
                for i, y in enumerate([246.5,248.5,250.5,252.5]):
                    put('office_long_table_e', 160.9, y, i)
                    put('stool_e', 159.7, y+.15, i)
                continue
            # Sparse shared offices: a few desks with a broad central circulation, not cubicle rows.
            if depth < 4.5:
                positions = [(x0+width/2, y0+depth/2)]
            elif width < 5:
                positions = [(x0+width/2,y0+depth*.34), (x0+width/2,y0+depth*.68)]
            else:
                count = 4 if width >= 8 else 2
                positions = [(x0+width*.27,y0+depth*.34), (x0+width*.7,y0+depth*.34)]
                if count == 4:
                    positions += [(x0+width*.27,y0+depth*.68), (x0+width*.7,y0+depth*.68)]
            for i, (x,y) in enumerate(positions):
                put('office_desk_e', x, y, i%3)
            if width >= 6 and depth >= 6:
                # 8F room 41's only north door is beside the east wall; keep its full approach open.
                put('cabinet', x1-.85, y1-1.0 if floor == 7 and rid == 41 else y0+1.0)
                put('printer', x1-.85, y1-2.0 if floor == 7 and rid == 41 else y0+2.0)
        groups.append({'from': floor, 'to': floor, 'rooms': room_ids, 'items': items})
    plan['furnishings'] = groups


def build_gyhlw(building):
    annex = _annex()
    # Ground floor is inferred: keep the existing low hall accessible without claiming its plan was photographed.
    ground_shell = unary_union([SLAB, annex, box(135, 254, 194.5, 321)])
    floor2_shell = unary_union([SLAB, annex])
    minx, miny, maxx, maxy = ground_shell.bounds
    bounds = dict(x0=math.floor(minx)-1, y0=math.floor(miny)-1,
                  w=math.ceil(maxx)-math.floor(minx)+2, h=math.ceil(maxy)-math.floor(miny)+2)

    def floor_plan(floor, shell, north_breaks, south_breaks, north_y=239.9, south_y=243.15, annex_stairs=False):
        upper_office = floor >= 9
        plan = {'name': '工业互联网大楼', 'floors': FLOORS, **bounds, 'outline': _rings(shell),
                'wings': [[0, 0, 0, bounds['x0'], bounds['y0'], bounds['x0']+bounds['w'], bounds['y0']+bounds['h']]],
                'regionsExact': True, 'regions': [], 'rooms': [], 'stairs': [], 'open': [], 'halls': [], 'doors': []}

        def opening(rect):
            plan['open'].append([0, *rect])

        def add(rid, kind, rect, title, typ=None, door=None, label=True):
            region = box(*rect).intersection(shell)
            if region.is_empty or region.area < .1:
                raise ValueError(f'gyhlw {floor+1}F region {rid} lies outside the outline')
            plan['regions'].append({'id': rid, 'k': kind, 'w': 0, 'r': list(rect)})
            if label:
                centre = region.representative_point()
                room_type = typ or {'corr': 'corridor', 'lobby': 'lobby', 'stairs': 'stairs', 'toilet': 'toilet'}.get(kind, 'meeting')
                plan['rooms'].append({'id': rid, 'x': round(centre.x, 3), 'y': round(centre.y, 3),
                                      'area': round(region.area, 1), 'f': [[room_type, title.format(f=f+1)] for f in range(FLOORS)]})
            if door:
                x0, y0, x1, y1 = rect
                if door == 'N': opening([(x0+x1)/2-1, y0-.65, (x0+x1)/2+1, y0+.65])
                if door == 'S': opening([(x0+x1)/2-1, y1-.65, (x0+x1)/2+1, y1+.65])
                if door == 'W': opening([x0-.65, (y0+y1)/2-1, x0+.65, (y0+y1)/2+1])
                if door == 'E': opening([x1-.65, (y0+y1)/2-1, x1+.65, (y0+y1)/2+1])

        # Common toilet entrance; the sign does not reliably identify genders.
        add(10, 'lobby', [136.8, 237.2, 141.2, north_y], '卫生间前室')
        add(11, 'toilet', [134.5, 229, 139.1, north_y], '西侧卫生间', door='S')
        add(12, 'toilet', [139.1, 229, 143.7, north_y], '东侧卫生间', door='S')
        opening([136.1, 237, 141.9, 240.6])

        # West lift lobby, east lift lobby and equipment rooms precede the bounding core rectangles.
        add(110, 'lobby', [150.1, 232.4 if upper_office else 229, 154, north_y], '西电梯厅')
        if upper_office:
            add(115, 'room', [147.5, 229, 153.72, 232.4], '{f}F 西北空间', door='S')
        else:
            add(116, 'lobby', [147.5, 229, 150.1, 232.4], '西电梯厅北侧')
            opening([149.4, 230.4, 150.8, 232.0])
        add(111, 'lobby', [202.6, 229, 208.95, 235.5], '东电梯厅')
        add(112, 'lobby', [202.6, 235.5, 208.25, north_y], '东楼梯前室')
        add(113, 'room', [208.25, 235.5, 212.6, north_y], '{f}F 东侧设备间', 'storage', door='S')

        def core(rid, rect, up, down, land, lift=None, title='楼梯间'):
            add(rid, 'stairs', rect, title)
            stair = {'id': rid, 'w': 0, 'd': [0, -1], 'land': land, 'up': up, 'down': down}
            if lift:
                stair['lift'] = lift
            plan['stairs'].append(stair)

        core(101, [143.7, 229, 150.1, north_y], [143.95, 230, 145.35, 236.7],
             [145.65, 230, 147.15, 236.7], [143.7, 236.7, 150.1, north_y],
             {'r': [147.5, 232.4, 150.1, 238.6], 'facing': [1, 0], 'cars': 2}, '西楼梯间')
        core(102, [198.3, 229, 212.6, north_y], [198.55, 230, 200.05, 236.4],
             [200.35, 230, 202.1, 236.4], [198.3, 236.4, 212.6, north_y],
             {'r': [208.95, 229, 212.6, 235.5], 'facing': [-1, 0], 'cars': 2}, '东楼梯间')
        opening([144, north_y-.7, 147.1, north_y+.7])
        opening([149.4, 238.7, 150.8, north_y+.7])
        opening([202, 236.2, 203.3, 238.6])

        if upper_office:
            # 10F has shallow facade bands and a five-room suite; do not substitute the 4F pattern.
            for rid, rect, side in [(61, [163.45, 229, 173.21, 230.95], 'S'),
                                    (62, [173.21, 229, 183.34, 230.95], 'S'),
                                    (63, [212.6, 229, 222, 230.95], 'S'),
                                    (64, [143.7, 252.2, 153.4, 254], 'N'),
                                    (65, [163.3, 252.2, 178.14, 254], 'N'),
                                    (66, [178.14, 252.2, 192.66, 254], 'N'),
                                    (67, [212.6, 252.2, 222, 254], 'N')]:
                add(rid, 'room', rect, '小阳台', 'balcony', door=side)
            add(68, 'lobby', [183.34, 233.92, 194.09, north_y], '{f}F 套间前厅')
            for rid, rect, name, side in [(71, [183.34, 229, 186.99, 233.92], 'A', 'S'),
                                          (72, [186.99, 229, 190.49, 233.92], 'B', 'S'),
                                          (73, [190.49, 229, 194.09, 233.92], 'C', 'S'),
                                          (74, [194.09, 229, 198.3, 235.08], 'D', None),
                                          (75, [194.09, 235.08, 198.3, north_y], 'E', 'W')]:
                add(rid, 'room', rect, '{f}F 套间 '+name, door=side)
            # D's west doorway meets the suite's circulation, not the back of C.
            opening([193.4, 234, 194.8, 235.0])

        for i, (x0, x1) in enumerate(zip(north_breaks, north_breaks[1:]), 1):
            top = 230.95 if upper_office and x0 >= 163.4 else 229
            add(20+i, 'room', [x0, top, x1, north_y], '{f}F 北侧空间 '+str(i), door='S')
        add(29, 'room', [212.6, 230.95 if upper_office else 229, 222, north_y], '{f}F 东北空间', door='S')
        # South room partitions are measured independently on each photographed floor.
        if floor == 3:
            add(60, 'room', [143.7, 252.3, 153.75, 254], '{f}F 南侧设备带', 'storage', door='N')
        for i, (x0, x1) in enumerate(zip(south_breaks, south_breaks[1:]), 1):
            add(30+i, 'room', [x0, south_y, x1, 254], '{f}F 南侧空间 '+str(i), door='N')

        # Where readable, retain the sign's paired corridor doors instead of one centre doorway.
        if floor == 3 or upper_office:
            plan['open'] = [o for o in plan['open'] if not (
                abs((o[2]+o[4])/2-north_y) < .05 or abs((o[2]+o[4])/2-south_y) < .05)]
            if floor == 3:
                north_doors = [(137.5,140.75),(144,147),(150.5,154),(154,156),(162,163.5),
                               (163.75,165.5),(173.6,175.5),(181,183),(183.4,185.5),(196.25,198),
                               (205.25,208.25),(208.4,212),(212.8,215),(219.25,221.5)]
                south_doors = [(135.3,137),(141.5,143.5),(144.25,146.25),(151,153.25),(153.9,155),
                               (157,158.5),(159,160.5),(163.8,164.8),(171,173.3),(173.6,176),(183.4,186),
                               (187.25,188.75),(193.25,195.25),(196,197.75),(198,199.75),(207.75,209.25),
                               (209.75,211),(212.6,213.8),(219.75,221.25)]
            else:
                north_doors = [(137.55,140.72),(144.1,146.8),(150.15,153.58),(154,155.8),(160,161.9),
                               (171.3,173.1),(173.5,175.5),(181.2,183.2),(183.6,185.5),(192,193.9),
                               (196.8,198),(205.1,207),(209.2,210.4),(210.8,212),(212.9,214.8),(219.6,221.5)]
                south_doors = [(135.2,137),(146.7,148.5),(148.9,150.8),(161.2,163),(165,166.7),(176.3,178),
                               (178.4,180.2),(190.5,192.3),(195.2,197),(205.9,207.6),(208.1,209.9),(219.5,221.3)]
            for wall_y, spans in [(north_y,north_doors),(south_y,south_doors)]:
                for x0,x1 in spans:
                    opening([x0,wall_y-.65,x1,wall_y+.65])

        if annex_stairs:
            # The west link is explicitly shown on 2F. Leave the uncertain hatched field as circulation.
            add(80, 'lobby', [134.5, south_y, 138.1, 254.7], '附属平台连廊')
            opening([134.7, south_y-.7, 138, 255.1])
            for rid, x0, x1 in [(103, 127.5, 132.6), (104, 185.2, 191)]:
                core(rid, [x0, 254.3, x1, 263.3], [x0+.4, 254.8, x0+2.0, 260.7],
                     [x0+2.3, 254.8, x0+3.9, 260.7], [x0, 260.7, x1, 263.3], title='附属平台楼梯')
                opening([x0+.3, 262.5, x1-.3, 264])
            add(81, 'lobby', [132.7, 254, 185.1, 267.2], '附属平台')

        if floor == 0:
            # No 1F photo was supplied: a clear lobby links all three existing entrances.
            # Keep the north entrance beside the east lift shaft, not through its roof.
            add(90, 'lobby', [212.65, 229, 216, 254], '首层门厅')
            opening([212.55, north_y-.7, 216.1, south_y+.7])
            # The low hall retains the old exterior volume; its internal zoning is not measured.
            add(91, 'lobby', [135.3, 253.3, 194.2, 321], '云制造实训中心 · 首层大厅')
            opening([135.2, 253.2, 194.3, 255.5])
            plan['doors'] = [{**{key: value for key, value in d.items() if key in ('x', 'y', 'nx', 'ny', 'w', 'name', 'label')},
                              'ix': round(d['x']-d['nx']*1.6, 3), 'iy': round(d['y']-d['ny']*1.6, 3)} for d in building.get('doors', [])]

        # Explicit room rectangles take precedence over lobbies; add special overlays first.
        overlays = {10, 60, 61, 62, 63, 64, 65, 66, 67, 80, 110, 111, 112, 113, 115, 116}
        def priority(region):
            rid = region['id']
            if rid == 90: return 0
            if rid in overlays: return 1
            if rid in (101, 102, 103, 104): return 2
            if rid in (81, 91): return 4
            return 3
        plan['regions'].sort(key=priority)
        add(3, 'corr', [bounds['x0'], bounds['y0'], bounds['x0']+bounds['w'], bounds['y0']+bounds['h']], '走廊')
        _facilities(plan, floor)
        return plan

    floor2 = floor_plan(1, floor2_shell, [154, 170.3, 198.3], [134.5, 163.6, 199.5, 222], south_y=243.4, annex_stairs=True)
    floor3 = floor_plan(2, SLAB, [154, 163.5, 173.3, 198.3], [134.5, 173.3, 183.1, 192.45, 202.5, 222])
    floor4 = floor_plan(3, SLAB, [154, 163.7, 173.5, 183.2, 198.3],
                        [134.5, 143.7, 153.75, 158.7, 163.6, 173.45, 183.2, 186.25, 192.55, 197.85, 202.55, 209.5, 212.35, 222])
    floor10 = floor_plan(9, SLAB, [154, 159.9, 163.45, 173.21, 183.34], [134.5, 148.61, 163.3, 178.14, 192.66, 207.69, 222], north_y=239.85)
    floor11 = floor_plan(10, SLAB, [154, 159.9, 163.45, 173.21, 183.34], [134.5, 148.61, 163.3, 178.14, 192.66, 207.69, 222], north_y=239.85)
    ground = floor_plan(0, ground_shell, [154, 170.3, 198.3], [134.5, 163.6, 199.5, 222], south_y=243.4, annex_stairs=True)
    ground['levels'] = [{**{k: deepcopy(plan[k]) for k in KEYS}, 'from': start, 'to': end}
                        for plan, start, end in [(floor2, 1, 1), (floor3, 2, 2), (floor4, 3, 8), (floor10, 9, 9), (floor11, 10, 10)]]
    ground['_unreached'] = 'verify using check-entrances (user-confirmed 11F and room uses; measured 2F/3F/4F/10F geometry)'
    return ground


def draw_preview(plan, root):
    try:
        from .gyhlw_preview import draw_preview as render
    except ImportError:
        from gyhlw_preview import draw_preview as render
    render(plan, root)
