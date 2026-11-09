"""Flatten the DWG JSON (from dwg_parse.mjs) into polylines per layer, expanding block INSERTs.
Coordinates stay in CAD millimetres; both plan copies are kept (copy B sits at x > 1,000,000).
Usage: python cad_flatten.py db.json out.json [layer ...]"""
import json, math, sys

DEFAULT_LAYERS = ['新建筑', '水', 'ROAD', 'OUTLINE', 'GREEN']


def arc_points(c, r, a0, a1):
    if a1 < a0:
        a1 += 2 * math.pi
    n = max(8, int((a1 - a0) / (2 * math.pi) * 48))
    return [(c['x'] + r * math.cos(a0 + (a1 - a0) * i / n), c['y'] + r * math.sin(a0 + (a1 - a0) * i / n)) for i in range(n + 1)]


def main(src, out, layers):
    db = json.load(open(src, encoding='utf-8'))
    blocks = {b['name']: b for b in db['tables']['BLOCK_RECORD']['entries']}
    keep = set(layers)
    segs = {}

    def transform(p, stack):
        for ox, oy, sx, sy, rot, bx, by in reversed(stack):
            x, y = (p[0] - bx) * sx, (p[1] - by) * sy
            c, s = math.cos(rot), math.sin(rot)
            p = (ox + x * c - y * s, oy + x * s + y * c)
        return p

    def walk(ents, stack, depth, parent_layer):
        for e in ents:
            layer = e.get('layer', '0')
            if layer == '0' and parent_layer:
                layer = parent_layer
            t = e['type']
            pts = None
            if t == 'LINE':
                pts = [(e['startPoint']['x'], e['startPoint']['y']), (e['endPoint']['x'], e['endPoint']['y'])]
            elif t == 'LWPOLYLINE':
                pts = [(q['x'], q['y']) for q in e['vertices']]
                if e.get('flag', 0) & 1 and pts:
                    pts.append(pts[0])
            elif t == 'ARC':
                pts = arc_points(e['center'], e['radius'], e['startAngle'], e['endAngle'])
            elif t == 'CIRCLE':
                pts = arc_points(e['center'], e['radius'], 0, 2 * math.pi - 1e-9)
            elif t == 'SPLINE':
                cp = e.get('fitPoints') or e.get('controlPoints') or []
                pts = [(q['x'], q['y']) for q in cp]
            elif t == 'INSERT' and depth < 4 and e['name'] in blocks:
                b = blocks[e['name']]
                bp = b.get('basePoint') or {'x': 0, 'y': 0}
                frame = (e['insertionPoint']['x'], e['insertionPoint']['y'], e.get('xScale', 1), e.get('yScale', 1),
                         e.get('rotation', 0), bp['x'], bp['y'])
                walk(b.get('entities', []), stack + [frame], depth + 1, layer)
            if pts and len(pts) > 1 and layer in keep:
                segs.setdefault(layer, []).append([[round(c, 1) for c in transform(p, stack)] for p in pts])

    walk(db['entities'], [], 0, None)
    json.dump(segs, open(out, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print({k: len(v) for k, v in segs.items()})


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], sys.argv[3:] or DEFAULT_LAYERS)
