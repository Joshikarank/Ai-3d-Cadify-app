# Build exact 2D profiles (model XY, mm) from the drawing's vector paths.
import json, numpy as np
from shapely.geometry import Polygon, Point
from shapely.ops import unary_union
S=1.3868
P=json.load(open('ref/paths.json'))
FACE=(552.05,188.99,-1)   # face view centre (page pt), mirrored into model coords
def pts(i, view=FACE):
    cx,cy,mir=view; out=[]
    for s in P[i]['s']:
        if not out: out.append(s[1])
        out.append(s[-1])
    a=np.array(out); X=mir*(a[:,1]-cy)/S; Y=(a[:,0]-cx)/S
    q=np.c_[X,Y]
    keep=[q[0]]
    for r in q[1:]:
        if np.hypot(*(r-keep[-1]))>1e-3: keep.append(r)
    q=np.array(keep)
    if len(q)>2 and np.hypot(*(q[-1]-q[0]))<1e-2 and i==1181: q=q[:2]   # back-and-forth path
    return q
def chain(ids):
    poly=[]
    for i in ids:
        q=pts(i)
        if poly:
            e=poly[-1]
            if np.hypot(*(q[-1]-e))<np.hypot(*(q[0]-e)): q=q[::-1]
            gap=np.hypot(*(q[0]-e))
            if gap>0.6: print('  gap %.2f before path %d'%(gap,i))
            if gap<0.05: q=q[1:]
        poly.extend(q.tolist())
    print('  closure gap %.3f'%np.hypot(*(np.array(poly[0])-poly[-1])))
    return Polygon(poly).buffer(0)
print('flange'); flange=chain([1560,971,1091,1113,1025,1080,1074,1077,1076,994,1413,1415,1405,1417,1181,1584])
print('groove'); groove=chain([3802,1615,1000,986,995,1085,1022,1101,1092,1009,1561,1585,1605])
# smooth tiny polyline noise and simplify
flange=flange.simplify(0.02); groove=groove.simplify(0.02)
casing=groove.buffer(4.5, join_style=1).union(Point(0,0).buffer(44))   # 4.5 mm volute wall (min wall 4)
casing=casing.intersection(flange.buffer(-0.01)).simplify(0.05)
for n,g in [('flange',flange),('groove',groove),('casing',casing)]:
    print(n,'area %.1f mm2'%g.area,'bounds',[round(b,2) for b in g.bounds], 'pts',len(g.exterior.coords))
def ring(g):
    c=list(g.exterior.coords)[:-1]
    if Polygon(c).exterior.is_ccw is False: c=c[::-1]
    return [[round(x,3),round(y,3)] for x,y in c]
json.dump({'flange':ring(flange),'groove':ring(groove),'casing':ring(casing)},open('src/profiles.json','w'))

# ---- polar sampling of the volute for a variable-depth loft ----
from shapely.geometry import LineString
import math
def dirA(a):  # drawing angle alpha: 0 at bottom (-Y), increasing clockwise seen from the rear (+Z)
    a=math.radians(a); return (-math.sin(a), -math.cos(a))
samples=[]; multi=0
for k in range(0, 3601):
    a=k*0.1; d=dirA(a)
    ray=LineString([(0,0),(d[0]*120,d[1]*120)])
    inter=ray.intersection(groove)
    if inter.is_empty: continue
    segs=[inter] if inter.geom_type=='LineString' else list(inter.geoms)
    if len(segs)>1: multi+=1
    rs=[math.hypot(*c) for s in segs for c in s.coords]
    samples.append([round(a,2), round(min(rs),3), round(max(rs),3)])
print('alpha range', samples[0][0], samples[-1][0], 'n', len(samples), 'multi-interval rays', multi)
# reduce: every 1 deg plus the exact ends
red=[s for s in samples if abs(s[0]-round(s[0]))<1e-6]
if red[0]!=samples[0]: red.insert(0,samples[0])
if red[-1]!=samples[-1]: red.append(samples[-1])
loft=Polygon([ (dirA(a)[0]*ri, dirA(a)[1]*ri) for a,ri,ro in red] + [ (dirA(a)[0]*ro, dirA(a)[1]*ro) for a,ri,ro in red[::-1]]).buffer(0)
print('loft area %.1f vs groove %.1f, sym diff %.1f'%(loft.area, groove.area, loft.symmetric_difference(groove).area))
for a in (60,90,120,150,180,210,240,270): 
    s=min(red,key=lambda s:abs(s[0]-a)); print('  alpha',a,'ri',s[1],'ro',s[2],'W=%.2f'%(s[2]-s[1]))
data=json.load(open('src/profiles.json')); data['volute']=red; json.dump(data,open('src/profiles.json','w'))
