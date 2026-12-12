# plot a view in mm coords. args: cx cy mirror(1/-1) radius out.png [colors]
import json, sys, numpy as np, matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
S=1.3868
cx,cy,mir,R,out=float(sys.argv[1]),float(sys.argv[2]),float(sys.argv[3]),float(sys.argv[4]),sys.argv[5]
cols=sys.argv[6] if len(sys.argv)>6 else 'kmr'
P=json.load(open('ref/paths.json'))
fig,ax=plt.subplots(figsize=(14,14))
cmap={'k':'black','m':'magenta','r':'red','b':'blue'}
for i,p in enumerate(P):
    if p['c'] not in cols: continue
    pts=[]
    for s in p['s']:
        if not pts: pts.append(s[1])
        pts.append(s[-1])
    if len(pts)<2: continue
    a=np.array(pts); X=mir*(a[:,1]-cy)/S; Y=(a[:,0]-cx)/S
    if np.all(np.abs(X)>R) or np.all(np.abs(Y)>R) : continue
    if np.hypot(X,Y).min()>R*1.42: continue
    ax.plot(X,Y,color=cmap[p['c']],lw=0.6)
ax.set_xlim(-R,R); ax.set_ylim(-R,R); ax.set_aspect('equal')
ax.set_xticks(np.arange(-R//10*10,R+1,10)); ax.set_yticks(np.arange(-R//10*10,R+1,10)); ax.grid(lw=0.3)
plt.savefig(out,dpi=110,bbox_inches='tight')
