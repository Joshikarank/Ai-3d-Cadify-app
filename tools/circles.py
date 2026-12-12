import json, math, sys
import numpy as np
P = json.load(open('ref/paths.json'))
def pts_of(p):
    pts=[]
    for s in p['s']:
        if not pts: pts.append(s[1])
        pts.append(s[-1])
    return np.array(pts)
def fit(pts):
    x,y=pts[:,0],pts[:,1]
    A=np.c_[2*x,2*y,np.ones(len(x))]; b=x*x+y*y
    (cx,cy,c),*_=np.linalg.lstsq(A,b,rcond=None)
    r=math.sqrt(c+cx*cx+cy*cy); res=np.abs(np.hypot(x-cx,y-cy)-r).max()
    return cx,cy,r,res
box=[float(v) for v in sys.argv[1:5]] if len(sys.argv)>4 else None
out=[]
for i,p in enumerate(P):
    if p['c'] not in 'kmr': continue
    pts=pts_of(p)
    if len(pts)<6: continue
    if box and not (box[0]<pts[:,0].mean()<box[2] and box[1]<pts[:,1].mean()<box[3]): continue
    cx,cy,r,res=fit(pts)
    if res<0.03*r+0.03 and r<200:
        a=np.unwrap(np.arctan2(pts[:,1]-cy,pts[:,0]-cx)); sweep=abs(a[-1]-a[0])*180/math.pi
        out.append((i,p['c'],round(cx,2),round(cy,2),round(r,3),round(sweep),len(pts)))
for o in sorted(out,key=lambda o:-o[4]): print(o)
