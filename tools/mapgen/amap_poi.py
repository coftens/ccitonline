"""Collect Amap POIs inside the campus.

The key is a Web端 (JS API) key, so plain REST calls get USERKEY_PLAT_NOMATCH; we call REST the way the
JS SDK does (jscode + platform=JS ...). Config comes from env vars, never from files in this repo:
  AMAP_KEY, AMAP_JSCODE   Web端 key and its 安全密钥
  DIRECT_PROXY            optional, e.g. http://127.0.0.1:18941 when a Clash TUN (fake-IP) blocks amap.com
Usage: python amap_poi.py out.json"""
import json, math, os, sys, time, urllib.parse, urllib.request

PROXY = os.environ.get('DIRECT_PROXY', '')
# Campus bbox (WGS84) from OSM way 570111937, padded slightly
W, S, E, N = 119.9450, 31.6770, 119.9545, 31.6832

def creds():
    return os.environ['AMAP_KEY'], os.environ['AMAP_JSCODE']

# --- WGS84 <-> GCJ-02 ---
A, EE = 6378245.0, 0.00669342162296594323
def _tlat(x, y):
    r = -100 + 2*x + 3*y + 0.2*y*y + 0.1*x*y + 0.2*math.sqrt(abs(x))
    r += (20*math.sin(6*x*math.pi) + 20*math.sin(2*x*math.pi)) * 2/3
    r += (20*math.sin(y*math.pi) + 40*math.sin(y/3*math.pi)) * 2/3
    r += (160*math.sin(y/12*math.pi) + 320*math.sin(y*math.pi/30)) * 2/3
    return r
def _tlon(x, y):
    r = 300 + x + 2*y + 0.1*x*x + 0.1*x*y + 0.1*math.sqrt(abs(x))
    r += (20*math.sin(6*x*math.pi) + 20*math.sin(2*x*math.pi)) * 2/3
    r += (20*math.sin(x*math.pi) + 40*math.sin(x/3*math.pi)) * 2/3
    r += (150*math.sin(x/12*math.pi) + 300*math.sin(x/30*math.pi)) * 2/3
    return r
def wgs2gcj(lon, lat):
    dlat, dlon = _tlat(lon-105, lat-35), _tlon(lon-105, lat-35)
    rad = lat/180*math.pi; m = 1 - EE*math.sin(rad)**2; sm = math.sqrt(m)
    dlat = dlat*180/((A*(1-EE))/(m*sm)*math.pi); dlon = dlon*180/(A/sm*math.cos(rad)*math.pi)
    return lon+dlon, lat+dlat
def gcj2wgs(lon, lat):
    x, y = lon, lat
    for _ in range(5):
        gx, gy = wgs2gcj(x, y); x -= gx-lon; y -= gy-lat
    return x, y

opener = urllib.request.build_opener(urllib.request.ProxyHandler({'https': PROXY, 'http': PROXY} if PROXY else {}))
def call(path, **params):
    key, js = creds()
    params.update(key=key, jscode=js, platform='JS', s='rsv3', logversion='2.0', sdkversion='2.0',
                  appname='http://localhost:5173/', csid='1')
    url = 'https://restapi.amap.com' + path + '?' + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={'Referer': 'http://localhost:5173/', 'User-Agent': 'Mozilla/5.0'})
    for i in range(3):
        try:
            d = json.loads(opener.open(req, timeout=20).read())
            if d.get('status') == '1': return d
            if d.get('infocode') in ('10021', '10004'): time.sleep(2); continue
            raise RuntimeError(d.get('info'))
        except (OSError, ValueError) as e:
            err = e; time.sleep(1)
    raise err

def polygon_gcj():
    pts = [wgs2gcj(*p) for p in ((W, S), (E, S), (E, N), (W, N), (W, S))]
    return '|'.join('%.6f,%.6f' % p for p in pts)

KEYWORDS = ['楼', '公寓', '宿舍', '食堂', '餐厅', '图书', '体育', '球场', '超市', '门', '广场', '实训', '教学', '学院',
            '中心', '停车', '快递', '驿站', '医', '招待所', '湖', '桥', '雕像', '银行', '咖啡', '打印', '奶茶', '充电',
            '大道', '路', '园', '林', '馆', '厅', '室', '店', '站', '所', '处']
TYPES = ['050000', '060000', '070000', '080000', '090000', '100000', '120000', '140000', '150000', '160000', '170000', '190000', '200000']

def main(out):
    poly = polygon_gcj(); seen = {}
    jobs = [dict(keywords=k) for k in KEYWORDS] + [dict(types=t) for t in TYPES]
    for job in jobs:
        for page in range(1, 9):
            d = call('/v3/place/polygon', polygon=poly, offset=25, page=page, extensions='all', **job)
            pois = d.get('pois', [])
            for p in pois:
                if p['id'] in seen: continue
                glon, glat = map(float, p['location'].split(','))
                lon, lat = gcj2wgs(glon, glat)
                seen[p['id']] = {'id': p['id'], 'name': p['name'], 'type': p['type'], 'typecode': p['typecode'],
                                 'address': p.get('address') if isinstance(p.get('address'), str) else '',
                                 'gcj': [glon, glat], 'wgs': [round(lon, 7), round(lat, 7)],
                                 'parent': p.get('parent') if isinstance(p.get('parent'), str) else '',
                                 'photos': [ph.get('url') for ph in (p.get('photos') or [])][:3]}
            time.sleep(0.25)
            if len(pois) < 25: break
        print(job, 'total', len(seen), flush=True)
    json.dump(list(seen.values()), open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

if __name__ == '__main__':
    main(sys.argv[1])
