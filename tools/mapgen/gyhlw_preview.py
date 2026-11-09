"""Readable floor-plan previews for Industrial Internet Building only.

The preview shows authored facility/furniture symbols without running the shared
collision renderer. It is a diagram of the game data, not a photograph.
"""
from pathlib import Path
import math


_ITEM_SIZES = {
    'office_desk': (1.4, .7), 'office_long_table': (1.15, 2.5),
    'office_desk_e': (.7, 1.4), 'office_long_table_e': (1.15, 2), 'pc_e': (.6, 1.3), 'stool_e': (.45, .45),
    'stool': (.45, .45), 'pc': (1.3, .6), 'printer': (.6, .5),
    'desk2': (1.2, .5), 'meeting': (3.6, 1.3), 'table4': (1.5, .8),
    'cabinet': (.9, .45), 'cubicle': (1.6, 1.3), 'washbasin': (1.6, .5),
    'urinal': (.45, .32), 'sink': (1.2, .6), 'stall': (1.0, 1.3),
    'toilet': (.7, 1.0), 'toilet_bowl': (.7, 1.0), 'wc_cubicle': (1.6, 1.3),
}


def draw_preview(plan, root):
    from PIL import Image, ImageDraw, ImageFont

    folder = Path(root) / 'data/build/interiors'
    folder.mkdir(parents=True, exist_ok=True)
    font_path = 'C:/Windows/Fonts/msyh.ttc'
    font = ImageFont.truetype(font_path, 12)
    small = ImageFont.truetype(font_path, 10)
    heading = ImageFont.truetype(font_path, 18)
    scale, margin, top, legend_w = 15, 22, 64, 240
    colours = {'room': '#eee4d0', 'toilet': '#d7eeee', 'lobby': '#ece7db',
               'stairs': '#d2dec4', 'corr': '#f5f0e3', 'hall': '#eee4d0'}
    measured = {1, 2, 3, 9}

    for f in [0, 1, 2, 3, 7, 8, 9, 10]:
        if f >= plan.get('floors', 11):
            continue
        current = next((lv for lv in plan.get('levels', []) if lv['from'] <= f <= lv['to']), plan)
        pts = [p for ring in current['outline'] for p in ring['pts']]
        x0, y0 = min(p[0] for p in pts)-1, min(p[1] for p in pts)-1
        width = max(p[0] for p in pts)-x0+1
        height = max(p[1] for p in pts)-y0+1
        canvas_w = math.ceil(width*scale)+margin*2+legend_w
        canvas_h = max(570, math.ceil(height*scale)+top+35)
        image = Image.new('RGB', (canvas_w, canvas_h), '#f8f6f0')
        draw = ImageDraw.Draw(image)
        point = lambda x, y: (margin+(x-x0)*scale, top+(y-y0)*scale)
        rect = lambda r: (*point(r[0], r[1]), *point(r[2], r[3]))
        evidence = '疏散图配准' if f in measured else '几何推演'
        draw.text((margin, 14), f'工业互联网大楼 · {f+1}F', font=heading, fill='#233441')
        draw.text((margin, 40), f'{evidence} · 用户确认楼层用途 · 设施/家具为游戏示意', font=small, fill='#647078')

        mask = Image.new('L', image.size, 0)
        md = ImageDraw.Draw(mask)
        for ring in current['outline']:
            md.polygon([point(*p) for p in ring['pts']], fill=0 if ring['hole'] else 255)
        layer = Image.new('RGB', image.size, '#eeede6')
        ld = ImageDraw.Draw(layer)
        rooms = {room['id']: room for room in current.get('rooms', [])}
        regions = {region['id']: region for region in current['regions']}

        def room_info(room):
            names = room.get('f', [])
            return names[min(f, len(names)-1)] if names else ('room', str(room['id']))

        for region in reversed(current['regions']):
            info = room_info(rooms[region['id']]) if region['id'] in rooms else ('', '')
            fill = '#dbe9df' if info[0] == 'balcony' else colours.get(region['k'], '#eee4d0')
            ld.rectangle(rect(region['r']), fill=fill, outline='#7b7669', width=2)
        for opening in current.get('open', []):
            ld.rectangle(rect(opening[1:]), fill='#f6edbe')

        # Stair flights and the two cars of each measured lift bank.
        for stair in current.get('stairs', []):
            for key, colour in [('land', '#d8e5c9'), ('up', '#a9d0b0'), ('down', '#dbc09f')]:
                r = stair[key]
                ld.rectangle(rect(r), fill=colour, outline='#596b57')
                if key != 'land':
                    for y in range(round(rect(r)[1])+5, round(rect(r)[3])-2, 6):
                        ld.line((rect(r)[0]+2, y, rect(r)[2]-2, y), fill='#71816b')
            lift = stair.get('lift')
            if not lift:
                continue
            a, b, c, e = lift['r']
            mid = (b+e)/2
            facing = lift.get('facing', [1, 0])
            ld.rectangle(rect(lift['r']), fill='#b8c6d0', outline='#4e6675', width=2)
            for i, (lo, hi) in enumerate([(b, mid), (mid, e)], 1):
                rr = rect([a+.14, lo+.14, c-.14, hi-.14])
                ld.rectangle(rr, fill='#e5edf2', outline='#68808f', width=1)
                ld.line((rr[0]+3, rr[1]+3, rr[2]-3, rr[3]-3), fill='#b6c5cf')
                ld.line((rr[2]-3, rr[1]+3, rr[0]+3, rr[3]-3), fill='#b6c5cf')
                edge = rect(lift['r'])[2] if facing[0] > 0 else rect(lift['r'])[0]
                cy = (rr[1]+rr[3])/2
                ld.line((edge, cy-8, edge, cy+8), fill='#37596e', width=4)
                ld.line((edge-3, cy, edge+3, cy), fill='#f8fafb', width=1)
                ld.text(((rr[0]+rr[2])/2, cy), '电梯'+str(i), anchor='mm', font=small, fill='#355265')

        authored = [p for p in current.get('furnishings', []) if p.get('from', 0) <= f <= p.get('to', plan.get('floors', 11)-1)]
        items = [item for patch in authored for item in patch.get('items', [])]

        def item_symbol(item):
            kind = item['t']
            w, depth = _ITEM_SIZES.get(kind, (.65, .65))
            cx, cy = point(item['x'], item['y'])
            rr = (cx-w*scale/2, cy-depth*scale/2, cx+w*scale/2, cy+depth*scale/2)
            if kind in ('stool', 'stool_e', 'chair'):
                ld.ellipse(rr, fill='#b69b7a', outline='#735d48')
            elif kind in ('cubicle', 'wc_cubicle', 'stall', 'toilet', 'toilet_bowl'):
                ld.rectangle(rr, fill='#f5fcfc', outline='#779b9b')
                inset = 3
                ld.ellipse((rr[0]+inset, rr[1]+inset, rr[2]-inset, rr[3]-inset), fill='#ffffff', outline='#75929b')
                ld.rectangle((cx-w*scale*.28, rr[1]+1, cx+w*scale*.28, rr[1]+4), fill='#dae8e8', outline='#75929b')
            elif kind in ('washbasin', 'sink'):
                ld.rectangle(rr, fill='#c7e0df', outline='#6d999b')
                for dx in [-.3, .3]:
                    ld.ellipse((cx+dx*scale-3, cy-2, cx+dx*scale+3, cy+2), fill='#f4fafa', outline='#749497')
            elif kind == 'urinal':
                ld.ellipse(rr, fill='#f9ffff', outline='#79999a')
            elif kind == 'printer':
                ld.rectangle(rr, fill='#4e6470', outline='#2d4450')
                ld.rectangle((rr[0]+2, rr[1]-2, rr[2]-2, cy), fill='#fbfbf5', outline='#7b8d92')
            elif kind in ('pc', 'pc_e'):
                ld.rectangle(rr, fill='#cdb988', outline='#8c7955')
                ld.rectangle((rr[0]+3, rr[1]+1, rr[2]-3, cy+1), fill='#6d9ba9', outline='#405e6a')
            else:
                fill = '#a7c9a2' if kind in ('office_long_table', 'office_long_table_e') else '#e3bd57' if kind in ('office_desk', 'office_desk_e') else '#d7c4a3'
                ld.rectangle(rr, fill=fill, outline='#6c7958' if kind in ('office_long_table', 'office_long_table_e') else '#977e40')
                if kind in ('office_long_table', 'office_long_table_e') and item.get('v', 0) == 0:
                    ld.rectangle((cx-4, cy-5, cx+4, cy+3), fill='#4e6470', outline='#2d4450')
                    ld.rectangle((cx-3, cy-8, cx+3, cy-3), fill='#fbfbf5', outline='#7b8d92')
                if kind in ('office_desk', 'office_desk_e'):
                    ld.rectangle((cx-4, cy-3, cx+4, cy), fill='#6d9ba9', outline='#405e6a')
                    if kind == 'office_desk_e':
                        ld.ellipse((rr[0]-9, cy-3, rr[0]-3, cy+3), fill='#b69b7a', outline='#735d48')
                    else:
                        ld.ellipse((cx-3, rr[3]+1, cx+3, rr[3]+5), fill='#b69b7a', outline='#735d48')

        # If facility items have not yet been authored, keep both WC rooms visibly equipped.
        for rid in (11, 12):
            region = regions.get(rid)
            if not region:
                continue
            a, b, c, e = region['r']
            fixture_items = [it for it in items if it['t'] in ('cubicle', 'wc_cubicle', 'stall', 'toilet', 'toilet_bowl', 'urinal', 'washbasin', 'sink') and a <= it['x'] <= c and b <= it['y'] <= e]
            if not fixture_items:
                for y in (230.3, 232.0, 233.7, 235.4):
                    item_symbol({'t': 'cubicle', 'x': a+1.0, 'y': y})
                item_symbol({'t': 'washbasin', 'x': c-1.1, 'y': 236.7})
        # The preview does not execute shared furnishing. Show a sparse computer
        # arrangement for automatic computer rooms, labelled as schematic above.
        replaced_all = any(patch.get('rooms') is None for patch in authored)
        replaced_rooms = {rid for patch in authored for rid in patch.get('rooms', [])}
        for room in current.get('rooms', []):
            kind, _ = room_info(room)
            if kind != 'computer' or replaced_all or room['id'] in replaced_rooms:
                continue
            region = regions.get(room['id'])
            if not region:
                continue
            a, b, c, e = region['r']
            xs = [a+2.0+i*2.4 for i in range(max(0, int((c-a-3.0)/2.4)))]
            ys = [b+2.8+i*2.0 for i in range(max(0, int((e-b-4.0)/2.0)))]
            for x in xs:
                for y in ys:
                    # A priority overlay (balcony/entry) retains its own floor.
                    owner = next((rg['id'] for rg in current['regions'] if rg['k'] != 'corr' and
                                  rg['r'][0] <= x <= rg['r'][2] and rg['r'][1] <= y <= rg['r'][3]), None)
                    if owner == room['id']:
                        item_symbol({'t': 'pc', 'x': x, 'y': y})
        for item in items:
            item_symbol(item)

        image.paste(layer, mask=mask)
        # Keep the main furniture area visible: names sit against the north edge;
        # narrow cores carry their full names in the right-side key.
        names = []
        for room in current.get('rooms', []):
            kind, name = room_info(room)
            if kind == 'corridor':
                continue
            region = regions.get(room['id'])
            if not region:
                continue
            a, b, c, e = region['r']
            name = name.replace(f'{f+1}F ', '')
            if kind in ('stairs', 'lobby', 'toilet') or '1010' in name:
                names.append((room['id'], name))
            label = name
            room_width = (c-a)*scale-8
            if kind in ('stairs', 'lobby') or room_width < 42:
                continue
            if '卫生间' in name:
                label = '卫生间'
            while draw.textbbox((0, 0), label, font=small)[2] > room_width and len(label) > 2:
                label = label[:-1]
            px, py = point((a+c)/2, b+.65)
            bounds = draw.textbbox((px, py), label, anchor='mt', font=small)
            draw.rounded_rectangle((bounds[0]-3, bounds[1]-1, bounds[2]+3, bounds[3]+1), radius=2, fill='#f9f7ed')
            draw.text((px, py), label, anchor='mt', font=small, fill='#374552')

        lx = canvas_w-legend_w+5
        draw.line((lx-12, top, lx-12, canvas_h-24), fill='#ddd8c9')
        draw.text((lx, top), '设施与家具', font=font, fill='#30434c')
        key_rows = [('#c7e0df', '卫生间：隔间 / 马桶 / 洗手台'), ('#b8c6d0', '电梯：每组上下两个轿厢'),
                    ('#e3bd57', '黄色：办公桌'), ('#a7c9a2', '绿色：打印机长桌'),
                    ('#6d9ba9', '蓝屏：机房电脑'), ('#4e6470', '深灰：打印机'),
                    ('#b69b7a', '圆形：凳子'), ('#dbe9df', '浅绿：小阳台')]
        ly = top+27
        for colour, name in key_rows:
            draw.rectangle((lx, ly+2, lx+13, ly+13), fill=colour, outline='#8e9689')
            draw.text((lx+21, ly), name, font=small, fill='#44545c')
            ly += 21
        draw.text((lx, ly+12), '房间与空间', font=font, fill='#30434c')
        draw.text((lx, ly+28), '自动机房家具仅示意，数量非测绘', font=small, fill='#7c7368')
        ly += 49
        for rid, name in names:
            text = f'{rid}  {name}'
            while draw.textbbox((0, 0), text, font=small)[2] > legend_w-18 and len(text) > 5:
                text = text[:-1]
            draw.text((lx, ly), text, font=small, fill='#536168')
            ly += 17
            if ly > canvas_h-29:
                break
        image.save(folder / f'gyhlw-{f+1}F.png')
