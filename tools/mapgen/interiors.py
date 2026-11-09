"""V2 掀屋顶进楼 (策划案 §8; 第七批: square rooms, real stairs, lifts) → apps/client/public/campus/interiors.json

A building's plan, all in world metres:
  outline   the footprint traced from the world grid (straight edges): outer rings and holes
  wings     the footprint cut into oriented rectangles, largest first, at the angles of the building's own walls.
            Every room is a rectangle square to its wing, so partitions run parallel / square to the outer walls —
            never the diagonal cuts where two corridors meet
  regions   each wing tiled into rectangles in its own frame (u along the wing, v across): a corridor down the middle
            (along one side of a narrow wing), rooms in equal slots either side. Halls (the library rotunda, the
            canteen's dining hall) are circles / boxes in world coordinates that cut through the wings
  open      doorways: rectangles (in a wing frame) where the wall between two regions is left out
  stairs    stair cores: a landing on the corridor side, an up flight and a down flight side by side (the ground floor
            has only the up flight, the top floor only the down one), a lift beside the first core of each block
  doors     the exits through the outer wall
Walls are not stored: where two regions meet a wall stands, unless both are open floor (corridor, lobby, hall) or a
doorway is cut there; the outer wall is a band along the outline. packages/shared/src/interior.ts classifies a point
the same way (collision on a 0.25 m grid; the client paints per pixel) and lays out the furniture.
"""
import json, math, os, re, sys, zlib
import cv2
import numpy as np
from scipy import ndimage

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
P = lambda *a: os.path.join(ROOT, *a)
RES = 0.5            # footprint / decomposition grid (the world grid)
Q = 0.25             # classification grid (the game's interior collision grid)
T_EXT = 0.3
# metres from the wall point to the foot of an outdoor staircase drawn solid (apps/client/src/art/entrances.ts)
STAIR_REACH = {'canteen1_stair': 6.2}          # outer wall
LANE_W = 1.7         # a stair flight
RAIL_W = 0.3         # the wall / handrail between the two flights
LAND_D = 1.9         # stair landing depth
LIFT_W = 2.3         # lift shaft
FLIGHT_MIN = 3.2
# cell kinds (packages/shared/src/interior.ts IC)
OUT, WALL, CORR, LOBBY, ROOM, DOOR, EXIT, WINDOW, HALL, LANDING, UP, DOWN, LIFT, SOLID = range(14)
OPEN_K = ('corr', 'lobby', 'hall')

W_, S_, E_, N_ = 119.9445, 31.6766, 119.9550, 31.6835
LAT0 = (S_ + N_) / 2
MX = 111412.84 * math.cos(math.radians(LAT0)) - 93.5 * math.cos(math.radians(3 * LAT0))
MY = 111132.92 - 559.82 * math.cos(math.radians(2 * LAT0)) + 1.175 * math.cos(math.radians(4 * LAT0))
CAD_ANCHOR = (153508.0, 188391.0, 119.9467165, 31.678562)


def cad2m(x, y):
    cx, cy, lon0, lat0 = CAD_ANCHOR
    lon, lat = lon0 + (x - cx) / 1000 / MX, lat0 + (y - cy) / 1000 / MY
    return (lon - W_) * MX, (N_ - lat) * MY


# room type by a CAD text (first match wins)
CAD_TYPES = [
    (r'卫|厕', 'toilet'), (r'书库|藏书|资料库|档案', 'stacks'), (r'自休|阅览|自习', 'reading'), (r'教室', 'classroom'),
    (r'活动室|会议', 'meeting'), (r'弱电|配电|储藏|开水|洁具', 'storage'), (r'值班|服务|编目|采访|装订|办公|财务', 'office'),
    (r'^\d{3}$', 'lab'),
]
SKIP_TEXT = re.compile(r'^(上|下|门厅|花坛|图文中心|图文广场|行政中心|食堂1|信息技术中心|\d{1,2}|.*坡道.*|C\d+.*|M\d+.*|R\d+|J\d+|HC\d+|K\d+.*|MDV.*|.*缝.*|\(.*|.*\).*|i=.*|3600|350x350)$')

# per building: room width along the corridor, corridor width, halls (world metres), what the rooms are on each floor
CFG = {
    'gyhlw': {'name': '工业互联网大楼', 'layout': 'gyhlw_measured'},
    # 宿舍内部草图.pdf (用户): the twelve numbered dorms, 留学生公寓 (7号) and 青教公寓 excluded. 10–12号 / 1–3号 share one
    # outdoor sprite with 西辅楼 / 东辅楼 but are separate buildings inside (tools/mapgen/dorm_layout.py)
    **{f'dorm_{n}': {'name': f'{n}号公寓', 'layout': 'dorm_sketch'} for n in (1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12)},
    'library': {
        'name': '图文信息中心', 'room_w': 7.5, 'cad': True,
        'halls': [{'circle': [551.0, 424.7, 17.0], 'kind': 'atrium', 'names': ['中庭 · 服务台', '中庭 · 新书展台', '中庭 · 阅读区', '中庭 · 阅读区', '中庭 · 休息区', '中庭 · 观景台']}],
        'floors': [
            {'default': ('reading', '自休教室')},
            {'list': [('stacks', '社会科学书库'), ('stacks', '自然科学书库'), ('reading', '第一阅览室'), ('reading', '第二阅览室'), ('office', '借还服务台')], 'default': ('stacks', '开架书库')},
            {'list': [('computer', '电子阅览室'), ('computer', '多媒体阅览室'), ('reading', '期刊阅览室'), ('office', '技术部')], 'default': ('reading', '期刊阅览室')},
            {'list': [('exhibit', '校史馆 · 序厅'), ('exhibit', '校史馆 · 发展历程'), ('exhibit', '校史馆 · 荣誉室'), ('meeting', '研讨室')], 'default': ('reading', '研讨室')},
            {'list': [('reading', '考研自习室'), ('reading', '自习室')], 'default': ('reading', '自习室')},
            {'list': [('lecture', '报告厅'), ('meeting', '会议室')], 'default': ('office', '馆长办公室')},
        ],
    },
    'admin': {
        'name': '行政楼', 'room_w': 5.5, 'cad': True, 'angle_step': 15, 'min_rect': 22, 'max_side': 12,
        'floors': [
            {'list': [('meeting', '活动室'), ('office', '财务处'), ('office', '值班室')], 'default': ('office', '校行政办公室')},
            {'list': [('meeting', '第一会议室'), ('office', '党委办公室'), ('office', '校长办公室'), ('office', '组织部'), ('office', '宣传部')], 'default': ('office', '办公室')},
            {'list': [('meeting', '第二会议室'), ('office', '教务处'), ('office', '学生工作处'), ('office', '人事处'), ('office', '科研处')], 'default': ('office', '办公室')},
            {'list': [('lecture', '学术报告厅'), ('meeting', '接待室'), ('stacks', '档案室')], 'default': ('office', '办公室')},
        ],
    },
    'canteen1': {
        'name': '第一食堂', 'room_w': 6.0, 'cad': False,
        'halls': [
            {'rect': [607, 524, 621, 536], 'kind': 'cafe', 'kinds': ['cafe', 'cafe', 'service'], 'names': ['餐厅休息区', '餐厅休息区', '学生服务等候区']},
            {'rect': [598, 512, 649, 584], 'kind': 'dining', 'kinds': ['dining', 'dining', 'service'], 'names': ['大众餐厅', '风味餐厅', '学生服务大厅']},
        ],
        'floors': [
            {'list': [('kitchen', '炉灶间'), ('kitchen', '面点间'), ('kitchen', '洗消间'), ('storage', '米面库'), ('office', '值班室'), ('storage', '配电间'), ('office', 'IC 卡充值处')], 'default': ('kitchen', '备餐间')},
            {'list': [('kitchen', '风味厨房'), ('kitchen', '凉菜间'), ('storage', '仓库')], 'default': ('kitchen', '备餐间')},
            {'default': ('office', '学生服务办公室')},
        ],
    },
    'canteen2': {
        # The diagonal kitchen / four-stair plan belongs here, not in the first canteen.
        'name': '第二食堂', 'room_w': 7.0, 'corr_w': 3.0, 'cad': False, 'layout': 'canteen_diagonal',
        'halls': [
            {'rect': [478, 520, 522, 546], 'kind': 'dining', 'names': ['一楼餐厅', '二楼餐厅', '三楼餐厅']},
        ],
        'floors': [
            {'list': [('kitchen', '备餐间'), ('kitchen', '洗消间'), ('storage', '食品库'), ('office', '值班室')], 'default': ('kitchen', '厨房')},
            {'list': [('kitchen', '备餐间'), ('kitchen', '洗消间'), ('storage', '食品库')], 'default': ('kitchen', '厨房')},
            {'list': [('kitchen', '备餐间'), ('kitchen', '洗消间'), ('storage', '用品库')], 'default': ('kitchen', '厨房')},
        ],
    },
    'jxl_a': {
        'name': '教学楼', 'room_w': 9.0, 'corr_w': 3.0, 'cad': False, 'wings': ['jxl_a', 'jxl_b', 'jxl_c', 'jxl_d', 'jxl_e', 'wenbo', 'jieti'],
        # 第九批（用户）：西侧门头那一条其实是贯穿南北的连廊，东西向的 A–E 幢才是教室。CAD 新建筑层是一段圆弧（圆心
        # (511.5, 309.6)）；游戏里的楼体和 CAD 差几米，所以外墙半径按各幢西门门头的位置插值（角度°, 半径 m），
        # 室内做成 4.4 m 深的走廊，从阶梯教室一直通到 E 幢，跨过地面的穿堂
        'arc': {'c': [511.5, 309.6], 'west': [[-33.4, 214.6], [-23.3, 222.8], [-11.6, 219.8], [2.3, 215.3], [14.5, 212.4], [21.8, 211.6]],
                'depth': 4.4, 'a0': -33.0, 'a1': 27.0, 'step': 3.0, 'reach': 3.0},
        # 文博楼 is the corridor itself (its label sits on it): no stair block of its own
        'stair_blocks': ['jxl_a', 'jxl_b', 'jxl_c', 'jxl_d', 'jxl_e', 'jieti'],
        'wing_rooms': {
            'jxl_a': ('classroom', 'A'), 'jxl_b': ('classroom', 'B'), 'jxl_c': ('classroom', 'C'), 'jxl_d': ('classroom', 'D'),
            'jxl_e': ('classroom', 'E'), 'wenbo': ('office', '文博楼'), 'jieti': ('lecture', '阶梯教室'),
        },
    },
    'sx_a': {
        'name': '实训楼', 'room_w': 9.0, 'corr_w': 2.8, 'cad': True, 'wings': ['sx_a', 'sx_b', 'sx_c'],
        'wing_rooms': {'sx_a': ('computer', 'A'), 'sx_b': ('electronics', 'B'), 'sx_c': ('machining', 'C')},
    },
}
WING_NAMES = {
    'computer': ['计算机机房', '软件实训室', '大数据实训室', '网络实训室（华为网络学院）', '云计算实训室', '人工智能实训室'],
    'electronics': ['电子工艺实训室', '单片机实训室', '嵌入式实训室', '电路实验室', '物联网实训室', '通信实训室'],
    'machining': ['普通车床实训区', '数控加工实训区', '钳工实训区', '3D 打印实训室', '工业机器人实训室', '电气控制实训室'],
}


def main():
    meta = json.load(open(P('apps', 'client', 'public', 'campus', 'campus.json'), encoding='utf-8'))
    G = meta['grid']
    grid = np.frombuffer(zlib.decompress(open(P('apps', 'client', 'public', 'campus', 'campus.bin'), 'rb').read()), np.uint8).reshape(G['height'], G['width'])
    labels = {l['id']: l for l in meta['labels']}
    cad_texts, cad_walls = load_cad()
    out = {'version': 2, 'res': Q, 'buildings': {}}
    preview = '--preview' in sys.argv
    only = [a for a in sys.argv[1:] if not a.startswith('--')]
    if only:
        prev = json.load(open(P('apps', 'client', 'public', 'campus', 'interiors.json'), encoding='utf-8'))
        if prev.get('version') == 2:
            out['buildings'] = prev['buildings']
    for bid, cfg in CFG.items():
        if only and bid not in only:
            continue
        b = next((x for x in meta['buildings'] if x['id'] == bid), None)
        if b is None and cfg.get('layout') == 'dorm_sketch':
            # 11/12号, 2/3号 are drawn inside 10号 / 1号's merged sprite: their door is labelled with their id
            b = next(x for x in meta['buildings'] if any(d.get('label') == bid for d in x.get('doors', [])))
        plan, kinds = build(b, cfg, grid, labels, cad_texts, cad_walls)
        out['buildings'][bid] = plan
        nst = len(plan['stairs'])
        nlift = sum(1 for s in plan['stairs'] if s.get('lift'))
        print(bid, f"{len(plan['wings'])} wings, {sum(1 for r in plan['regions'] if r['k'] == 'room')} rooms, {nst} stair cores ({nlift} lifts),",
              f"{len(plan['open'])} doorways, {len(plan['doors'])} exits, {plan['floors']} floors | unreachable", plan.pop('_unreached'))
        if preview:
            if kinds is None:
                if cfg.get('layout') == 'dorm_sketch':
                    try:
                        from .dorm_layout import draw_preview as draw_custom
                    except ImportError:
                        from dorm_layout import draw_preview as draw_custom
                elif bid == 'gyhlw':
                    try:
                        from .gyhlw_layout import draw_preview as draw_custom
                    except ImportError:
                        from gyhlw_layout import draw_preview as draw_custom
                else:
                    try:
                        from .canteen_layout import draw_preview as draw_custom
                    except ImportError:
                        from canteen_layout import draw_preview as draw_custom
                draw_custom(plan, ROOT)
            else:
                draw_preview(plan, kinds, bid)
    path = P('apps', 'client', 'public', 'campus', 'interiors.json')
    if only:
        # Another map task may have finished while this building was being generated.
        latest = json.load(open(path, encoding='utf-8'))
        if latest.get('version') == 2:
            latest['buildings'].update({bid: out['buildings'][bid] for bid in only if bid in CFG})
            out = latest
    temporary = f'{path}.{os.getpid()}.tmp'
    with open(temporary, 'w', encoding='utf-8') as handle:
        json.dump(out, handle, ensure_ascii=False, separators=(',', ':'))
    os.replace(temporary, path)
    print('wrote', path, os.path.getsize(path) // 1024, 'KB')


def load_cad():
    db = json.load(open(P('data', 'build', 'cad_db.json'), encoding='utf-8'))
    texts = []
    for e in db['entities']:
        if e.get('type') not in ('TEXT', 'MTEXT'):
            continue
        p = e.get('startPoint') or e.get('insertionPoint') or {}
        if not p or p.get('x', 1e9) > 950000:
            continue
        t = e.get('text', '')
        t = re.sub(r'\{\\[^;]*;', '', t).replace('}', '').replace('\\P', ' ')
        t = re.sub(r'\\[A-Za-z][^;]*;', '', t).strip()
        if t and not SKIP_TEXT.match(t):
            texts.append((*cad2m(p['x'], p['y']), t))
    segs = json.load(open(P('data', 'build', 'cad_segs_all.json'), encoding='utf-8'))
    walls = [[cad2m(*p) for p in s] for layer in ('新建筑', '1', 'WALL1') for s in segs.get(layer, []) if all(p[0] < 950000 for p in s)]
    return texts, walls


# ---------------------------------------------------------------------------------------------------- geometry

def r3(v):
    return round(float(v), 3)


def local(wg, x, y):
    c, s = math.cos(wg['a']), math.sin(wg['a'])
    dx, dy = x - wg['o'][0], y - wg['o'][1]
    return dx * c + dy * s, -dx * s + dy * c


def world(wg, u, v):
    c, s = math.cos(wg['a']), math.sin(wg['a'])
    return wg['o'][0] + u * c - v * s, wg['o'][1] + u * s + v * c


def trace_outline(M, X0, Y0):
    """The footprint's rings with straight edges (0.35 m tolerance), outer first."""
    up = 4
    Mu = np.kron(M.astype(np.uint8), np.ones((up, up), np.uint8))
    cs, hier = cv2.findContours(Mu, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    outer, holes = [], []
    px = RES / up
    for k, c in enumerate(cs):
        if cv2.contourArea(c) * px * px < 4:
            continue
        a = cv2.approxPolyDP(c, 0.35 / px, True)[:, 0, :].astype(float)
        if len(a) < 3:
            continue
        pts = [[r3(X0 + (p[0] + 0.5) * px), r3(Y0 + (p[1] + 0.5) * px)] for p in a]
        (holes if hier[0][k][3] != -1 else outer).append({'pts': pts, 'hole': bool(hier[0][k][3] != -1)})
    return outer + holes


def raster(outline, X0, Y0, w, h, q):
    m = np.zeros((h, w), np.uint8)
    for r in outline:
        pts = np.round(((np.array(r['pts']) - [X0, Y0]) / q - 0.5) * 16).astype(np.int32)
        cv2.fillPoly(m, [pts], 0 if r['hole'] else 1, cv2.LINE_8, shift=4)
    return m > 0


def hall_mask(hl, X, Y):
    sh = hl['shape']
    if 'c' in sh:
        x, y, r = sh['c']
        return (X - x) ** 2 + (Y - y) ** 2 <= r * r
    x0, y0, x1, y1 = sh['b']
    return (X >= x0) & (X <= x1) & (Y >= y0) & (Y <= y1)


def piece_angles(piece):
    """Dominant wall directions of a piece (radians, mod 90°)."""
    cs, _ = cv2.findContours(piece.astype(np.uint8), cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)
    hist = np.zeros(90)
    for c in cs:
        a = cv2.approxPolyDP(c, 1.2, True)[:, 0, :]
        for k in range(len(a)):
            p, q = a[k], a[(k + 1) % len(a)]
            L = math.hypot(*(q - p))
            ang = math.degrees(math.atan2(q[1] - p[1], q[0] - p[0])) % 90
            hist[int(round(ang)) % 90] += L
    sm = sum(np.roll(hist, d) for d in range(-2, 3))
    peaks = [k for k in range(90) if sm[k] >= 0.3 * sm.max() and sm[k] >= sm[(k - 1) % 90] and sm[k] >= sm[(k + 1) % 90]]
    peaks.sort(key=lambda k: -sm[k])
    out = []
    for k in peaks:
        if all(min(abs(k - o), 90 - abs(k - o)) > 4 for o in out):
            out.append(k)
    return [math.radians(k) for k in out[:4]]


def largest_rect(B, minc, maxc=10 ** 9):
    """Largest all-true rectangle with both sides in [minc, maxc] cells: (area, (row0, col0, row1, col1)) inclusive."""
    H, W = B.shape
    hgt = np.zeros(W, np.int32)
    best = (0, None)
    for r in range(H):
        hgt = np.where(B[r], hgt + 1, 0)
        hl = hgt.tolist() + [0]
        stack = []
        for c in range(W + 1):
            cur = hl[c]
            start = c
            while stack and stack[-1][1] >= cur:
                s, hh = stack.pop()
                wdt, hc = min(c - s, maxc), min(hh, maxc)
                if hc >= minc and wdt >= minc and hc * wdt > best[0]:
                    best = (hc * wdt, (r - hc + 1, s, r, s + wdt - 1))
                start = s
            stack.append((start, cur))
    return best if best[1] else None


def max_rect(rem, X0, Y0, a, minside, maxside=1e9):
    """Largest rectangle at angle a inside the mask: (area m², angle, ox, oy, u0, v0, u1, v1)."""
    c, s = math.cos(a), math.sin(a)
    jj, ii = np.nonzero(rem)
    xs, ys = X0 + (ii + 0.5) * RES, Y0 + (jj + 0.5) * RES
    ox, oy = float(xs.mean()), float(ys.mean())
    u = (xs - ox) * c + (ys - oy) * s
    v = -(xs - ox) * s + (ys - oy) * c
    Umin, Vmin = float(u.min()), float(v.min())
    Pn, Qn = int((u.max() - Umin) / RES) + 2, int((v.max() - Vmin) / RES) + 2
    A0 = (ox + Umin * c - Vmin * s - X0) / RES - 0.5
    B0 = (oy + Umin * s + Vmin * c - Y0) / RES - 0.5
    Mt = np.float32([[c, -s, A0], [s, c, B0]])
    B = cv2.warpAffine(rem.astype(np.uint8), Mt, (Pn, Qn), flags=cv2.INTER_NEAREST | cv2.WARP_INVERSE_MAP, borderValue=0) > 0
    best = largest_rect(B, int(math.ceil(minside / RES)), int(maxside / RES) if maxside < 1e8 else 10 ** 9)
    if not best:
        return None
    _, (q0, p0, q1, p1) = best
    u0, u1 = Umin + (p0 - 0.5) * RES, Umin + (p1 + 0.5) * RES
    v0, v1 = Vmin + (q0 - 0.5) * RES, Vmin + (q1 + 0.5) * RES
    return ((u1 - u0) * (v1 - v0), a, ox, oy, u0, v0, u1, v1)


def make_wing(a, ox, oy, u0, v0, u1, v1):
    """A wing centred on its rectangle, u along the long side, angle in (-90°, 90°]."""
    c, s = math.cos(a), math.sin(a)
    cu, cv = (u0 + u1) / 2, (v0 + v1) / 2
    cx, cy = ox + cu * c - cv * s, oy + cu * s + cv * c
    L, D = u1 - u0, v1 - v0
    if L < D:
        a += math.pi / 2
        L, D = D, L
    while a > math.pi / 2 + 1e-9:
        a -= math.pi
    while a <= -math.pi / 2 + 1e-9:
        a += math.pi
    if abs(a) < 1e-6:
        a = 0.0
    return {'o': [r3(cx), r3(cy)], 'a': round(a, 6), 'r': [r3(-L / 2), r3(-D / 2), r3(L / 2), r3(D / 2)]}


def arc_r0(arc, a):
    """Outer wall radius of an arc corridor at angle a (degrees): interpolated between the given points."""
    w = arc['west']
    return np.interp(a, [p[0] for p in w], [p[1] for p in w])


def arc_wings(arc):
    """An arc corridor as chord rectangles (each ≥ 8.5 m long, so layout makes it all corridor): the outer edge is the
    chord between two points of the outer wall, the rectangle goes `depth` inwards (away from the centre … towards the
    wings); consecutive ones overlap a little at the kinks."""
    cx, cy = arc['c']
    D = arc['depth']
    out = []
    a = arc['a0']
    while a < arc['a1'] - 1e-6:
        b = min(arc['a1'], a + arc['step'])
        pa = [cx + float(arc_r0(arc, a)) * math.cos(math.radians(a)), cy + float(arc_r0(arc, a)) * math.sin(math.radians(a))]
        pb = [cx + float(arc_r0(arc, b)) * math.cos(math.radians(b)), cy + float(arc_r0(arc, b)) * math.sin(math.radians(b))]
        tx, ty = pb[0] - pa[0], pb[1] - pa[1]
        L = math.hypot(tx, ty)
        tx, ty = tx / L, ty / L
        nx, ny = ty, -tx                       # one of the normals …
        mx, my = (pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2
        if (mx - cx) * nx + (my - cy) * ny < 0:
            nx, ny = -nx, -ny                  # … the one pointing away from the centre (into the wings)
        sag = 0.25                             # covers the bulge of the outer wall between the two points
        ox, oy = mx + nx * (D - sag) / 2, my + ny * (D - sag) / 2
        ang = math.atan2(ty, tx)
        out.append(make_wing(ang, ox, oy, -(L + 0.6) / 2, -(D + sag) / 2, (L + 0.6) / 2, (D + sag) / 2))
        a = b
    return out


def decompose(free, X0, Y0, MXg, MYg, cfg):
    """Cut the free footprint into wings: largest inscribed rectangle first, at the piece's own wall angles."""
    lab, n = ndimage.label(free)
    wings = []
    for k in range(1, n + 1):
        piece = lab == k
        if piece.sum() * RES * RES < 30:
            continue
        angs = piece_angles(piece) or [0.0]
        if cfg.get('angle_step'):
            # a curved block: facets at every step round the curve
            angs = sorted(set(angs) | {math.radians(a) for a in range(0, 90, cfg['angle_step'])})
        min_a = cfg.get('min_rect', 36)
        rem = piece.copy()
        while rem.sum() * RES * RES >= min_a:
            best = None
            for a in angs:
                r = max_rect(rem, X0, Y0, a, 4.0, cfg.get('max_side', 1e9))
                if r and (best is None or r[0] > best[0] + 1e-6):
                    best = r
            if not best or best[0] < min_a:
                break
            wg = make_wing(*best[1:])
            wings.append(wg)
            u, v = local(wg, MXg, MYg)
            r = wg['r']
            rem &= ~((u >= r[0] - 1e-6) & (u <= r[2] + 1e-6) & (v >= r[1] - 1e-6) & (v <= r[3] + 1e-6))
    return wings


# ---------------------------------------------------------------------------------------------------- classification

class Plan:
    """Regions and their classification on the 0.25 m grid (mirrors packages/shared/src/interior.ts)."""

    def __init__(self, X0, Y0, qw, qh, outline, halls, wings):
        self.X0, self.Y0, self.qw, self.qh = X0, Y0, qw, qh
        qx = X0 + (np.arange(qw) + 0.5) * Q
        qy = Y0 + (np.arange(qh) + 0.5) * Q
        self.QX, self.QY = np.meshgrid(qx, qy)
        self.outline, self.halls, self.wings = outline, halls, wings
        self.inside = raster(outline, X0, Y0, qw, qh, Q)
        dist = ndimage.distance_transform_edt(self.inside) * Q - Q / 2
        self.ext = self.inside & (dist < T_EXT)
        self.regions = []          # dicts: id, k, w, r (+ hall: shape)
        self.openings = []         # [w, u0, v0, u1, v1]
        self.stairs = []
        self.exits = []
        # wing of every inside cell: first rectangle containing it, else the nearest
        sel = self.inside
        xs, ys = self.QX[sel], self.QY[sel]
        best = np.full(xs.shape, -1, np.int32)
        bestd = np.full(xs.shape, np.inf)
        for k, wg in enumerate(wings):
            u, v = local(wg, xs, ys)
            r = wg['r']
            du = np.maximum(np.maximum(r[0] - u, u - r[2]), 0)
            dv = np.maximum(np.maximum(r[1] - v, v - r[3]), 0)
            d = np.hypot(du, dv)
            take = d < bestd - 1e-9
            best[take] = k
            bestd[take] = d[take]
        self.wing = np.full((qh, qw), -1, np.int32)
        self.wing[sel] = best
        self.hall = np.zeros((qh, qw), np.int32)
        for hl in halls:
            m = hall_mask(hl, self.QX, self.QY) & self.inside & (self.hall == 0)
            self.hall[m] = hl['id']

    def next_id(self):
        return max([r['id'] for r in self.regions] + [h['id'] for h in self.halls] + [0]) + 1

    def add(self, k, w, r):
        rg = {'id': self.next_id(), 'k': k, 'w': w, 'r': [r3(x) for x in r]}
        self.regions.append(rg)
        return rg

    def by_id(self, i):
        for rg in self.regions:
            if rg['id'] == i:
                return rg
        for h in self.halls:
            if h['id'] == i:
                return h
        return None

    def region_grid(self):
        """Region id of every inside cell (halls first, then the cell's wing's rectangles, clamped)."""
        R = self.hall.copy()
        for k, wg in enumerate(self.wings):
            m = (self.wing == k) & (R == 0)
            if not m.any():
                continue
            u, v = local(wg, self.QX[m], self.QY[m])
            r = wg['r']
            u = np.clip(u, r[0], r[2])
            v = np.clip(v, r[1], r[3])
            out = np.zeros(u.shape, np.int32)
            for rg in self.regions:
                if rg['w'] != k:
                    continue
                a = rg['r']
                hit = (out == 0) & (u >= a[0] - 1e-6) & (u <= a[2] + 1e-6) & (v >= a[1] - 1e-6) & (v <= a[3] + 1e-6)
                out[hit] = rg['id']
            R[m] = out
        self.R = R
        return R

    def rect_mask(self, wg, rect, grow=0.0):
        """Cells inside an oriented rectangle (wing frame), restricted to its world bbox."""
        corners = [world(wg, u, v) for u, v in ((rect[0], rect[1]), (rect[2], rect[1]), (rect[2], rect[3]), (rect[0], rect[3]))]
        xs, ys = [c[0] for c in corners], [c[1] for c in corners]
        i0 = max(0, int((min(xs) - grow - self.X0) / Q) - 1)
        i1 = min(self.qw, int((max(xs) + grow - self.X0) / Q) + 2)
        j0 = max(0, int((min(ys) - grow - self.Y0) / Q) - 1)
        j1 = min(self.qh, int((max(ys) + grow - self.Y0) / Q) + 2)
        m = np.zeros((self.qh, self.qw), bool)
        if i1 <= i0 or j1 <= j0:
            return m
        u, v = local(wg, self.QX[j0:j1, i0:i1], self.QY[j0:j1, i0:i1])
        m[j0:j1, i0:i1] = (u >= rect[0] - grow) & (u <= rect[2] + grow) & (v >= rect[1] - grow) & (v <= rect[3] + grow)
        return m

    def kinds(self, f, top):
        """Cell kinds of floor f (the same rules as the game's collision grid)."""
        R = self.region_grid()
        H, W = R.shape
        K = np.zeros((H, W), np.uint8)
        kind_of = {rg['id']: rg['k'] for rg in self.regions}
        for h in self.halls:
            kind_of[h['id']] = 'hall'
        mx = max(kind_of) + 1 if kind_of else 1
        lut = np.zeros(mx, np.uint8)
        openk = np.zeros(mx, bool)
        for i, k in kind_of.items():
            lut[i] = {'corr': CORR, 'lobby': LOBBY, 'hall': HALL, 'room': ROOM, 'toilet': ROOM, 'stairs': SOLID}[k]
            openk[i] = k in OPEN_K
        K[self.inside] = lut[R[self.inside]]
        # stair cores
        for st in self.stairs:
            wg = self.wings[st['w']]
            core = R == st['id']
            for key, kind in (('land', LANDING), ('up', UP), ('down', DOWN)):
                K[core & self.rect_mask(wg, st[key])] = kind
            if f == 0:
                K[core & (K == DOWN)] = SOLID
            if f == top:
                K[core & (K == UP)] = SOLID
            if st.get('lift'):
                K[core & self.rect_mask(wg, st['lift']['r'])] = LIFT
        # doorways
        opened = np.zeros((H, W), bool)
        for o in self.openings:
            opened |= self.rect_mask(self.wings[o[0]], o[1:])
        K[opened & (K != OUT)] = np.where(np.isin(K[opened & (K != OUT)], [SOLID, LIFT]), K[opened & (K != OUT)], DOOR)
        # walls between regions (on the side of the higher id)
        wall = np.zeros((H, W), bool)
        for dj, di in ((0, 1), (1, 0)):
            a = R[:H - dj, :W - di]
            b = R[dj:, di:]
            diff = (a != b) & (a > 0) & (b > 0) & ~(openk[a] & openk[b])
            wall[:H - dj, :W - di] |= diff & (a > b)
            wall[dj:, di:] |= diff & (b > a)
        wall &= ~opened
        K[wall & self.inside] = WALL
        K[self.ext] = WINDOW
        # exits
        for d in self.exits:
            m = self.exit_mask(d)
            K[m & self.inside] = EXIT if f == 0 else WINDOW
        return K

    def exit_mask(self, d):
        hw = max(0.8, min(d['w'], 6.0)) / 2
        tx, ty = -d['ny'], d['nx']
        dx, dy = self.QX - d['x'], self.QY - d['y']
        a = dx * tx + dy * ty
        b = dx * d['nx'] + dy * d['ny']
        return (np.abs(a) <= hw) & (b >= -0.5) & (b <= 0.5)


# ---------------------------------------------------------------------------------------------------- layout

def adjacency(plan):
    """Shared boundary of every pair of regions: {(a, b): array of boundary midpoints (x, y)}."""
    R = plan.R
    H, W = R.shape
    acc = {}
    for dj, di in ((0, 1), (1, 0)):
        a = R[:H - dj, :W - di]
        b = R[dj:, di:]
        m = (a != b) & (a > 0) & (b > 0)
        if not m.any():
            continue
        xa, ya = plan.QX[:H - dj, :W - di][m], plan.QY[:H - dj, :W - di][m]
        xb, yb = plan.QX[dj:, di:][m], plan.QY[dj:, di:][m]
        av, bv = a[m], b[m]
        lo, hi = np.minimum(av, bv), np.maximum(av, bv)
        for p, q, x, y in zip(lo.tolist(), hi.tolist(), ((xa + xb) / 2).tolist(), ((ya + yb) / 2).tolist()):
            acc.setdefault((p, q), []).append((x, y))
    return {k: np.array(v) for k, v in acc.items()}


def neighbours(adj, i):
    for (a, b), pts in adj.items():
        if a == i:
            yield b, pts
        elif b == i:
            yield a, pts


def edge_runs(plan, rg, pts):
    """Boundary points of a room → (edge, [(t0, t1)] runs along that edge) in the room's wing frame."""
    wg = plan.wings[rg['w']]
    u, v = local(wg, pts[:, 0], pts[:, 1])
    r = rg['r']
    d = {'v0': np.abs(v - r[1]), 'v1': np.abs(v - r[3]), 'u0': np.abs(u - r[0]), 'u1': np.abs(u - r[2])}
    edge = min(d, key=lambda e: np.median(d[e]))
    t = np.sort(u if edge[0] == 'v' else v)
    runs, s = [], t[0]
    for k in range(1, len(t)):
        if t[k] - t[k - 1] > 0.45:
            runs.append((s, t[k - 1]))
            s = t[k]
    runs.append((s, t[-1]))
    return edge, runs


def opening_rect(rg, edge, c, half=0.55):
    r = rg['r']
    if edge[0] == 'v':
        e = r[1] if edge == 'v0' else r[3]
        return [c - half, e - 0.45, c + half, e + 0.45]
    e = r[0] if edge == 'u0' else r[2]
    return [e - 0.45, c - half, e + 0.45, c + half]


def boundary_opening(plan, rg, edge, c, pts, half=0.75):
    """Place a doorway on the actual shared edge, including clipped/overlapping wings."""
    u, v = local(plan.wings[rg['w']], pts[:, 0], pts[:, 1])
    along, across = (u, v) if edge[0] == 'v' else (v, u)
    near = np.abs(along - c) <= half
    if not near.any():
        near[np.argmin(np.abs(along - c))] = True
    low, high = float(across[near].min()) - 0.5, float(across[near].max()) + 0.5
    return [c - half, low, c + half, high] if edge[0] == 'v' else [low, c - half, high, c + half]


def layout(plan, cfg, pieces_of):
    """Corridor + room slots in every wing."""
    cw = cfg.get('corr_w', 2.6)
    rw = cfg['room_w']
    for k, wg in enumerate(plan.wings):
        u0, v0, u1, v1 = wg['r']
        L, D = u1 - u0, v1 - v0
        if L < 8.5:
            plan.add('room' if D >= 4 else 'corr', k, [u0, v0, u1, v1])
            continue
        if D < 6.6:
            plan.add('corr', k, [u0, v0, u1, v1])
            continue
        if D >= 11.5:
            band = (-cw / 2, cw / 2)
        else:
            # one-sided: the corridor on the side facing the middle of the block (a courtyard's glass side …)
            px, py = pieces_of[k]
            _, vp = local(wg, px, py)
            band = (v1 - cw, v1) if vp > 0 else (v0, v0 + cw)
        bands = []
        lo, hi = band
        if lo - v0 < 2.6:
            lo = v0
        else:
            bands.append((v0, lo))
        if v1 - hi < 2.6:
            hi = v1
        else:
            bands.append((hi, v1))
        plan.add('corr', k, [u0, lo, u1, hi])
        n = max(1, int(round(L / rw)))
        for a, b in bands:
            for s in range(n):
                plan.add('room', k, [u0 + s * L / n, a, u0 + (s + 1) * L / n, b])


def connect(plan, door_regions):
    """Join the open circulation to a main entrance, not to separate exit-seeded islands."""
    skip = set()
    footprint, _ = ndimage.label(plan.inside)
    roots = []
    seeded = set()
    for i in door_regions:
        cells = footprint[plan.R == i]
        cells = cells[cells > 0]
        if not len(cells):
            continue
        component = int(np.bincount(cells).argmax())
        if component not in seeded:
            roots.append(i)
            seeded.add(component)
    for _ in range(64):
        plan.region_grid()
        adj = adjacency(plan)
        kind = {rg['id']: rg['k'] for rg in plan.regions}
        for h in plan.halls:
            kind[h['id']] = 'hall'
        link = {}
        for (a, b), pts in adj.items():
            if len(pts) * Q >= 1.4:
                link.setdefault(a, set()).add(b)
                link.setdefault(b, set()).add(a)
        opens = {i for i, k in kind.items() if k in OPEN_K}
        # reachable open regions
        seen = set()
        # Seeding every exit treated an isolated entrance lobby as already connected.
        # Start with one entrance; disconnected physical wings are skipped below.
        stack = [i for i in roots if i in opens]
        while stack:
            i = stack.pop()
            if i in seen:
                continue
            seen.add(i)
            stack += [j for j in link.get(i, ()) if j in opens and j not in seen]
        lost = [i for i in opens if i not in seen and i in link and i not in skip]
        if not lost:
            return
        # shortest path (through rooms) from a lost open region to a reached one
        start = lost[0]
        prev = {start: None}
        queue = [start]
        goal = None
        while queue and goal is None:
            nxt = []
            for i in queue:
                for j in link.get(i, ()):
                    if j in prev:
                        continue
                    if j in seen:
                        prev[j] = i
                        goal = j
                        break
                    if kind[j] == 'room' or j in opens:
                        prev[j] = i
                        nxt.append(j)
                if goal:
                    break
            queue = nxt
        if goal is None:
            skip.add(start)          # an island no exit reaches: left as it is
            continue
        i = prev[goal]
        while i is not None and i != start:
            rg = plan.by_id(i)
            if rg and rg.get('k') == 'room':
                rg['k'] = 'corr'
            i = prev[i]


def stair_geometry(rg, edge, lift):
    """Landing / flights / lift of a stair core, rectangles in the wing frame. Flights run away from `edge`."""
    r = rg['r']
    # (a, t): a along the landing edge, t away from it
    if edge in ('v0', 'v1'):
        a0, a1 = r[0], r[2]
        depth = r[3] - r[1]
    else:
        a0, a1 = r[1], r[3]
        depth = r[2] - r[0]

    def rect(a_lo, a_hi, t_lo, t_hi):
        if edge == 'v0':
            return [a_lo, r[1] + t_lo, a_hi, r[1] + t_hi]
        if edge == 'v1':
            return [a_lo, r[3] - t_hi, a_hi, r[3] - t_lo]
        if edge == 'u0':
            return [r[0] + t_lo, a_lo, r[0] + t_hi, a_hi]
        return [r[2] - t_hi, a_lo, r[2] - t_lo, a_hi]
    dirv = {'v0': [0, 1], 'v1': [0, -1], 'u0': [1, 0], 'u1': [-1, 0]}[edge]
    width = a1 - a0
    lane = min(LANE_W, (width - RAIL_W - 0.3 - (LIFT_W + 0.4 if lift else 0)) / 2)
    flight = min(depth - LAND_D - 0.1, 7.0)
    st = {
        'id': rg['id'], 'w': rg['w'], 'd': dirv,
        'land': [r3(x) for x in rect(a0, a1, 0, LAND_D)],
        'up': [r3(x) for x in rect(a0 + 0.15, a0 + 0.15 + lane, LAND_D, LAND_D + flight)],
        'down': [r3(x) for x in rect(a0 + 0.15 + lane + RAIL_W, a0 + 0.15 + 2 * lane + RAIL_W, LAND_D, LAND_D + flight)],
    }
    if lift:
        lr = rect(a1 - 0.2 - LIFT_W, a1 - 0.2, LAND_D, LAND_D + LIFT_W)
        st['lift'] = {'r': [r3(x) for x in lr]}
    return st


def make_stairs(plan, cfg, doors, piece_area, piece_of_region):
    """Stair cores along the corridors of each block, spread out; a lift in the first of each sizeable block."""
    plan.region_grid()
    adj = adjacency(plan)
    kind = {rg['id']: rg['k'] for rg in plan.regions}
    for h in plan.halls:
        kind[h['id']] = 'hall'
    cand = {}
    for rg in plan.regions:
        if rg['k'] != 'room':
            continue
        # Do not turn the only access to an end room into a stair's solid underside.
        # Recessed end entrances leave small rooms beside the teaching wings.
        if any(kind.get(j) == 'room' and not any(k != rg['id'] for k, _ in neighbours(adj, j))
               for j, _ in neighbours(adj, rg['id'])):
            continue
        best = None
        for j, pts in neighbours(adj, rg['id']):
            if kind.get(j) not in OPEN_K or len(pts) * Q < 3.0:
                continue
            edge, runs = edge_runs(plan, rg, pts)
            # A staircase landing must meet the real corridor boundary. A wing can
            # be clipped by its neighbour several metres before its nominal edge.
            u, v = local(plan.wings[rg['w']], pts[:, 0], pts[:, 1])
            e = rg['r'][{'u0': 0, 'v0': 1, 'u1': 2, 'v1': 3}[edge]]
            across = v if edge[0] == 'v' else u
            if np.median(np.abs(across - e)) > 0.4:
                continue
            L = max(b - a for a, b in runs)
            if best is None or L > best[1]:
                best = (edge, L)
        if not best:
            continue
        edge = best[0]
        r = rg['r']
        width = (r[2] - r[0]) if edge[0] == 'v' else (r[3] - r[1])
        depth = (r[3] - r[1]) if edge[0] == 'v' else (r[2] - r[0])
        real = float((plan.R == rg['id']).sum()) * Q * Q
        if not 0.85 <= real / max(1e-6, (r[2] - r[0]) * (r[3] - r[1])) <= 1.12:
            continue
        if width >= 2 * 1.3 + RAIL_W + 0.3 and depth >= LAND_D + FLIGHT_MIN:
            x, y = world(plan.wings[rg['w']], (r[0] + r[2]) / 2, (r[1] + r[3]) / 2)
            cand[rg['id']] = (edge, width, depth, x, y)
    corr_len = {}
    for rg in plan.regions:
        if rg['k'] == 'corr':
            r = rg['r']
            corr_len[piece_of_region[rg['id']]] = corr_len.get(piece_of_region[rg['id']], 0) + max(r[2] - r[0], r[3] - r[1])
    chosen = []
    for p in sorted(set(piece_of_region.values())):
        cs = [i for i in cand if piece_of_region[i] == p]
        if not cs:
            continue
        want = int(np.clip(round(corr_len.get(p, 0) / 55) + 1, 1, 5))
        pdoors = [d for d in doors if piece_of_region.get(d['region']) == p] or doors
        near_door = lambda i: min(math.hypot(cand[i][3] - d['ix'], cand[i][4] - d['iy']) for d in pdoors)
        lift_ok = piece_area[p] >= 500
        # the first core: near a main door, wide enough for the lift if the block gets one
        first = sorted(cs, key=lambda i: near_door(i) + (0 if not lift_ok or cand[i][1] >= 2 * LANE_W + RAIL_W + LIFT_W + 0.8 else 40))
        picks = [first[0]]
        while len(picks) < want:
            far = max(cs, key=lambda i: min(math.hypot(cand[i][3] - cand[k][3], cand[i][4] - cand[k][4]) for k in picks))
            if min(math.hypot(cand[far][3] - cand[k][3], cand[far][4] - cand[k][4]) for k in picks) < 24:
                break
            picks.append(far)
        for n, i in enumerate(picks):
            edge, width, _, _, _ = cand[i]
            if n == 0 and lift_ok and width < 2 * 1.4 + RAIL_W + LIFT_W + 0.7 and edge[0] == 'v':
                # too narrow for the lift: take in the neighbouring slot of the same row
                rg = plan.by_id(i)
                r = rg['r']
                for o in plan.regions:
                    q = o['r']
                    if o is rg or o['w'] != rg['w'] or o['k'] != 'room' or abs(q[1] - r[1]) > 1e-3 or abs(q[3] - r[3]) > 1e-3:
                        continue
                    if abs(q[0] - r[2]) < 1e-3 or abs(q[2] - r[0]) < 1e-3:
                        rg['r'] = [min(r[0], q[0]), r[1], max(r[2], q[2]), r[3]]
                        plan.regions.remove(o)
                        width = rg['r'][2] - rg['r'][0]
                        break
            lift = n == 0 and lift_ok and width >= 2 * 1.4 + RAIL_W + LIFT_W + 0.7
            chosen.append((i, edge, lift))
    utility = []
    for i, edge, lift in chosen:
        rg = plan.by_id(i)
        r = rg['r']
        along_u = edge[0] == 'v'
        width = (r[2] - r[0]) if along_u else (r[3] - r[1])
        need = 0.3 + 2 * LANE_W + RAIL_W + (LIFT_W + 0.4 if lift else 0)
        if lift and width < 2 * 1.4 + RAIL_W + LIFT_W + 0.7:
            lift = False
            need = 0.3 + 2 * LANE_W + RAIL_W
        if width - need >= 2.6:
            # the rest of the slot beside the core is a small room of its own (开水间 / 设备间 …)
            cut = (r[0] + need) if along_u else (r[1] + need)
            rest = [cut, r[1], r[2], r[3]] if along_u else [r[0], cut, r[2], r[3]]
            rg['r'] = [r[0], r[1], r3(cut), r[3]] if along_u else [r[0], r[1], r[2], r3(cut)]
            utility.append(plan.add('room', rg['w'], rest)['id'])
        rg['k'] = 'stairs'
        st = stair_geometry(rg, edge, lift)
        plan.stairs.append(st)
        # the landing opens onto the corridor along its whole edge
        r = rg['r']
        if edge[0] == 'v':
            a0, a1 = r[0] + 0.3, r[2] - 0.3
            e = r[1] if edge == 'v0' else r[3]
        else:
            a0, a1 = r[1] + 0.3, r[3] - 0.3
            e = r[0] if edge == 'u0' else r[2]
        pts = np.concatenate([pts for j, pts in neighbours(adj, rg['id']) if kind.get(j) in OPEN_K])
        u, v = local(plan.wings[rg['w']], pts[:, 0], pts[:, 1])
        near = np.abs((v if edge[0] == 'v' else u) - e) < 1.0
        if near.any():
            pts = pts[near]
        opening = boundary_opening(plan, rg, edge, (a0 + a1) / 2, pts, (a1 - a0) / 2)
        # Region ownership clamps points beyond a wing's rectangle to its edge.
        # Carry the landing through that short fringe too; otherwise it becomes
        # a SOLID strip that even a correctly cut doorway cannot open.
        edge_index = {'u0': 0, 'v0': 1, 'u1': 2, 'v1': 3}[edge]
        if edge.endswith('0'):
            st['land'][edge_index] = min(st['land'][edge_index], r3(opening[edge_index]))
        else:
            st['land'][edge_index] = max(st['land'][edge_index], r3(opening[edge_index]))
        plan.openings.append([rg['w']] + [r3(x) for x in opening])
    plan.utility = set(utility)
    return [c[0] for c in chosen]


def make_toilets(plan, cores):
    """A pair of toilets (men's / women's) beside every other stair core: the room next to it on the corridor."""
    plan.region_grid()
    adj = adjacency(plan)
    kind = {rg['id']: rg['k'] for rg in plan.regions}
    for h in plan.halls:
        kind[h['id']] = 'hall'
    toilets = []
    for c in cores[::2]:
        best = None
        for j, pts in neighbours(adj, c):
            rg = plan.by_id(j)
            if not rg or rg.get('k') != 'room' or len(pts) * Q < 2.0:
                continue
            r = rg['r']
            area = (r[2] - r[0]) * (r[3] - r[1])
            if not any(kind.get(q) in OPEN_K for q, _ in neighbours(adj, j)) or area > 120:
                continue
            if best is None or area < best[1]:
                best = (j, area)
        if not best:
            continue
        rg = plan.by_id(best[0])
        r = rg['r']
        rg['k'] = 'toilet'
        # split across the corridor-side edge into two halves when wide enough
        L = r[2] - r[0]
        if L >= 5.0:
            mid = (r[0] + r[2]) / 2
            twin = plan.add('toilet', rg['w'], [mid, r[1], r[2], r[3]])
            rg['r'] = [r[0], r[1], r3(mid), r[3]]
            toilets.append((rg['id'], '男卫生间'))
            toilets.append((twin['id'], '女卫生间'))
        else:
            toilets.append((rg['id'], '卫生间'))
    return dict(toilets)


def make_doors(plan):
    """A doorway from every room onto the open floor (two for long rooms), else into a reachable neighbour."""
    plan.region_grid()
    adj = adjacency(plan)
    kind = {rg['id']: rg['k'] for rg in plan.regions}
    for h in plan.halls:
        kind[h['id']] = 'hall'
    reached = {i for i, k in kind.items() if k in OPEN_K or k == 'stairs'}
    pending = [rg for rg in plan.regions if rg['k'] in ('room', 'toilet')]
    for _ in range(6):
        left = []
        for rg in pending:
            opts = []
            for j, pts in neighbours(adj, rg['id']):
                if j not in reached or kind.get(j) == 'stairs':
                    continue
                edge, runs = edge_runs(plan, rg, pts)
                run = max(runs, key=lambda ab: ab[1] - ab[0])
                if run[1] - run[0] < 1.2:
                    continue
                opts.append((0 if kind.get(j) in OPEN_K else 1, -(run[1] - run[0]), edge, run, j))
            if not opts:
                left.append(rg)
                continue
            _, negL, edge, (a, b), neighbour = min(opts)
            if -negL >= 8.5 and rg['k'] == 'room':
                cs = [a + 1.4, b - 1.4]
            else:
                cs = [(a + b) / 2]
            for c in cs:
                pts = adj[tuple(sorted((rg['id'], neighbour)))]
                plan.openings.append([rg['w']] + [r3(x) for x in boundary_opening(plan, rg, edge, c, pts)])
            reached.add(rg['id'])
        if not left:
            break
        pending = left
    return len(pending) if pending and len(left) else 0


def build(b, cfg, grid, labels, cad_texts, cad_walls):
    if cfg.get('layout') == 'dorm_sketch':
        try:
            from .dorm_layout import build_dorm
        except ImportError:
            from dorm_layout import build_dorm
        bid = next(k for k, v in CFG.items() if v is cfg)
        return build_dorm(bid, b, cfg['name']), None
    if cfg.get('layout') == 'gyhlw_measured':
        try:
            from .gyhlw_layout import build_gyhlw
        except ImportError:
            from gyhlw_layout import build_gyhlw
        return build_gyhlw(b), None
    pts = np.array([p for r in b['rings'] for p in r['pts']])
    i0, j0 = int(pts[:, 0].min() / RES) - 2, int(pts[:, 1].min() / RES) - 2
    i1, j1 = int(math.ceil(pts[:, 0].max() / RES)) + 2, int(math.ceil(pts[:, 1].max() / RES)) + 2
    w, h = i1 - i0, j1 - j0
    X0, Y0 = i0 * RES, j0 * RES

    def poly_mask(rings):
        m = np.zeros((h, w), np.uint8)
        for r in rings:
            q = np.round((np.array(r['pts']) - [X0, Y0]) / RES * 16 - 8).astype(np.int32)
            cv2.fillPoly(m, [q], 0 if r['hole'] else 1, cv2.LINE_8, shift=4)
        return m > 0
    outer = poly_mask([r for r in b['rings'] if not r['hole']])
    holes = poly_mask([{**r, 'hole': False} for r in b['rings'] if r['hole']]) if any(r['hole'] for r in b['rings']) else np.zeros((h, w), bool)
    M = outer & ~holes & (grid[j0:j1, i0:i1] == 15)
    lab, n = ndimage.label(M)
    if n > 1:
        sizes = ndimage.sum(M, lab, range(1, n + 1))
        M = np.isin(lab, [k + 1 for k, s_ in enumerate(sizes) if s_ * RES * RES >= 60])
    # a corridor drawn as an arc (CAD) joins the footprint, with the narrow gaps between it and the wings closed
    arc = cfg.get('arc')
    M_own = M.copy()
    if arc:
        GX, GY = np.meshgrid(X0 + (np.arange(w) + 0.5) * RES, Y0 + (np.arange(h) + 0.5) * RES)
        rr = np.hypot(GX - arc['c'][0], GY - arc['c'][1])
        aa = np.degrees(np.arctan2(GY - arc['c'][1], GX - arc['c'][0]))
        r0 = arc_r0(arc, aa)
        band = (rr >= r0) & (rr <= r0 + arc['depth']) & (aa >= arc['a0']) & (aa <= arc['a1'])
        k = 2 * int(round(arc.get('reach', 3.0) / RES)) + 1
        near = cv2.dilate(band.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))) > 0
        closed = cv2.morphologyEx((M | band).astype(np.uint8), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))) > 0
        M = M | band | (closed & near & (rr >= r0))
    outline = trace_outline(M, X0, Y0)
    halls = []
    for k, hc in enumerate(cfg.get('halls', [])):
        shape = {'c': hc['circle']} if 'circle' in hc else {'b': hc['rect']}
        halls.append({'id': k + 1, 'k': 'hall', 'hk': hc['kind'], 'shape': shape, 'names': hc['names'], 'kinds': hc.get('kinds')})
    # decomposition on the 0.5 m grid
    Mo = raster(outline, X0, Y0, w, h, RES)
    MXg, MYg = np.meshgrid(X0 + (np.arange(w) + 0.5) * RES, Y0 + (np.arange(h) + 0.5) * RES)
    hall_r = np.zeros((h, w), bool)
    for hl in halls:
        hall_r |= hall_mask(hl, MXg, MYg)
    fixed = arc_wings(arc) if arc else []
    # the corridor and the strip that joins it to the wings: not part of any wing's own decomposition
    taken = Mo & ~M_own if arc else np.zeros_like(Mo)
    for wg in fixed:
        u, v = local(wg, MXg, MYg)
        r = wg['r']
        taken |= (u >= r[0]) & (u <= r[2]) & (v >= r[1]) & (v <= r[3])
    wings = fixed + decompose(Mo & ~hall_r & ~taken, X0, Y0, MXg, MYg, cfg)
    plab, pn = ndimage.label(Mo)
    piece_at = lambda x, y: int(plab[min(h - 1, max(0, int((y - Y0) / RES))), min(w - 1, max(0, int((x - X0) / RES)))])
    piece_area = {k: float((plab == k).sum() * RES * RES) for k in range(1, pn + 1)}
    centroid = {}
    for k in range(1, pn + 1):
        jj, ii = np.nonzero(plab == k)
        centroid[k] = (X0 + (ii.mean() + 0.5) * RES, Y0 + (jj.mean() + 0.5) * RES)
    pieces_of = {k: centroid.get(piece_at(*wg['o']), wg['o']) for k, wg in enumerate(wings)}

    plan = Plan(X0, Y0, w * 2, h * 2, outline, halls, wings)
    layout(plan, cfg, pieces_of)
    R = plan.region_grid()

    # exits: each door of the building snapped onto the outline, its inside point a step in
    doors = []
    for d in b.get('doors', []):
        nx, ny = d['nx'], d['ny']
        tx, ty = -ny, nx
        wd = max(1.5, min(d['w'], 6.0))
        # Follow the middle of the doorway first. Looking for the first wall anywhere
        # across its width moved doors sideways onto corners and into tiny side rooms.
        hit = None
        for side in sorted(np.arange(-wd / 2, wd / 2 + Q / 4, Q / 2), key=abs):
            for back in np.arange(-0.6, 9.0, Q / 2):
                px, py = d['x'] + tx * side - nx * back, d['y'] + ty * side - ny * back
                i, j = math.floor((px - X0) / Q), math.floor((py - Y0) / Q)
                ii, jj = math.floor((px - nx * 1.6 - X0) / Q), math.floor((py - ny * 1.6 - Y0) / Q)
                if (0 <= i < plan.qw and 0 <= j < plan.qh and plan.inside[j, i]
                        and 0 <= ii < plan.qw and 0 <= jj < plan.qh and plan.inside[jj, ii]):
                    hit = (back, float(side))
                    break
            if hit:
                break
        if hit is None:
            continue
        x, y = d['x'] - nx * hit[0] + tx * hit[1], d['y'] - ny * hit[0] + ty * hit[1]
        ix, iy = x - nx * 1.6, y - ny * 1.6
        i, j = int((ix - X0) / Q), int((iy - Y0) / Q)
        reg = int(R[j, i]) if 0 <= i < plan.qw and 0 <= j < plan.qh else 0
        door = {'x': r3(x), 'y': r3(y), 'nx': nx, 'ny': ny, 'w': d['w'], 'name': d['name'], 'label': d['label'],
                'ix': r3(ix), 'iy': r3(iy), 'region': reg, 'main': bool(d.get('main') or d.get('grand') or d['w'] >= 4)}
        # a door at the top of an outdoor flight (solid in the art): you go in from the flight's foot
        if d.get('grand') in STAIR_REACH:
            door['reach'] = STAIR_REACH[d['grand']] + hit[0]
        doors.append(door)
    plan.exits = doors
    # the room behind a door is its lobby
    for d in doors:
        rg = plan.by_id(d['region'])
        if rg and rg.get('k') == 'room':
            rg['k'] = 'lobby'
    connect(plan, [d['region'] for d in doors])
    R = plan.region_grid()
    piece_of_region = {}
    for rg in plan.regions:
        x, y = world(plan.wings[rg['w']], (rg['r'][0] + rg['r'][2]) / 2, (rg['r'][1] + rg['r'][3]) / 2)
        piece_of_region[rg['id']] = piece_at(x, y)
    for hl in halls:
        sh = hl['shape']
        x, y = (sh['c'][0], sh['c'][1]) if 'c' in sh else ((sh['b'][0] + sh['b'][2]) / 2, (sh['b'][1] + sh['b'][3]) / 2)
        piece_of_region[hl['id']] = piece_at(x, y)
    for d in doors:
        d['region'] = int(R[min(plan.qh - 1, max(0, int((d['iy'] - Y0) / Q))), min(plan.qw - 1, max(0, int((d['ix'] - X0) / Q)))])
    if cfg.get('arc') and cfg.get('wings'):
        # one block per named building: each gets its own stairs (and a lift when big enough)
        names = cfg.get('stair_blocks', cfg['wings'])
        piece_area = {}
        for rg in plan.regions:
            r = rg['r']
            x, y = world(plan.wings[rg['w']], (r[0] + r[2]) / 2, (r[1] + r[3]) / 2)
            k = 1 + min(range(len(names)), key=lambda q: math.hypot(labels[names[q]]['x'] - x, labels[names[q]]['y'] - y))
            piece_of_region[rg['id']] = k
            piece_area[k] = piece_area.get(k, 0.0) + (r[2] - r[0]) * (r[3] - r[1])
    cores = make_stairs(plan, cfg, doors, piece_area, piece_of_region)
    toilets = make_toilets(plan, cores)
    make_doors(plan)

    nfl = b['floors']
    K0 = plan.kinds(0, nfl - 1)
    R = plan.R
    # reachability on the ground floor; rooms still shut get a doorway into whatever reached neighbour they touch
    unreached = []
    for _ in range(4):
        walk = np.isin(K0, [CORR, LOBBY, ROOM, DOOR, EXIT, HALL, LANDING, UP])
        lab_, _n = ndimage.label(walk)
        ex = set(lab_[K0 == EXIT].ravel()) - {0}
        reach = np.isin(lab_, list(ex)) if ex else np.zeros_like(walk)
        unreached = [rg for rg in plan.regions if rg['k'] in ('room', 'toilet', 'lobby', 'corr') and (R == rg['id']).any() and not reach[(R == rg['id']) & walk].any()]
        if not unreached:
            break
        adj = adjacency(plan)
        reached_ids = set(np.unique(R[reach]).tolist()) - {0}
        for rg in unreached:
            for j, pts in sorted(neighbours(adj, rg['id']), key=lambda jp: -len(jp[1])):
                if j not in reached_ids:
                    continue
                edge, runs = edge_runs(plan, rg, pts)
                a, bb = max(runs, key=lambda ab: ab[1] - ab[0])
                if bb - a < 1.0:
                    continue
                plan.openings.append([rg['w']] + [r3(x) for x in boundary_opening(plan, rg, edge, (a + bb) / 2, pts)])
                break
        K0 = plan.kinds(0, nfl - 1)
        R = plan.R

    # ---- names per floor
    info = {}
    for rg in plan.regions:
        m = R == rg['id']
        if not m.any():
            continue
        jj, ii = np.nonzero(m)
        info[rg['id']] = {'area': float(m.sum() * Q * Q), 'x': float(X0 + (ii.mean() + 0.5) * Q), 'y': float(Y0 + (jj.mean() + 0.5) * Q)}
    cad_name = {}
    if cfg.get('cad'):
        off = cad_offset(M, X0, Y0, w, h, cad_walls)
        for x, y, t in cad_texts:
            i, j = int((x + off[0] - X0) / Q), int((y + off[1] - Y0) / Q)
            if 0 <= i < plan.qw and 0 <= j < plan.qh and R[j, i]:
                rg = plan.by_id(int(R[j, i]))
                if rg and rg.get('k') == 'room':
                    cad_name.setdefault(rg['id'], t)
        print('  cad offset', off, 'named', len(cad_name))
    wing_of = {}
    if cfg.get('wings'):
        for i in info:
            wing_of[i] = min(cfg['wings'], key=lambda l_: math.hypot(labels[l_]['x'] - info[i]['x'], labels[l_]['y'] - info[i]['y']))
    ids = [rg['id'] for rg in plan.regions if rg['id'] in info]
    kind = {rg['id']: rg['k'] for rg in plan.regions}
    order = sorted(ids, key=lambda i: (info[i]['y'] // 12, info[i]['x']))
    counters = {}
    plain = [i for i in ids if kind[i] == 'room']
    big = sorted(plain, key=lambda q: -info[q]['area'])
    rooms = []
    for i in order:
        k = kind[i]
        per = []
        for f in range(nfl):
            if k == 'stairs':
                per.append(['stairs', '楼梯间'])
            elif k == 'toilet':
                per.append(['toilet', toilets.get(i, '卫生间')])
            elif k == 'corr':
                per.append(['corridor', '走廊'])
            elif k == 'lobby':
                per.append(['lobby', '门厅' if f == 0 else '休息区'])
            elif f == 0 and i in cad_name:
                t = cad_name[i]
                typ = next((ty for pat, ty in CAD_TYPES if re.search(pat, t)), 'office')
                if typ == 'lab' and cfg.get('wing_rooms'):
                    typ = cfg['wing_rooms'][wing_of.get(i, cfg['wings'][0])][0]
                    t = f"{cfg['wing_rooms'][wing_of.get(i, cfg['wings'][0])][1]}{t}"
                per.append([typ, t])
            elif cfg.get('wing_rooms'):
                typ, prefix = cfg['wing_rooms'][wing_of[i]]
                key = (wing_of[i], f)
                counters[key] = counters.get(key, 0) + 1
                n_ = counters[key]
                if typ == 'lecture':
                    per.append(['lecture', f'{prefix} {f + 1}0{n_}'])
                elif typ == 'office':
                    per.append(['office' if n_ % 3 else 'meeting', f'{prefix} {f + 1}0{n_} ' + ('办公室' if n_ % 3 else '会议室')])
                elif typ in WING_NAMES:
                    per.append([typ, f'{prefix}{f + 1}{n_:02d} {WING_NAMES[typ][(n_ + f) % len(WING_NAMES[typ])]}'])
                else:
                    per.append([typ, f'{prefix}{f + 1}{n_:02d}'])
            else:
                fl = cfg['floors'][min(f, len(cfg['floors']) - 1)]
                lst = fl.get('list', [])
                pos = big.index(i)
                if pos < len(lst):
                    per.append(list(lst[pos]))
                else:
                    typ, name = fl['default']
                    per.append([typ, name])
        if k == 'room' and (info[i]['area'] < 10 or i in getattr(plan, 'utility', ())):
            names = ['开水间', '设备间', '储藏间', '清洁间']
            per = [['storage', names[(i + f) % len(names)] if info[i]['area'] >= 6 else '储藏间'] for f in range(nfl)]
        rooms.append({'id': i, 'x': r3(info[i]['x']), 'y': r3(info[i]['y']), 'area': round(info[i]['area'], 1), 'f': per})
    hall_out = []
    for hl in halls:
        m = R == hl['id']
        if not m.any():
            continue
        jj, ii = np.nonzero(m)
        hall_out.append({'id': hl['id'], 'kind': hl['hk'], 'shape': hl['shape'], 'x': r3(X0 + (ii.mean() + 0.5) * Q), 'y': r3(Y0 + (jj.mean() + 0.5) * Q),
                         'names': hl['names'][:nfl]})
        if hl.get('kinds'):
            hall_out[-1]['kinds'] = hl['kinds'][:nfl]
    for d in doors:
        d.pop('region', None)
        d.pop('main', None)
    out = {
        'name': cfg['name'], 'floors': nfl, 'x0': X0, 'y0': Y0, 'w': r3(w * RES), 'h': r3(h * RES),
        'outline': outline,
        'wings': [[wg['o'][0], wg['o'][1], wg['a']] + wg['r'] for wg in wings],
        'regions': [{'id': rg['id'], 'k': rg['k'], 'w': rg['w'], 'r': rg['r']} for rg in plan.regions],
        'halls': hall_out,
        'open': plan.openings,
        'stairs': plan.stairs,
        'doors': doors,
        'rooms': rooms,
        '_unreached': [(rg['k'], [round(c, 1) for c in world(plan.wings[rg['w']], (rg['r'][0] + rg['r'][2]) / 2, (rg['r'][1] + rg['r'][3]) / 2)]) for rg in unreached] or 0,
    }
    if cfg.get('layout') == 'canteen_diagonal':
        try:
            from .canteen_layout import build_second_canteen
        except ImportError:
            from canteen_layout import build_second_canteen
        return build_second_canteen(out), None
    return out, (K0, plan)


def cad_offset(M, X0, Y0, w, h, walls):
    """Best translation (m) of the CAD walls onto the footprint outline, within ±14 m."""
    pad = int(14 / RES)
    img = np.zeros((h + 2 * pad, w + 2 * pad), np.uint8)
    for s in walls:
        q = np.array([[(x - X0) / RES + pad, (y - Y0) / RES + pad] for x, y in s])
        if (q[:, 0] < -50).all() or (q[:, 0] > w + 2 * pad + 50).all() or (q[:, 1] < -50).all() or (q[:, 1] > h + 2 * pad + 50).all():
            continue
        cv2.polylines(img, [np.round(q * 16).astype(np.int32)], False, 1, 1, cv2.LINE_8, shift=4)
    edge = (M & ~ndimage.binary_erosion(M, iterations=2)).astype(np.float32)
    res = cv2.matchTemplate(cv2.GaussianBlur(img.astype(np.float32), (5, 5), 0), cv2.GaussianBlur(edge, (5, 5), 0), cv2.TM_CCORR)
    _, _, _, loc = cv2.minMaxLoc(res)
    return [round(-(loc[0] - pad) * RES, 1), round(-(loc[1] - pad) * RES, 1)]


def draw_preview(plan, kp, bid):
    K, pl = kp
    col = np.array([[40, 40, 40], [40, 30, 30], [200, 210, 220], [170, 200, 230], [230, 220, 200], [60, 160, 60],
                    [0, 0, 255], [230, 160, 80], [190, 230, 200], [150, 190, 150], [80, 200, 240], [80, 120, 240],
                    [90, 90, 90], [70, 70, 110]], np.uint8)
    img = cv2.resize(col[K], None, fx=3, fy=3, interpolation=cv2.INTER_NEAREST)
    for rm in plan['rooms']:
        if rm['f'][0][0] in ('corridor',):
            continue
        x = int((rm['x'] - plan['x0']) / Q * 3)
        y = int((rm['y'] - plan['y0']) / Q * 3)
        cv2.putText(img, rm['f'][0][0][:4], (x - 14, y + 4), cv2.FONT_HERSHEY_PLAIN, 0.8, (0, 0, 0), 1)
    os.makedirs(P('data', 'build', 'interiors'), exist_ok=True)
    cv2.imwrite(P('data', 'build', 'interiors', f'{bid}.png'), img)
    s = 1100 / max(img.shape[:2])
    cv2.imwrite(P('data', 'build', 'interiors', f'{bid}_s.png'), cv2.resize(img, None, fx=min(1, s), fy=min(1, s), interpolation=cv2.INTER_AREA))


if __name__ == '__main__':
    main()
