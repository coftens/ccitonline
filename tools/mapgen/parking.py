"""Painted parking (第六批 用户 #32 红框): stall geometry, the asphalt it needs and the cars parked in it.

manual.yaml `parking_m`, three kinds of entry (world metres, x east, y south):

  lot:      a car park — `lot` / `drive` rectangles become parking asphalt (the drive crosses the sidewalk to the road);
            `rows`: stall rows, each a line `from`→`to` with stalls `depth` m deep on side `dir` (N/S/E/W), `w` m wide
  onstreet: stalls painted inside a carriageway along a kerb: `y` = kerb line, `x` = [[x0, x1], …] runs, stalls
            `depth` m out from the kerb on side `dir`, `len` m long; `bus` runs get 12 m bus bays
  bays:     saw-tooth bays cut into the verge on the east side of a curved road: `at` centres, `len` m each; the
            stalls (`depth` m, `w` m wide, axis-aligned) start at the kerb, the sidewalk is moved behind them

layout() returns (parking mask, extra sidewalk mask, stalls, cars). A stall is {'poly': 4 corners, 'open': index of
the edge left unpainted (the aisle side) or -1}; cars are prop dicts (t: car, o/s heading, v catalogue variant).
"""
import math
import numpy as np
from scipy import ndimage

# apps/client/src/art/vehicles.ts VEHICLES: indices by kind, and how often each kind turns up
SEDANS, SUVS, LUX, SPORT, MINIBUS, BUS = range(0, 8), range(8, 13), range(13, 16), range(16, 18), range(18, 20), range(20, 22)
CAR_LEN = {'sedan': 4.5, 'suv': 4.75, 'lux': 5.1, 'sport': 4.4, 'minibus': 7.0, 'bus': 11.0}


def _rand(*k):
    h = 2166136261
    for v in k:
        h = (h ^ (int(round(v * 100)) & 0xffffffff)) * 16777619 & 0xffffffff
    return h / 2 ** 32


def _pick_car(r):
    if r < 0.58:
        return SEDANS[int(r / 0.58 * len(SEDANS)) % len(SEDANS)], 'sedan'
    if r < 0.84:
        return SUVS[int((r - 0.58) / 0.26 * len(SUVS)) % len(SUVS)], 'suv'
    if r < 0.96:
        return LUX[int((r - 0.84) / 0.12 * len(LUX)) % len(LUX)], 'lux'
    return SPORT[int((r - 0.96) / 0.04 * len(SPORT)) % len(SPORT)], 'sport'


def _rect(mask, x0, y0, x1, y1, res):
    mask[max(0, int(round(y0 / res))):max(0, int(round(y1 / res))), max(0, int(round(x0 / res))):max(0, int(round(x1 / res)))] = True


def layout(spec, road, res, occupancy=0.62):
    shape = road.shape
    park = np.zeros(shape, bool)
    side = np.zeros(shape, bool)
    stalls, cars = [], []

    def car_in(cx, cy, along_x, seed, length, width, facing=None):
        """a car centred in a stall whose long axis runs along x (along_x) or y"""
        r = _rand(cx, cy, seed)
        if r > occupancy:
            return
        v, kind = _pick_car(_rand(cy, cx, seed + 1))
        L = CAR_LEN[kind]
        if L > length - 0.3:
            v, kind, L = SEDANS[0], 'sedan', CAR_LEN['sedan']
        s = facing if facing is not None else (1 if _rand(cx, seed, cy) < 0.5 else -1)
        if along_x:
            cars.append({'t': 'car', 'x': round(cx, 2), 'y': round(cy + width / 2, 2), 'o': 'h', 's': s, 'v': v})
        else:
            cars.append({'t': 'car', 'x': round(cx, 2), 'y': round(cy + L / 2, 2), 'o': 'v', 's': s, 'v': v})

    for k, e in enumerate(spec):
        if 'lot' in e:
            for key in ('lot', 'drive'):
                if key in e:
                    (x0, y0), (x1, y1) = e[key]
                    pad = 0.5 if key == 'lot' else 0               # the outer stall lines sit on asphalt, not on the kerb
                    _rect(park, x0 - pad, y0 - pad, x1 + pad, y1 + pad, res)
            for row in e.get('rows', []):
                (ax, ay), (bx, by) = row['from'], row['to']
                d, w, dr = row.get('depth', 5.5), row.get('w', 2.5), row['dir']
                L = math.hypot(bx - ax, by - ay)
                ux, uy = (bx - ax) / L, (by - ay) / L
                nx, ny = {'N': (0, -1), 'S': (0, 1), 'E': (1, 0), 'W': (-1, 0)}[dr]
                n = int(L // w)
                off = (L - n * w) / 2
                for i in range(n):
                    t0, t1 = off + i * w, off + (i + 1) * w
                    p0 = (ax + ux * t0, ay + uy * t0)
                    p1 = (ax + ux * t1, ay + uy * t1)
                    poly = [p0, p1, (p1[0] + nx * d, p1[1] + ny * d), (p0[0] + nx * d, p0[1] + ny * d)]
                    stalls.append({'poly': [[round(x, 2), round(y, 2)] for x, y in poly], 'open': 2})
                    cx, cy = (p0[0] + p1[0]) / 2 + nx * d / 2, (p0[1] + p1[1]) / 2 + ny * d / 2
                    # nose in towards the row's back line, or reversed in
                    car_in(cx, cy, abs(nx) > 0.5, k * 7 + i, d, w)
        elif 'onstreet' in e:
            o = e['onstreet']
            ky, d, ln = o['y'], e.get('depth', 2.4), e.get('len', 6.0)
            sgn = -1 if o.get('dir', 'N') == 'N' else 1
            y0, y1 = sorted((ky, ky + sgn * d))
            for runs, bay, bus in ((o.get('x', []), ln, False), (o.get('bus', []), 12.0, True)):
                for x0, x1 in runs:
                    n = int((x1 - x0) // bay)
                    off = (x1 - x0 - n * bay) / 2
                    for i in range(n):
                        a, b = x0 + off + i * bay, x0 + off + (i + 1) * bay
                        yy0, yy1 = (y0 - 0.3, y1) if bus else (y0, y1)
                        stalls.append({'poly': [[round(a, 2), round(yy0, 2)], [round(b, 2), round(yy0, 2)],
                                                [round(b, 2), round(yy1, 2)], [round(a, 2), round(yy1, 2)]], 'open': -1})
                        cx, cy = (a + b) / 2, (yy0 + yy1) / 2
                        if bus:
                            if _rand(cx, k, 3) < 0.75:
                                v = BUS[int(_rand(cx, 5) * len(BUS)) % len(BUS)]
                                cars.append({'t': 'car', 'x': round(cx, 2), 'y': round(yy1 - 0.15, 2), 'o': 'h', 's': 1, 'v': v})
                        else:
                            # parked with the traffic: the south kerb's lane runs east
                            car_in(cx, cy, True, k * 11 + i, bay, d - 0.3, facing=1 if sgn < 0 else -1)
        elif 'bays' in e:
            b = e['bays']
            d, w = e.get('depth', 5.5), e.get('w', 2.6)
            dist = ndimage.distance_transform_edt(~road) * res
            gy, gx = np.mgrid[0:shape[0], 0:shape[1]]
            for j, ((cx, cy), ln) in enumerate(zip(b['at'], b['len'])):
                ya, yb = cy - ln / 2, cy + ln / 2
                win = (gy * res >= ya) & (gy * res < yb) & (np.abs(gx * res - cx) < 18)
                kerb = {}
                start = max(0, int((cx - 18) / res))
                for row in range(int(ya / res), int(yb / res)):
                    xs = np.flatnonzero(road[row, start:int((cx + 18) / res)])
                    if len(xs):
                        kerb[row] = (start + xs.max() + 1) * res
                if not kerb:
                    continue
                kx_row = np.full(shape[0], -1.0)
                for row, kx in kerb.items():
                    kx_row[row] = kx
                east = gx * res >= kx_row[gy] - 1e-6
                band = win & east & (kx_row[gy] >= 0)
                park |= band & (dist <= d + 0.3)
                ext = (gy * res >= ya - 3) & (gy * res < yb + 3) & (np.abs(gx * res - cx) < 18) & (gx * res > cx - 6)
                side |= ext & (dist > d + 0.3) & (dist <= d + 2.8)
                n = int(ln // w)
                off = (ln - n * w) / 2
                for i in range(n):
                    s0, s1 = ya + off + i * w, ya + off + (i + 1) * w
                    kxs = [kerb[r] for r in range(int(s0 / res), int(s1 / res)) if r in kerb]
                    if not kxs:
                        continue
                    kx = max(kxs) + 0.2
                    stalls.append({'poly': [[round(kx, 2), round(s0, 2)], [round(kx + d, 2), round(s0, 2)],
                                            [round(kx + d, 2), round(s1, 2)], [round(kx, 2), round(s1, 2)]], 'open': 3})
                    car_in(kx + d / 2, (s0 + s1) / 2, True, k * 13 + j * 5 + i, d, w - 0.5)
    return park, side, stalls, cars
