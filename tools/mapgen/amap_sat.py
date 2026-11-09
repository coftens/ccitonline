"""Mosaic Amap satellite tiles (style=6, GCJ-02) over the campus, then shift into WGS84 so it overlays OSM/CAD.
Reference-only imagery: used for tracing/prop placement, never shipped with the game.
z18 is the finest level with imagery here (z19 tiles are "此区域无卫星图" placeholders).
Usage: python amap_sat.py 18 out.jpg [style]   (env DIRECT_PROXY as in amap_poi.py)
style 6 = satellite (default), 8 = road/label overlay (transparent PNG; shows campus lanes Amap knows)."""
import io, math, os, sys, json, urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
from amap_poi import wgs2gcj, gcj2wgs

PROXY = os.environ.get('DIRECT_PROXY', '')
opener = urllib.request.build_opener(urllib.request.ProxyHandler({'https': PROXY, 'http': PROXY} if PROXY else {}))
W, S, E, N = 119.9445, 31.6766, 119.9550, 31.6835   # WGS84 bbox, padded around campus

def gpx(lon, lat, z):
    n = 256 * 2 ** z
    x = (lon + 180) / 360 * n
    y = (1 - math.log(math.tan(math.radians(lat)) + 1 / math.cos(math.radians(lat))) / math.pi) / 2 * n
    return x, y

def tile(z, x, y, cache, style=6):
    p = os.path.join(cache, f'{z}_{x}_{y}.jpg' if style == 6 else f's{style}_{z}_{x}_{y}.png')
    if not os.path.exists(p):
        url = f'https://webst0{1 + (x + y) % 4}.is.autonavi.com/appmaptile?style={style}&x={x}&y={y}&z={z}'
        data = opener.open(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0', 'Referer': 'https://www.amap.com/'}), timeout=20).read()
        open(p, 'wb').write(data)
    return Image.open(p).convert('RGB' if style == 6 else 'RGBA')

def main(z, out, style=6):
    z, style = int(z), int(style); cache = os.path.join(os.path.dirname(out), 'tiles'); os.makedirs(cache, exist_ok=True)
    # Request the GCJ bbox so the mosaic covers the WGS bbox after shifting.
    gw, gs = wgs2gcj(W, S); ge, gn = wgs2gcj(E, N)
    x0, y0 = gpx(gw, gn, z); x1, y1 = gpx(ge, gs, z)
    tx0, ty0, tx1, ty1 = int(x0 // 256), int(y0 // 256), int(x1 // 256), int(y1 // 256)
    coords = [(x, y) for y in range(ty0, ty1 + 1) for x in range(tx0, tx1 + 1)]
    with ThreadPoolExecutor(8) as pool:
        ims = list(pool.map(lambda c: tile(z, c[0], c[1], cache, style), coords))
    mos = Image.new('RGB' if style == 6 else 'RGBA', ((tx1 - tx0 + 1) * 256, (ty1 - ty0 + 1) * 256))
    for (x, y), im in zip(coords, ims):
        mos.paste(im, ((x - tx0) * 256, (y - ty0) * 256))
    mos = mos.crop((int(x0 - tx0 * 256), int(y0 - ty0 * 256), int(x1 - tx0 * 256), int(y1 - ty0 * 256)))
    mos.save(out, quality=92) if style == 6 else mos.save(out)
    # The crop's corners are GCJ (gw,gn)-(ge,gs) == WGS (W,N)-(E,S) up to the near-constant local offset.
    meta = {'zoom': z, 'style': style, 'wgs_bbox': [W, S, E, N], 'gcj_bbox': [gw, gs, ge, gn], 'size': mos.size,
            'm_per_px': 156543.03392 * math.cos(math.radians((S + N) / 2)) / 2 ** z, 'tiles': len(coords)}
    json.dump(meta, open(out + '.json', 'w'), indent=1)
    print(meta)

if __name__ == '__main__':
    main(*sys.argv[1:4])
