"""Download 720yun cube faces (outdoor scenes) and stitch 360° strips (left|front|right|back); indoor scenes get
only the preview. Reference-only: panoramas belong to their authors and are never shipped with the game.
Input: the tour page HTML (krpano XML is embedded) and its __INITIAL_STATE__ data saved as JSON.
Usage: python pano720.py tour.html tour.json outdir   (env DIRECT_PROXY as in amap_poi.py)"""
import json, re, sys, os, io, time
from PIL import Image
PROXY = {'https': os.environ.get('DIRECT_PROXY', '')}
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130 Safari/537.36', 'Referer': 'https://www.720yun.com/'}
INDOOR = {'图书馆一楼', '图书馆二楼', '1栋男生宿舍', 'ICT行业创新基地', '新松机器人实训场地', '餐厅A', '餐厅B', '餐厅C', '健身房', '乒乓房', '羽毛球馆', '宿舍A', '宿舍B'}

def get(url):
    # urllib trips the CDN bot check; curl passes it.
    import subprocess
    for i in range(3):
        proxy = ['-x', PROXY['https']] if PROXY['https'] else []
        r = subprocess.run(['curl', '-sS', '-m', '30', *proxy, '-A', UA['User-Agent'],
                            '-H', 'Referer: ' + UA['Referer'], url], capture_output=True)
        if r.returncode == 0 and r.stdout[:2] == bytes([0xFF, 0xD8]):
            return r.stdout
        time.sleep(1)
    raise OSError('download failed: %s rc=%s head=%r' % (url, r.returncode, r.stdout[:40]))

def scenes(html_path):
    s = open(html_path, encoding='utf-8', errors='replace').read()
    for m in re.finditer(r'<scene name="s_(\d+)" pano_id="(\d+)" scene_id="\d+">(.*?)</scene>', s, re.S):
        body = m.group(3)
        mob = re.search(r'%\$(cdnDomain\d+)%(/[^"]*?)mobile_%s\.jpg', body)
        prev = re.search(r'<preview url="%\$(cdnDomain\d+)%([^"]+)"', body)
        yield m.group(1), m.group(2), mob, prev

def host(dom): return 'https://ssl-panoimg%s.720static.com' % dom.replace('cdnDomain', '')

def main(html_path, tour_json, out):
    names = {str(sc['id']): sc['name'] for sc in json.load(open(tour_json, encoding='utf-8'))['product']['config']['scenes']}
    os.makedirs(out, exist_ok=True)
    index = []
    for sid, pid, mob, prev in scenes(html_path):
        name = names.get(sid, sid)
        outdoor = name not in INDOOR
        rec = {'scene_id': sid, 'pano_id': pid, 'name': name, 'outdoor': outdoor}
        try:
            if outdoor and mob:
                base = host(mob.group(1)) + mob.group(2)
                faces = {f: Image.open(io.BytesIO(get(base + 'mobile_%s.jpg' % f))).convert('RGB') for f in 'lfrbud'}
                n = faces['f'].width
                strip = Image.new('RGB', (n * 4, n))
                for i, f in enumerate('lfrb'): strip.paste(faces[f], (i * n, 0))
                strip.save(os.path.join(out, f'{sid}_{name}_环视.jpg'), quality=88)
                for f, im in faces.items(): im.save(os.path.join(out, f'{sid}_{f}.jpg'), quality=90)
                rec['face_px'] = n
            elif prev:
                data = get(host(prev.group(1)) + prev.group(2))
                open(os.path.join(out, f'{sid}_{name}_preview.jpg'), 'wb').write(data)
            rec['ok'] = True
        except Exception as e:
            rec['ok'] = False; rec['error'] = str(e)[:120]
        print(json.dumps(rec, ensure_ascii=False), flush=True)
        index.append(rec)
    json.dump(index, open(os.path.join(out, 'index.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

if __name__ == '__main__':
    main(*sys.argv[1:4])
