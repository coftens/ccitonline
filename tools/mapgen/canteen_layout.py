"""Second canteen: user-marked ground-floor seating and windows, exterior stairs.

The upper floors retain their previous dining zoning; every floor now connects
to the two stairs outside the north side and south entrance.
"""
import math
from copy import deepcopy
from pathlib import Path
from shapely.geometry import Polygon
from shapely.ops import unary_union


def build_second_canteen(base):
    out = _build_marked_canteen(base)
    upper = _build_previous_diagonal_canteen(base)
    stair_ids = {s['id'] for s in upper['stairs']}
    upper['regions'] = [r for r in upper['regions'] if r['id'] not in stair_ids]
    upper['rooms'] = [r for r in upper['rooms'] if r['id'] not in stair_ids]
    # Exterior stair geometry is world-aligned; the old interior uses its own transformed wing frame.
    w = len(upper['wings']); upper['wings'].append(out['wings'][0])
    for rg in out['regions']:
        if rg['k'] == 'stairs': upper['regions'].insert(0,{**rg,'w':w})
    upper['rooms'] += [r for r in out['rooms'] if r['f'][0][0] == 'stairs']
    upper['stairs'] = [{**s,'w':w} for s in out['stairs']]
    upper['open'] += [[w,*o[1:]] for o in out['open']]
    upper['outline'] = out['outline']
    out['levels'] = [{**{key:upper[key] for key in ['outline','wings','regions','rooms','stairs','open','halls','doors','regionsExact']},'from':1,'to':2}]
    return out


def _build_marked_canteen(base):
    """User-marked layout: perimeter serving windows, facing sofas and clear aisles."""
    out = deepcopy(base)
    shell = unary_union([Polygon(r['pts']) for r in base['outline'] if not r['hole']])
    out['bodyOutline'] = deepcopy(base['outline'])
    out['regionsExact'] = True
    out['wings'] = [[0, 0, 0, 455, 510, 536, 569]]
    out['regions'], out['rooms'], out['stairs'], out['open'] = [], [], [], []

    def stair(rid, x, y, north, connector, horizontal=False):
        # Flights remain outside the original shell. Two metre lanes leave room to pass the rail.
        rect = [x, y, x+17, y+5.6] if horizontal else [x, y, x+7, y+8]
        if horizontal:
            land=[x+15,y,x+17,y+5.6]; up=[x+.3,y+.3,x+15,y+2.4]; down=[x+.3,y+2.8,x+15,y+4.9]; direction=[-1,0]
        elif north:
            land = [x,y,x+7,y+2]; up=[x+.3,y+2,x+2.4,y+7.7]; down=[x+2.8,y+2,x+4.9,y+7.7]; direction=[0,1]
            edge=y
        else:
            land=[x,y+6,x+7,y+8]; up=[x+.3,y+.3,x+2.4,y+6]; down=[x+2.8,y+.3,x+4.9,y+6]; direction=[0,-1]
            edge=y+8
        out['regions'].append({'id':rid,'k':'stairs','w':0,'r':rect})
        out['rooms'].append({'id':rid,'x':(rect[0]+rect[2])/2,'y':(rect[1]+rect[3])/2,'area':(rect[2]-rect[0])*(rect[3]-rect[1]),'f':[['stairs','室外楼梯']]*3})
        out['stairs'].append({'id':rid,'w':0,'d':direction,'land':land,'up':up,'down':down,'exterior':True})
        if horizontal: out['open'].append([0,x+16.2,y+.2,x+17.7,y+5.4])
        else: out['open'].append([0,x+.2,edge-.7,x+6.8,edge+.7])
        return Polygon([(rect[0],rect[1]),(rect[2],rect[1]),(rect[2],rect[3]),(rect[0],rect[3])]).union(Polygon([(connector[0],connector[1]),(connector[2],connector[1]),(connector[2],connector[3]),(connector[0],connector[3])]))

    # User correction: staircase 101 lies along the north facade, with its landing at the east end.
    extensions = [stair(101, 505, 513, False, [521,513,524.5,521], horizontal=True),
                  stair(102, 501, 558, True, [498.3,550,508,560])]
    full = unary_union([shell, *extensions])
    out['outline'] = [{'pts':[[round(x,3),round(y,3)] for x,y in list(full.exterior.coords)[:-1]],'hole':False}]
    out['outline'] += [{'pts':[[round(x,3),round(y,3)] for x,y in list(h.coords)[:-1]],'hole':True} for h in full.interiors]
    x0,y0,x1,y1=full.bounds
    out.update(x0=math.floor(x0)-1,y0=math.floor(y0)-1,w=math.ceil(x1)-math.floor(x0)+2,h=math.ceil(y1)-math.floor(y0)+2)
    out['regions'].append({'id':3,'k':'corr','w':0,'r':[out['x0'],out['y0'],out['x0']+out['w'],out['y0']+out['h']]})
    out['rooms'].append({'id':3,'x':523,'y':530,'area':100,'f':[['corridor','门外连廊']]*3})
    out['halls']=[{'id':2,'kind':'dining','shape':{'p':base['outline'][0]['pts']},'x':494,'y':532,
                   'names':['一楼餐厅','二楼餐厅','三楼餐厅']}]

    items=[]
    def put(t,x,y,v=0): items.append({'t':t,'x':x,'y':y,'v':v})
    # The red boxes: independent service bays with separators and a frame per window.
    for i,y in enumerate([522,526.6,531.2,535.8,540.4,545]): put('serving_e',465.2,y,i)
    for i,x in enumerate([472.5,477.3,482.1,486.9,491.7]): put('serving_s',x,549.4,i+1)
    put('serving_s',513.3,549.0,3)
    # Blue boxes: four lounge booths along the north edge and four near the middle-right.
    for i,(x,y) in enumerate([(478,521.8),(485,521.8),(493,521.8),(503,521.0),
                               (493,540.4),(497.2,540.4),(501.4,540.4),(505.6,540.4)]):
        put('dining_sofa_s',x,y-1.6,i);put('dining_table',x,y,i);put('dining_sofa_n',x,y+1.6,i)
    # Ordinary seats form small blocks, with east-west (530) and north-south (489) circulation.
    for j,y in enumerate([526,533.5,537.5,542,546]):
        for i,x in enumerate([472.5,477.5,482.5]): put('table4',x,y,(i+j)%4)
    for j,y in enumerate([526.5,534.7]):
        for i,x in enumerate([493,498,503,508]): put('table4',x,y,(i+j)%4)
    for i,x in enumerate([494,499,504,509]): put('table4',x,546.2,i)
    for i,y in enumerate([522,526,535,540,545]): put('table4',518,y,i)
    out['furnishings']=[{'from':0,'to':0,'items':items}]
    out['_unreached']='verify with check-entrances and check-canteen-layout'
    return out


def _build_previous_diagonal_canteen(base):
    # Uniform scaling preserves the diagonal room angles and paired stair lanes.
    scale = 0.60
    tx, ty = 494 - 636.5 * scale, 535 - 547.5 * scale
    source = deepcopy(base)
    source.update(x0=(base['x0']-tx)/scale, y0=(base['y0']-ty)/scale, w=base['w']/scale, h=base['h']/scale)
    for ring in source['outline']:
        ring['pts'] = [[(x-tx)/scale, (y-ty)/scale] for x,y in ring['pts']]
    out = _build_diagonal_template(source)
    point = lambda x,y: [round(x*scale+tx,3), round(y*scale+ty,3)]
    rect = lambda r: [round(v*scale,3) for v in r]
    for wing in out['wings']:
        wing[:2] = point(*wing[:2])
        wing[3:] = rect(wing[3:])
    for region in out['regions']:
        region['r'] = rect(region['r'])
    for opening in out['open']:
        opening[1:] = rect(opening[1:])
    for stair in out['stairs']:
        for key in ('land','up','down'):
            stair[key] = rect(stair[key])
        if 'lift' in stair:
            stair['lift']['r'] = rect(stair['lift']['r'])
    for room in out['rooms']:
        room['x'], room['y'] = point(room['x'],room['y'])
        room['area'] = round(room['area']*scale*scale,1)
        room['f'][2] = list(room['f'][1])
    for hall in out['halls']:
        hall['x'], hall['y'] = point(hall['x'],hall['y'])
        hall['shape']['p'] = [point(x,y) for x,y in hall['shape']['p']]
        # Counters retain their real furniture size after the room plan is fitted.
        # Move them further off the diagonal wall so their axis-aligned footprint fits.
        hall['counters'] = [point(x-1.8/math.sqrt(2),y+1.8/math.sqrt(2)) for x,y in hall['counters']]
        hall['kinds'] = ['dining']*3
        hall['names'] = ['一楼餐厅 · 售餐区','二楼餐厅 · 售餐区','三楼餐厅 · 售餐区']
    for key in ('name','floors','x0','y0','w','h','outline','doors'):
        out[key] = deepcopy(base[key])
    return out


def _build_diagonal_template(base):
    out = {k: base[k] for k in ('name', 'floors', 'x0', 'y0', 'w', 'h', 'outline', 'doors')}
    out['regionsExact'] = True
    out['wings'] = [[0, 0, 0, base['x0'], base['y0'], base['x0']+base['w'], base['y0']+base['h']],
                    [631, 539, math.pi/4, 0, -8, 35, 0]]
    out['regions'], out['rooms'], out['stairs'], out['open'] = [], [], [], []
    shell = unary_union([Polygon(r['pts']) for r in base['outline'] if not r['hole']])
    for r in base['outline']:
        if r['hole']:
            shell = shell.difference(Polygon(r['pts']))

    def point(w, u, v):
        ox, oy, a, *_ = out['wings'][w]
        return [round(ox+u*math.cos(a)-v*math.sin(a), 3), round(oy+u*math.sin(a)+v*math.cos(a), 3)]

    def add(rid, kind, rect, names, w=0, door=None):
        a,b,c,d=rect
        poly=Polygon([point(w,a,b),point(w,c,b),point(w,c,d),point(w,a,d)]).intersection(shell)
        if poly.area < 8:
            raise ValueError(f'canteen room {rid} is outside the building')
        centre=poly.representative_point()
        out['regions'].append({'id':rid,'k':kind,'w':w,'r':rect})
        out['rooms'].append({'id':rid,'x':round(centre.x,3),'y':round(centre.y,3),'area':round(poly.area,1),'f':names})
        if door:
            # Door rectangle crosses the actual partition by >= half a metre.
            if door=='S': opening=[(a+c)/2-1,d-.7,(a+c)/2+1,d+.6]
            elif door=='N': opening=[(a+c)/2-1,b-.6,(a+c)/2+1,b+.7]
            elif door=='W': opening=[a-.6,(b+d)/2-1,a+.7,(b+d)/2+1]
            else: opening=[c-.7,(b+d)/2-1,c+.6,(b+d)/2+1]
            out['open'].append([w]+opening)

    def room(rid, rect, first, second, third, typ='kitchen', third_type='office', w=0, door='S'):
        add(rid,'room',rect,[[typ,first],[typ,second],[third_type,third]],w,door)

    # Cold chain / grain stores along the north side, as in the CAD.
    room(17,[617,525,623,531],'保鲜库','保鲜库','志愿服务资料室','storage','storage')
    room(18,[623,522,629.5,531],'冰库','冰库','学籍档案室','storage','storage')
    room(19,[629.5,522,635.5,531],'油库','油库','物资储藏室','storage','storage')
    room(20,[635.5,526,647,533],'米饭生产车间','风味主食厨房','综合事务办公室')
    room(7,[651,522.5,660,531.5],'米面库','米面库','学生资助办公室','storage')
    room(9,[660.5,522.5,671,529],'配电间','配电间','配电间','storage','storage',door='S')
    room(15,[651.5,534,659.5,540.5],'备餐间','风味备餐间','学生服务值班室',door='W')

    # Diagonal service/kitchen band, rather than the previous east-only row.
    room(4,[0,-8,9,0],'炉灶间','风味厨房','综合咨询室',w=1,door='N')
    room(5,[9,-8,18,0],'面点间','面点厨房','就业咨询室',w=1,door='N')
    room(16,[18,-8,27,0],'备餐间','风味备餐间','心理咨询室',third_type='meeting',w=1,door='N')
    room(6,[27,-8,35,0],'洗消间','洗消间','社团活动室',third_type='meeting',w=1,door='N')

    # East support rooms; keep storyline room names and stable ids where possible.
    room(8,[660,542,671,548],'值班室','值班室','学生事务办公室','office',door='W')
    room(21,[662,549,671,553],'面库','面库','办事资料室','storage','storage',door='W')
    room(10,[653,564,660,571.3],'IC 卡充值处','餐卡服务室','校园卡服务室','office',door='W')
    for rid,x0,x1,name in [(22,662,666,'男卫生间'),(23,666.5,671,'女卫生间')]:
        add(rid,'toilet',[x0,555,x1,560],[['toilet',name]]*3,door='N')

    def stairs(rid,x,y,w=8,h=8,north=False,lift=False):
        rect=[x,y,x+w,y+h]
        add(rid,'stairs',rect,[['stairs','楼梯间']]*3)
        if north:
            land=[x,y,x+w,y+2]
            up=[x+.2,y+2,x+1.9,y+h-.2];down=[x+2.2,y+2,x+3.9,y+h-.2]
            direction=[0,1]
        else:
            land=[x,y+h-2,x+w,y+h]
            up=[x+.2,y+.2,x+1.9,y+h-2];down=[x+2.2,y+.2,x+3.9,y+h-2]
            direction=[0,-1]
        st={'id':rid,'w':0,'d':direction,'land':land,'up':up,'down':down}
        if lift: st['lift']={'r':[x+4.2,y+h-6,x+w-.3,y+h-2]}
        out['stairs'].append(st)
        edge=y if north else y+h
        out['open'].append([0,x+.2,edge-.7,x+w-.2,edge+.7])

    stairs(24,609.5,533,7.5,8)
    stairs(14,662,531,9,9,lift=True)
    stairs(25,606.5,555,8,8)
    stairs(12,663,563,8,9,north=True)

    # All remaining floor forms circulation. The hall reaches the curved west wall.
    add(3,'corr',[base['x0'],base['y0'],base['x0']+base['w'],base['y0']+base['h']],
        [['corridor','餐厅连廊'],['corridor','餐厅连廊'],['corridor','学生服务连廊']])
    hall_poly=[[590,515],[607,515],[679,587],[590,587]]
    hall=Polygon(hall_poly).intersection(shell)
    centre=hall.representative_point()
    out['halls']=[{'id':2,'kind':'dining','kinds':['dining','dining','service'],'shape':{'p':hall_poly},
                  'x':round(centre.x,3),'y':round(centre.y,3),
                  'names':['大众餐厅 · 售餐区','风味餐厅 · 售餐区','学生服务中心 · 综合服务大厅'],
                  'counters':[point(1,u,2.6) for u in [3,11,19,27]]}]
    out['_unreached']='verify with check-entrances'
    return out


def draw_preview(plan, root):
    from PIL import Image,ImageDraw,ImageFont
    folder=Path(root)/'data/build/interiors';folder.mkdir(parents=True,exist_ok=True)
    scale=16
    for floor in range(3):
        active=next((level for level in plan.get('levels',[]) if level['from']<=floor<=level['to']),plan)
        im=Image.new('RGB',(round(plan['w']*scale)+40,round(plan['h']*scale)+80),'#f9f7f0');d=ImageDraw.Draw(im)
        xy=lambda x,y:(20+(x-plan['x0'])*scale,55+(y-plan['y0'])*scale)
        font=ImageFont.truetype('C:/Windows/Fonts/msyh.ttc',14)
        d.text((20,15),f"第二食堂 {floor+1}F · 餐厅",font=font,fill='#20343b')
        mask=Image.new('L',im.size,0);md=ImageDraw.Draw(mask)
        for ring in plan['outline']:md.polygon([xy(*p) for p in ring['pts']],fill=0 if ring['hole'] else 255)
        paint=Image.new('RGB',im.size,'#ded9cc');pd=ImageDraw.Draw(paint)
        for hall in active['halls']:pd.polygon([xy(*p) for p in hall['shape']['p']],fill='#f0dfba')
        for rg in active['regions']:
            if rg['k']=='corr':continue
            ox,oy,a,*_=active['wings'][rg['w']];u0,v0,u1,v1=rg['r']
            pts=[xy(ox+u*math.cos(a)-v*math.sin(a),oy+u*math.sin(a)+v*math.cos(a)) for u,v in [(u0,v0),(u1,v0),(u1,v1),(u0,v1)]]
            room=next(r for r in active['rooms'] if r['id']==rg['id']);typ=room['f'][floor][0]
            color={'kitchen':'#e9ecea','storage':'#bbb5a6','office':'#b5c4d4','meeting':'#ceb7a5','toilet':'#c3e0e6','stairs':'#bbadd4'}.get(typ,'#ddd')
            pd.polygon(pts,fill=color,outline='#53616a')
        im.paste(paint,(0,0),mask);d=ImageDraw.Draw(im)
        for layout in plan.get('furnishings',[]):
            if not layout['from'] <= floor <= layout['to']:continue
            for item in layout['items']:
                sizes={'serving_e':(1.5,4),'serving_s':(4,1.5),'dining_sofa_s':(2.6,.9),'dining_sofa_n':(2.6,.9),'dining_table':(2,.8),'table4':(1.5,.8)}
                w,h=sizes[item['t']];x,y=item['x'],item['y']
                color='#c67b44' if item['t'].startswith('serving') else '#608ba5' if 'sofa' in item['t'] else '#c9ae7e'
                d.rectangle([xy(x-w/2,y-h/2),xy(x+w/2,y+h/2)],fill=color,outline='#624b32')
        for room in active['rooms']:
            if room['f'][floor][0]=='corridor':continue
            d.text(xy(room['x'],room['y']),room['f'][floor][1],font=font,anchor='mm',fill='#20343b')
        im.save(folder/f'canteen2-{floor+1}F.png')
