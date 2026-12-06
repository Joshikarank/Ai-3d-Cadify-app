import json, sys, numpy as np
S=1.3868
cx,cy,mir,R=float(sys.argv[1]),float(sys.argv[2]),float(sys.argv[3]),float(sys.argv[4])
cols=sys.argv[5]
P=json.load(open('ref/paths.json'))
for i,p in enumerate(P):
    if p['c'] not in cols: continue
    pts=[]
    for s in p['s']:
        if not pts: pts.append(s[1])
        pts.append(s[-1])
    if len(pts)<2: continue
    a=np.array(pts); X=mir*(a[:,1]-cy)/S; Y=(a[:,0]-cx)/S
    if np.hypot(X,Y).max()>R: continue
    L=np.hypot(np.diff(X),np.diff(Y)).sum()
    print(i,p['c'],len(pts),'L=%.1f'%L,'(%.2f,%.2f)->(%.2f,%.2f)'%(X[0],Y[0],X[-1],Y[-1]), p['d'] if p['d']!='[] 0' else '')
