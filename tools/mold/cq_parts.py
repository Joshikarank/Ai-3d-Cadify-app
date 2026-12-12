"""True-surface (B-rep) rebuild of the cast parts of drg. 38.018.40 with CadQuery/OpenCascade.

The numbers mirror P in src/assy_model.js (the Manifold model behind the viewer), so the
finished parts here are the same geometry, but as analytic STEP surfaces instead of triangles.

  build_body(cast=False)      finished body (as drawn / modelled)
  build_body(cast=True)       as-cast body: machining stock, drilled holes solid, casting fillets
  build_impeller(cast=...)    same for the impeller

Coordinates are part coordinates from notes/38.018.40/NOTES.md: origin on the pump axis at the
body rear face, Z toward the pulley, X right / Y up as seen from the pulley.
"""
import math
import numpy as np
import cadquery as cq
from cadquery import Solid, Vector as V, Face, Wire, Edge
from scipy.spatial import ConvexHull
from OCP.BRepBuilderAPI import BRepBuilderAPI_Sewing, BRepBuilderAPI_MakeSolid
from OCP.TopoDS import TopoDS
from OCP.BRepOffset import BRepOffset_Analyse
from OCP.ChFiDS import ChFiDS_Concave

# ---- parameters (copy of P in src/assy_model.js; D = on drawing, M = measured) ----
P = dict(
    bypassTopY=88.9, bypassX=7.9, bypassOD=28.6, bypassBeadD=30.2,          # D
    outletY=58.7, outletOD=36, outletBeadD=37,                               # D
    inletY=-74.6, inletOD=38.1, inletBeadD=41.3, pipeZ=25.4, sealWorkLen=10.2,  # D
    holes=[(-53, 26), (-53, -25.5), (47.5, 26), (47.5, -25.5)], holeD=8.5, lugR=9, lugZ=32,  # M
    blockZ=20, casingR=54, casingZ=24, housingR=34, frontZ=31.8, hubRingR=23, hubRingZ=36.3,
    bossR0=22, bossR1=19, bossEndZ=88.5,
    bypassZ=31.9, bypassBore=22.6, outletEndX=82.5, outletBore=28,
    inletBendR=25, inletEndX=57, inletBore=31,
    brgOD=26, sealSeatZ=27, sealBoreD=32, shaftD=16, impOD=61, impBackZ=2.3, impHubD=25,
)
P['impFrontZ'] = P['sealSeatZ'] - P['sealWorkLen']  # 16.8 (note 6)

# ---- casting allowances (see notes/38.018.40-mold/NOTES.md §3) ----
CAST = dict(
    face_stock=2.0,      # machined faces: body rear (gasket) face, boss front face
    bore_stock=1.5,      # per side on machined bores (bearing Ø26, seal Ø32)
    seat_stock=1.5,      # seal seat face Z 27 (sets the 10.2 working length)
    imp_face_stock=1.5,  # impeller back face and hub (seal counter-face)
    vane_stock=1.0,      # impeller vane tips (0.2 running clearance → must be faced)
    fillet_body=2.0, fillet_imp=1.0,
)


FILLET_RINGS = {}

# ---------------- primitive helpers ----------------
def cyl(r, a, d, L):
    return Solid.makeCylinder(r, L, V(*a), V(*d))


def cone(r0, r1, a, d, L):
    if abs(r0 - r1) < 1e-9:
        return cyl(r0, a, d, L)
    return Solid.makeCone(r0, r1, L, V(*a), V(*d))


def cylZ(r, z0, z1, x=0, y=0):
    return cyl(r, (x, y, z0), (0, 0, 1), z1 - z0)


def coneZ(r0, r1, z0, z1, zs=None, ze=None):
    """Cone with r0 at z0 and r1 at z1, extended (same taper) to zs..ze."""
    zs = z0 if zs is None else zs
    ze = z1 if ze is None else ze
    k = (r1 - r0) / (z1 - z0)
    return cone(r0 + k * (zs - z0), r0 + k * (ze - z0), (0, 0, zs), (0, 0, 1), ze - zs)


def box(x0, x1, y0, y1, z0, z1):
    return Solid.makeBox(x1 - x0, y1 - y0, z1 - z0, V(x0, y0, z0))


def round_rect(x0, x1, y0, y1, r, z0, z1):
    return (cq.Workplane('XY').workplane(offset=z0).center((x0 + x1) / 2, (y0 + y1) / 2)
            .rect(x1 - x0, y1 - y0).extrude(z1 - z0).edges('|Z').fillet(r).val())


def rev(pts):
    """Revolve a closed [(r, z)] profile 360° about Z."""
    w = Wire.makePolygon([V(r, 0, z) for r, z in pts], close=True)
    return Solid.revolve(Face.makeFromWires(w), 360, V(0, 0, 0), V(0, 0, 1))


def elbow(r, R, C, a, b):
    """Quarter-torus pipe of tube radius r, bend radius R, centre C, sweeping from direction a to b."""
    n = np.cross(a, b)
    start = np.array(C) + R * np.array(a)
    circ = Face.makeFromWires(Wire.makeCircle(r, V(*start), V(*b)))  # tube section ⟂ to travel (= b at start)
    return Solid.revolve(circ, 90, V(*C), V(*(np.array(C) + n)))


def fillet_ring(a, h, R, x0=0.0, y0=0.0, ov=0.15):
    """Exact R fillet (toroidal) in the concave corner between a vertical cylinder of radius a
    (axis through x0,y0, parallel to Z) rising from the plane Z = h, the plane extending outward.
    Overlaps both parents by ov so the union fuses cleanly."""
    c = (a + R, h + R)
    mid = (c[0] - R / math.sqrt(2), c[1] - R / math.sqrt(2))
    P3 = lambda r, z: V(x0 + r, y0, z)
    e = [Edge.makeLine(P3(a - ov, h - ov), P3(a + R, h - ov)),
         Edge.makeLine(P3(a + R, h - ov), P3(a + R, h)),
         Edge.makeThreePointArc(P3(a + R, h), P3(*mid), P3(a, h + R)),
         Edge.makeLine(P3(a, h + R), P3(a - ov, h + R)),
         Edge.makeLine(P3(a - ov, h + R), P3(a - ov, h - ov))]
    f = Face.makeFromWires(Wire.assembleEdges(e))
    return Solid.revolve(f, 360, V(x0, y0, 0), V(x0, y0, 1))


def union(solids):
    s = solids[0]
    if len(solids) > 1:
        s = s.fuse(*solids[1:])
    return s.clean()


def hull_solid(points):
    """Convex hull of 3-D points as a B-rep solid with merged planar facets."""
    pts = np.asarray(points, float)
    h = ConvexHull(pts)
    groups = {}
    for simplex, eq in zip(h.simplices, h.equations):
        key = tuple(np.round(eq, 6))
        groups.setdefault(key, set()).update(simplex.tolist())
    sew = BRepBuilderAPI_Sewing(1e-6)
    for key, idx in groups.items():
        P3 = pts[list(idx)]
        n = np.array(key[:3])
        c = P3.mean(0)
        u = P3[0] - c
        u /= np.linalg.norm(u)
        v = np.cross(n, u)
        ang = np.arctan2((P3 - c) @ v, (P3 - c) @ u)
        P3 = P3[np.argsort(ang)]
        f = Face.makeFromWires(Wire.makePolygon([V(*p) for p in P3], close=True))
        sew.Add(f.wrapped)
    sew.Perform()
    shell = TopoDS.Shell_s(sew.SewedShape())
    s = cq.Solid(BRepBuilderAPI_MakeSolid(shell).Solid())
    if s.Volume() < 0:
        s = cq.Solid(s.wrapped.Reversed())
    return s.fix()


def hull2d(xy):
    """Monotone-chain convex hull; returns indices CCW."""
    idx = sorted(range(len(xy)), key=lambda i: (xy[i][0], xy[i][1]))

    def cross(o, a, b):
        return (xy[a][0] - xy[o][0]) * (xy[b][1] - xy[o][1]) - (xy[a][1] - xy[o][1]) * (xy[b][0] - xy[o][0])
    lo, up = [], []
    for i in idx:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], i) <= 0:
            lo.pop()
        lo.append(i)
    for i in reversed(idx):
        while len(up) >= 2 and cross(up[-2], up[-1], i) <= 0:
            up.pop()
        up.append(i)
    return lo[:-1] + up[:-1]


def volute_face(z0):
    """Convex hull of the spiral r 33 → 46 (clockwise from the 60° tongue) ∪ circle r33, as a smooth
    spline + straight tangent bridge, matching volCS in assy_model.js."""
    N = 720
    sp = []
    for i in range(N + 1):
        t = i / N
        a = math.radians(60 - 360 * t)
        r = 33 + 13 * t
        sp.append((r * math.cos(a), r * math.sin(a)))
    circ = [(33 * math.cos(2 * math.pi * k / 360), 33 * math.sin(2 * math.pi * k / 360)) for k in range(360)]
    allp = sp + circ
    hidx = hull2d(allp)
    # split hull ring into runs of consecutive spiral indices
    n = len(hidx)
    # rotate so we start right after the biggest index jump
    jumps = [i for i in range(n) if not (hidx[(i + 1) % n] < len(sp) and hidx[i] < len(sp)
                                          and abs(hidx[(i + 1) % n] - hidx[i]) <= 3)]
    start = (jumps[0] + 1) % n if jumps else 0
    ring = hidx[start:] + hidx[:start]
    edges, run = [], [ring[0]]
    for a, b in zip(ring, ring[1:] + ring[:1]):
        if a < len(sp) and b < len(sp) and abs(b - a) <= 3:
            run.append(b)
        else:
            if len(run) >= 3:
                pts = [V(*allp[i], z0) for i in run[::4]]
                if run[-1] != run[::4][-1]:
                    pts.append(V(*allp[run[-1]], z0))
                edges.append(Edge.makeSpline(pts))
            elif len(run) == 2:
                edges.append(Edge.makeLine(V(*allp[run[0]], z0), V(*allp[run[1]], z0)))
            edges.append(Edge.makeLine(V(*allp[a], z0), V(*allp[b], z0)))
            run = [b]
    if len(run) >= 2:
        pts = [V(*allp[i], z0) for i in run[::4]]
        if run[-1] != run[::4][-1]:
            pts.append(V(*allp[run[-1]], z0))
        edges.append(Edge.makeSpline(pts) if len(pts) >= 3 else Edge.makeLine(pts[0], pts[-1]))
    return Face.makeFromWires(Wire.assembleEdges(edges))


def concave_edges(shape):
    an = BRepOffset_Analyse(shape.wrapped, 0.01)
    out = []
    for e in shape.Edges():
        if any(itv.Type() == ChFiDS_Concave for itv in an.Type(e.wrapped)):
            out.append(e)
    return out


def edge_chains(edges):
    """Group concave edges into G1-continuous chains (OCC propagates a fillet along tangent
    edges, so a chain must be filleted as a unit)."""
    key = lambda v: tuple(round(c, 4) for c in v.toTuple())
    parent = list(range(len(edges)))

    def f(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i
    byv = {}
    for i, e in enumerate(edges):
        for v, t in ((e.startPoint(), e.tangentAt(0)), (e.endPoint(), -e.tangentAt(1))):
            byv.setdefault(key(v), []).append((i, t.normalized()))
    for lst in byv.values():
        for a in range(len(lst)):
            for b in range(a + 1, len(lst)):
                (i, ti), (j, tj) = lst[a], lst[b]
                if ti.dot(tj) < -0.98:
                    parent[f(i)] = f(j)
    g = {}
    for i in range(len(edges)):
        g.setdefault(f(i), []).append(edges[i])
    return list(g.values())


def _seq_fillet(shape, r, log, state_dir=None):
    """In-process, chain by chain: try each G1 chain alone on the current shape; keep valid
    results (volume within 5 %), refuse the rest. Re-derives chains after every success.
    With state_dir the run is resumable after an OCC segfault: the shape is saved after every
    success and the chain in flight is recorded first, so a crash refuses exactly that chain."""
    import os, json
    s = shape
    V0 = abs(s.Volume())
    fp = lambda c: [list(x) for x in sorted(tuple(round(v, 3) for v in e.Center().toTuple()) for e in c)]
    n0 = len(concave_edges(s))
    st = dict(refused=[], done=0, trying=None, finished=False)
    if state_dir:
        os.makedirs(state_dir, exist_ok=True)
        J = lambda n: os.path.join(state_dir, n)
        if os.path.exists(J('state.json')):
            st = json.load(open(J('state.json')))
            if os.path.exists(J('current.brep')):
                s = cq.Shape.importBrep(J('current.brep')).Solids()[0]
            if st['trying'] is not None:          # crashed on this chain last time
                st['refused'].append(st['trying'])
                st['trying'] = None
            log(f'    resume R{r}: {st["done"]} done, {len(st["refused"])} refused')

    def save(shape_too=False):
        if not state_dir:
            return
        if shape_too:
            s.exportBrep(J('tmp.brep'))
            os.replace(J('tmp.brep'), J('current.brep'))
        json.dump(st, open(J('tmp.json'), 'w'))
        os.replace(J('tmp.json'), J('state.json'))

    while not st['finished']:
        ch = [c for c in edge_chains(concave_edges(s)) if fp(c) not in st['refused']]
        progressed = False
        for c in ch:
            st['trying'] = fp(c)
            save()
            ok = False
            try:
                f = s.fillet(r, c)
                sol = f.Solids()
                ok = f.isValid() and len(sol) == 1 and abs(abs(sol[0].Volume()) - V0) < 0.05 * V0
            except Exception:
                pass
            st['trying'] = None
            if ok:
                s = sol[0]
                st['done'] += 1
                progressed = True
                save(True)
                break
            st['refused'].append(fp(c))
            save()
        if not progressed:
            st['finished'] = True
            save()
    done, refused = st['done'], st['refused']
    left = len(concave_edges(s))
    log(f'    R{r}: {done} edge chains filleted ({len(refused)} refused); concave edges {n0} -> {left} '
        f'(fillet ends leave short concave edges)')
    return s, done, len(refused)


def fillet_concave(shape, r, log=print, state_dir=None):
    """Casting fillets on every concave edge: R first, then R/2 on whatever OCC refused.
    Returns (shape, report)."""
    import os
    n0 = len(concave_edges(shape))
    nch = len(edge_chains(concave_edges(shape)))
    sd = (lambda k: os.path.join(state_dir, k)) if state_dir else (lambda k: None)
    s, ok1, ref1 = _seq_fillet(shape, r, log, sd('r_full'))
    ok2 = 0
    if ref1:
        s, ok2, _ = _seq_fillet(s, r / 2, log, sd('r_half'))
    rep = dict(concave_edges=n0, chains=nch, r=r, chains_at_r=ok1, chains_at_half=ok2,
               concave_edges_after=len(concave_edges(s)))
    log(f'    fillets: {ok1} chains at R{r}, {ok2} at R{r/2} (of {nch} chains)')
    return s, rep


# ---------------- BODY ----------------
def build_body(cast=False, fillet=True, log=print, cored_only=False, state_dir=None):
    """cored_only=True returns the as-cast body with the CORED passages left solid (used to
    derive the exact core shapes: core = solid_filled − casting)."""
    p = P
    zr = -CAST['face_stock'] if cast else 0.0                 # rear (gasket) face
    bossEnd = p['bossEndZ'] + (CAST['face_stock'] if cast else 0.0)
    brgR = p['brgOD'] / 2 - (CAST['bore_stock'] if cast else 0)
    sealR = p['sealBoreD'] / 2 - (CAST['bore_stock'] if cast else 0)
    seatZ = p['sealSeatZ'] - (CAST['seat_stock'] if cast else 0)

    add = [
        round_rect(-62, 56.5, -34.5, 35, 9, zr, p['blockZ']),
        *[cylZ(p['lugR'], zr, p['lugZ'], x, y) for x, y in p['holes']],
        coneZ(p['casingR'], p['casingR'] - 1, 0, p['casingZ'], zr, p['casingZ']),
        coneZ(p['housingR'], p['housingR'] - 1, 0, p['frontZ'], zr, p['frontZ']),
        cylZ(p['hubRingR'], p['frontZ'] - 0.5, p['hubRingZ']),
        coneZ(p['bossR0'], p['bossR1'], p['hubRingZ'] - 0.5, p['bossEndZ'], None, bossEnd),
    ]
    # bypass pipe (+Y) and bead
    bp = lambda y: (p['bypassX'], y, p['bypassZ'])
    up = (0, 1, 0)
    rb, rB = p['bypassOD'] / 2, p['bypassBeadD'] / 2
    T = p['bypassTopY']
    add += [cyl(17.5, bp(15), up, 25.05), cone(17.5, rb, bp(40), up, 30.05), cyl(rb, bp(70), up, T - 3 - 70 + 0.1),
            cone(rB - 0.8, rB, bp(T - 3), up, 0.8 + 0.05), cyl(rB, bp(T - 2.25), up, 1.5 + 0.05),
            cone(rB, rB - 0.8, bp(T - 0.85), up, 0.85)]
    # outlet base + pipe + bead (+X at Y 58.7, Z 25.4)
    ox = (1, 0, 0)
    oA = lambda x: (x, p['outletY'], p['pipeZ'])
    ro, rO = p['outletOD'] / 2, p['outletBeadD'] / 2
    E = p['outletEndX']
    hp = []
    for (x0, x1, y0, y1, z0, z1) in [(10, 36, 34, 60, 0, 2), (10, 23, 40, 70, 12, 38)]:
        hp += [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
    rh = ro - 0.25   # 0.25 inside the pipe: a hull whose vertices sit ON the pipe cylinder touches it
    for x in (38, 40):  # along 144 lines (degenerate topology -> invalid mould face)
        for k in range(144):
            a = 2 * math.pi * k / 144
            hp.append((x, p['outletY'] + rh * math.cos(a), p['pipeZ'] + rh * math.sin(a)))
    base = hull_solid(hp)
    if cast:  # the base reaches Z 0 → extend with the rear-face stock
        base = base.fuse(box(10, 36, 34, 60, zr, 0.5)).clean()
    add += [base, cyl(ro, oA(38), ox, E - 3 - 38 + 0.1),
            cone(rO - 0.6, rO, oA(E - 3), ox, 0.6 + 0.05), cyl(rO, oA(E - 2.45), ox, 1.9 + 0.05),
            cone(rO, rO - 0.6, oA(E - 0.65), ox, 0.65)]
    # inlet elbow + bead (−Y, then +X, in plane Z 25.4)
    yB = p['inletY'] + p['inletBendR']
    ri, rI = p['inletOD'] / 2, p['inletBeadD'] / 2
    Z = p['pipeZ']
    add += [cyl(ri, (0, -20, Z), (0, -1, 0), -20 - yB),
            elbow(ri, p['inletBendR'], (p['inletBendR'], yB, Z), (-1, 0, 0), (0, -1, 0)),
            cyl(ri, (p['inletBendR'], p['inletY'], Z), ox, p['inletEndX'] - 3 - p['inletBendR'] + 0.1),
            cone(rI - 0.8, rI, (p['inletEndX'] - 3, p['inletY'], Z), ox, 0.8 + 0.05),
            cyl(rI, (p['inletEndX'] - 2.25, p['inletY'], Z), ox, 1.5 + 0.05),
            cone(rI, rI - 0.8, (p['inletEndX'] - 0.85, p['inletY'], Z), ox, 0.85)]
    if cast and fillet and not cored_only:
        # exact R casting fillets at the main axisymmetric junctions (analytic tori; see notes §3)
        Rf = CAST['fillet_body']
        blk = round_rect(-62, 56.5, -34.5, 35, 9, p['blockZ'] - 0.2, p['blockZ'] + Rf + 0.2)
        r_housing = lambda z: p['housingR'] - z / p['frontZ']
        r_casing = lambda z: p['casingR'] - z / p['casingZ']
        r_boss = lambda z: p['bossR0'] - (p['bossR0'] - p['bossR1']) * (z - (p['hubRingZ'] - 0.5)) / (p['bossEndZ'] - p['hubRingZ'] + 0.5)
        rings = [fillet_ring(p['hubRingR'], p['frontZ'], Rf),                      # hub ring / housing front face
                 fillet_ring(r_housing(p['casingZ']), p['casingZ'], Rf),           # housing / casing front face
                 fillet_ring(r_casing(p['blockZ']), p['blockZ'], Rf).intersect(blk),  # casing / flange front face
                 fillet_ring(r_boss(p['hubRingZ']), p['hubRingZ'], 1.0)]           # boss / hub ring (1 mm step → R1)
        rings += [fillet_ring(p['lugR'], p['blockZ'], Rf, x, y).intersect(blk) for x, y in p['holes']]  # lugs / flange
    log('    body: union of %d solids' % len(add))
    b = union(add)
    if cast and fillet and not cored_only:
        # fuse rings one at a time: a multi-argument fuse dropped the bypass-pipe base here
        okn = 0
        for ring in rings:
            t = b.fuse(ring).clean()
            if t.isValid() and len(t.Solids()) == 1 and t.Volume() >= b.Volume() - 1e-6:
                b, okn = t, okn + 1
            else:
                log('    fillet ring rejected (invalid / volume loss)')
        FILLET_RINGS['body'] = okn

    # ---- cavities, same order as assy_model.js ----
    vf = volute_face(zr - 1)
    b = b.cut(Solid.extrudeLinear(vf, V(0, 0, 17 - (zr - 1))))                          # impeller chamber + volute (mould)
    throat = (cq.Workplane('XY').workplane(offset=zr - 1).center(22, 44)
              .slot2D(math.hypot(8, 8) + 20, 20, 45).extrude(19 - (zr - 1)).val())
    b = b.cut(throat)                                                                   # discharge throat (mould)
    cored = []                                                                          # cuts formed by cores
    cored.append(('outlet', cyl(p['outletBore'] / 2, oA(28), ox, E + 1 - 28)))
    cored.append(('inlet', cylZ(30, 20, 29)))                                           # inlet chamber
    cored.append(('inlet', cylZ(20, 16, 21)))                                           # eye
    for _, c in cored:
        b = b.cut(c) if not cored_only else b
    b = b.fuse(cylZ(20, seatZ, 29.5)).clean()                                           # seal housing ring
    late = [('inlet', cylZ(sealR, seatZ - 0.01, 38.5)),                                # seal bore
            ('inlet', cylZ(brgR, 38.4, bossEnd + 1)),                                  # bearing bore
            ('inlet', union([cyl(p['inletBore'] / 2, (0, -42, Z), (0, -1, 0), -42 - yB),
                             elbow(p['inletBore'] / 2, p['inletBendR'], (p['inletBendR'], yB, Z), (-1, 0, 0), (0, -1, 0)),
                             cyl(p['inletBore'] / 2, (p['inletBendR'], p['inletY'], Z), ox, p['inletEndX'] + 1 - p['inletBendR']),
                             box(-12, 12, -43, -25, 20.5, 29)])),                       # inlet bore + throat
            ('inlet', cyl(p['bypassBore'] / 2, bp(24), up, T + 1 - 24))]               # bypass bore
    if not cored_only:
        for _, c in late:
            b = b.cut(c)
    if not cast:
        b = b.cut(union([cylZ(p['holeD'] / 2, -1, p['lugZ'] + 1, x, y) for x, y in p['holes']]))  # drilled
    b = b.cut(box(54, 60, -14, 15, 7, 20))                                               # side pocket (mould)
    b = b.clean()
    if cast and fillet and not cored_only:
        b._fillet_report = dict(method='exact revolved fillet rings at the axisymmetric junctions',
                                rings=FILLET_RINGS.get('body'), r=CAST['fillet_body'],
                                note='pipe / outlet-base junctions left sharp: OCC fillet fails on them')
    return b


# ---------------- IMPELLER ----------------
def vane_face(k, z0):
    ir, hr = P['impOD'] / 2, P['impHubD'] / 2
    n = 14
    ang = lambda r: k * 60 + 35 * ((r - hr + 1) / (ir - hr + 1)) ** 1.2
    rs = [hr - 1 + (ir - 0.5 - hr + 1) * i / n for i in range(n + 1)]
    A = [V(r * math.cos(math.radians(ang(r)) + 1.5 / r), r * math.sin(math.radians(ang(r)) + 1.5 / r), z0) for r in rs]
    B = [V(r * math.cos(math.radians(ang(r)) - 1.5 / r), r * math.sin(math.radians(ang(r)) - 1.5 / r), z0) for r in rs]
    e = [Edge.makeSpline(A), Edge.makeLine(A[-1], B[-1]), Edge.makeSpline(B[::-1]), Edge.makeLine(B[0], A[0])]
    return Face.makeFromWires(Wire.assembleEdges(e))


def build_impeller(cast=False, fillet=True, log=print, state_dir=None):
    p = P
    z0 = p['impBackZ'] - (CAST['imp_face_stock'] if cast else 0)
    zh = p['impFrontZ'] + (CAST['imp_face_stock'] if cast else 0)
    zv1 = p['impFrontZ'] - 0.2 + (CAST['vane_stock'] if cast else 0)
    ir = p['impOD'] / 2
    parts = [cylZ(ir, z0, p['impBackZ'] + 3), cylZ(p['impHubD'] / 2, z0, zh)]
    zv0 = p['impBackZ'] + 2.9
    for k in range(6):
        parts.append(Solid.extrudeLinear(vane_face(k, zv0), V(0, 0, zv1 - zv0)))
    s = union(parts)
    if not cast:
        s = s.cut(cylZ(p['shaftD'] / 2, z0 - 1, zh + 1)).clean()
    elif fillet:
        s, rep = fillet_concave(s, CAST['fillet_imp'], log, state_dir)
        s._fillet_report = rep
    return s


if __name__ == '__main__':
    import time
    t = time.time()
    b = build_body(False)
    print('finished body', b.isValid(), round(b.Volume() / 1000, 3), 'cm3', round(time.time() - t, 1), 's')
    i = build_impeller(False)
    print('finished impeller', i.isValid(), round(i.Volume() / 1000, 3), 'cm3')
