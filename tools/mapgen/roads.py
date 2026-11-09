"""Road/path extraction from every source we have, in the world grid (0.5 m cells, see build_world.py).

  cad_lines()        CAD copy A linework of the paving-related layers, rasterised 1 cell wide
  cad_thin()         "thin" free space between CAD lines = road/path/paving strips (with real widths)
  amap_centre()      Amap style=8 overlay strokes → skeleton (centre lines of lanes Amap knows)
  osm_centre()       OSM highway centre lines, by class

Run directly to write a comparison overlay:  python roads.py out_dir
"""
import json, math, os, sys
import cv2
import numpy as np
from scipy import ndimage
from skimage.morphology import skeletonize

sys.path.insert(0, os.path.dirname(__file__))
from build_world import (P, GW, GH, RES, OSM, CAMPUS_WAY, ll2g, cad2ll, pts_px, fill, stroke, disk, drop_small)  # noqa: E402

CAD_PAVING_LAYERS = ['ROAD', '设计', '铺地', 'GREEN']


def z():
    return np.zeros((GH, GW), np.uint8)


def cad_lines(layers=CAD_PAVING_LAYERS, path=None):
    segs = json.load(open(path or P('data', 'build', 'cad_segs_all.json'), encoding='utf-8'))
    out = {}
    for layer in layers:
        m = z()
        for s in segs.get(layer, []):
            if all(p[0] < 950000 for p in s):                      # copy A only
                cv2.polylines(m, [pts_px([cad2ll(*p) for p in s])], False, 1, 1, cv2.LINE_8, shift=4)
        out[layer] = m
    return out


def cad_thin(lines, max_width_m=14.0, gap_m=1.0):
    """Free space between lines that is narrower than max_width_m: roads, paths and paved strips."""
    wall = cv2.dilate(lines, disk(gap_m / RES / 2 + 0.5))           # close small drawing gaps
    free = (wall == 0).astype(np.uint8)
    r = max_width_m / RES / 2
    wide = cv2.morphologyEx(free, cv2.MORPH_OPEN, disk(r))
    thin = (free > 0) & (wide == 0)
    thin = cv2.dilate(thin.astype(np.uint8), disk(gap_m / RES / 2 + 0.5)) & ~(wide > 0)   # give back the line cells
    return drop_small(thin > 0, 20 / RES ** 2)


def amap_strokes():
    """Lane (light grey-beige, campus/minor roads) and yellow (city roads) strokes of the Amap overlay, on the grid.
    Stroke colours sampled 2026-11-02: lanes (222,222,209)/(227,227,215), city roads (241,224,168)/(240,220,101);
    pure white is label halo."""
    im = cv2.imread(P('data', 'sources', 'amap_roads_z18.png'), cv2.IMREAD_UNCHANGED)
    im = cv2.resize(im, (GW, GH), interpolation=cv2.INTER_LINEAR)
    b, g, r, a = [im[..., i].astype(int) for i in range(4)]
    white = (a > 150) & (r >= 195) & (r <= 235) & (abs(r - g) < 6) & (r - b >= 5) & (r - b <= 25)
    yellow = (a > 150) & (r > 230) & (g > 200) & (b < 185) & (r - b > 50)
    return white, yellow


def amap_centre():
    white, yellow = amap_strokes()
    out = {}
    for name, m in (('white', white), ('yellow', yellow)):
        m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_CLOSE, disk(1.5))
        lab, n = ndimage.label(m)
        # labels are short blobs; real strokes are long: keep components whose bbox diagonal is > 25 m
        sl = ndimage.find_objects(lab)
        keep = np.zeros(n + 1, bool)
        for i, s in enumerate(sl, 1):
            h, w = s[0].stop - s[0].start, s[1].stop - s[1].start
            keep[i] = math.hypot(h, w) * RES > 25
        out[name] = skeletonize(keep[lab])
    return out


def osm_centre(osm=None):
    import glob
    osm = osm or OSM(sorted(glob.glob(P('data', 'sources', 'osm_area_*.json')))[-1])
    out = {}
    for wid, w in osm.ways.items():
        t = w.get('tags', {})
        hw = t.get('highway')
        if not hw or t.get('tunnel') in ('yes', 'culvert') or t.get('layer', '0').startswith('-'):
            continue
        pts = osm.coords(w)
        if len(pts) < 2:
            continue
        m = out.setdefault(hw, z())
        cv2.polylines(m, [pts_px(pts)], False, 1, 1, cv2.LINE_8, shift=4)
    return out


def main(out_dir):
    os.makedirs(out_dir, exist_ok=True)
    sat = cv2.resize(cv2.imread(P('data', 'sources', 'amap_sat_z18.jpg')), (GW, GH), interpolation=cv2.INTER_AREA)
    base = (sat * 0.35).astype(np.uint8)
    lines = cad_lines()
    all_lines = np.zeros_like(lines['ROAD'])
    for m in lines.values():
        all_lines |= m
    thin = cad_thin(all_lines)
    np.save(os.path.join(out_dir, 'cad_thin.npy'), thin)
    am = amap_centre()
    om = osm_centre()
    img = base.copy()
    img[thin] = (img[thin] * 0.4 + np.array([200, 120, 40]) * 0.6).astype(np.uint8)     # CAD thin: blue
    img[all_lines > 0] = (150, 150, 150)
    osm_any = np.zeros_like(all_lines)
    for hw, m in om.items():
        osm_any |= m
    img[cv2.dilate(osm_any, np.ones((3, 3), np.uint8)) > 0] = (60, 60, 255)            # OSM: red
    img[cv2.dilate(am['white'].astype(np.uint8), np.ones((2, 2), np.uint8)) > 0] = (0, 255, 255)   # Amap: yellow
    img[am['yellow']] = (0, 160, 255)
    cv2.imwrite(os.path.join(out_dir, 'road_sources.png'), img)
    h, w = img.shape[:2]
    for name, (x0, y0) in {'nw': (0, 0), 'ne': (w // 2, 0), 'sw': (0, h // 2), 'se': (w // 2, h // 2)}.items():
        cv2.imwrite(os.path.join(out_dir, f'road_sources_{name}.jpg'), img[y0:y0 + h // 2 + 60, x0:x0 + w // 2 + 60], [cv2.IMWRITE_JPEG_QUALITY, 82])
    np.save(os.path.join(out_dir, 'amap_white.npy'), am['white'])
    print('thin cells', int(thin.sum()), 'amap skel', int(am['white'].sum()), int(am['yellow'].sum()), 'osm', {k: int(v.sum()) for k, v in om.items()})


if __name__ == '__main__':
    main(sys.argv[1])
