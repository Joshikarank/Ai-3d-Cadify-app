# Extract vector paths from the drawing PDF, fit circles, dump per-view geometry
import pymupdf as fitz, json, math, sys
PDF = sys.argv[1]
d = fitz.open(PDF); p = d[0]; dr = p.get_drawings()
def col(g):
    c = g.get('color') or ()
    return {(0,0,0):'k',(0,0,1):'b',(1,0,1):'m',(1,0,0):'r'}.get(tuple(round(x) for x in c),'o')
paths = []
for g in dr:
    if g['type'] != 's': continue
    segs = []
    for it in g['items']:
        if it[0] == 'l': segs.append(['l',[it[1].x,it[1].y],[it[2].x,it[2].y]])
        elif it[0] == 'c': segs.append(['c',[it[1].x,it[1].y],[it[2].x,it[2].y],[it[3].x,it[3].y],[it[4].x,it[4].y]])
    paths.append({'c':col(g),'d':g.get('dashes'),'s':segs})
json.dump(paths, open(sys.argv[2],'w'))
# circle detection: paths made only of beziers whose points are equidistant from centroid
circles=[]
for P in paths:
    pts=[]
    for s in P['s']:
        if s[0]!='c': break
        pts += [s[1], s[4]]
    else:
        if len(pts)>=8:
            cx=sum(q[0] for q in pts)/len(pts); cy=sum(q[1] for q in pts)/len(pts)
            rs=[math.hypot(q[0]-cx,q[1]-cy) for q in pts]
            if max(rs)-min(rs) < 0.02*max(rs)+0.05:
                circles.append((P['c'],round(cx,2),round(cy,2),round(sum(rs)/len(rs),3)))
print(len(paths),'paths', len(circles),'circles')
for c in sorted(circles,key=lambda c:(c[1],c[2])): print(c)
