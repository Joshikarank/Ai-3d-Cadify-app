"""Printed-sand moulds (cope + drag + cores + gating + risers + vents) for the cast parts of
drg. 38.018.40: item 1 body and item 4 impeller. Run from the repo root:

    .venv-cq/Scripts/python.exe tools/mold/mold.py [body|impeller|all]

Everything is derived from the as-cast solids in cq_parts.py:
  casting (nominal)  --x shrink-->  pattern size  --flip/translate-->  mould coordinates
Mould coordinates: Z' up (pouring direction), parting plane Z' = 0, X' = X, Y' = -Y.
Numbers and reasoning are recorded in notes/38.018.40-mold/NOTES.md; report.json holds the run's values.
"""
import sys, os, math, json, time
import numpy as np
import cadquery as cq
from cadquery import Solid, Vector as V

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from cq_parts import P, CAST, build_body, build_impeller, cyl, cylZ, cone, box, union  # noqa: E402
import analysis as A  # noqa: E402

OUT = 'output/38.018.40/mold'
NOTES = 'notes/38.018.40-mold'
os.makedirs(OUT, exist_ok=True)
os.makedirs(NOTES + '/img', exist_ok=True)

MAT = dict(name='Grey cast iron EN-GJL-200 / IS 210 FG 200 (ASSUMED - not stated on drg)',
           rho_solid=7.15, rho_liquid=6.95,   # g/cm3
           shrink=0.010,                      # patternmaker's (linear) contraction
           beta=0.03,                         # volumetric feed demand used for riser volume check (conservative)
           pour_T='1400-1440 °C')
S = 1 + MAT['shrink']
CLR = 0.20          # radial clearance core print -> socket (see notes: capillary check)
SAND = dict(rho=1.55, margin=30.0)   # printed furan sand bulk density g/cm3, min sand around cavity
G = 9.81


def log(*a):
    print(*a, flush=True)


# ---------------------------------------------------------------- transforms
def to_mold(s, zp):
    return s.scale(S).rotate(V(0, 0, 0), V(1, 0, 0), 180).translate(V(0, 0, S * zp))


def p2m(p, zp):
    x, y, z = p
    return np.array([S * x, -S * y, S * (zp - z)])


# ---------------------------------------------------------------- gating maths
def pour_time(W_kg, T_mm, K=1.0):
    """Grey iron < 450 kg (standard empirical rule): t = K (1.41 + T/14.59) sqrt(W)."""
    return K * (1.41 + T_mm / 14.59) * math.sqrt(W_kg)


def choke_area(W_kg, t_s, H_eff_mm, c=0.80, rho=MAT['rho_liquid']):
    """Bernoulli: A = W / (rho t c sqrt(2 g H)); returns mm2."""
    v = c * math.sqrt(2 * G * H_eff_mm / 1000)          # m/s
    return W_kg / (rho * 1000 * t_s * v) * 1e6, v


def riser_for(M_c_mm):
    """Open cylindrical top riser H = 1.5 D; cooling surfaces = side + top -> M = 0.2143 D.
    Riser must solidify after the section: M_r = 1.2 M_c."""
    M_r = 1.2 * M_c_mm
    D = max(25.0, math.ceil(M_r / 0.2143))
    return dict(M_c=M_c_mm, M_r=M_r, D=D, H=round(1.5 * D))


def sprue_parts(xs, ys, z_choke, z_top, A_c, cup_depth, z_well_bot):
    """Conical pouring cup + tapered sprue (choke at bottom) + sprue well."""
    d_c = max(10.0, 2 * math.sqrt(A_c / math.pi))
    A_c = math.pi * d_c ** 2 / 4
    L = (z_top - cup_depth) - z_choke
    A_top = A_c * math.sqrt((cup_depth + L) / cup_depth)        # continuity, free fall from the cup
    d_t = 2 * math.sqrt(A_top / math.pi)
    d_cup = max(60.0, 3 * d_t)
    parts = [cone(d_t / 2, d_cup / 2, (xs, ys, z_top - cup_depth - 0.01), (0, 0, 1), cup_depth + 1.01),
             cone(d_c / 2, d_t / 2, (xs, ys, z_choke), (0, 0, 1), L),
             cylZ(d_c, z_well_bot, z_choke + 0.01, xs, ys)]         # well: dia 2 d_c
    return parts, dict(d_choke=d_c, A_choke=A_c, d_sprue_top=d_t, sprue_len=L, d_cup=d_cup,
                       well_d=2 * d_c, well_depth=z_choke - z_well_bot)


def keys_and_sockets(x0, x1, y0, y1, inset=30, r0=10, r1=7, h=10):
    keys, socks = [], []
    for x in (x0 + inset, x1 - inset):
        for y in (y0 + inset, y1 - inset):
            keys.append(cone(r0, r1, (x, y, -0.01), (0, 0, 1), h + 0.01))
            socks.append(cone(r0 + 0.3, r1 + 0.3, (x, y, -0.01), (0, 0, 1), h + 0.31))
    return keys, socks


def bb(*solids):
    b = solids[0].BoundingBox()
    for s in solids[1:]:
        b = b.add(s.BoundingBox())
    return b


def face_types(s):
    from collections import Counter
    return dict(Counter(f.geomType() for f in s.Faces()))


def vol(s):
    return abs(s.Volume())


def ivol(a, b):
    """Volume of a ∩ b; OCC returns a null shape for a disjoint pair -> 0."""
    try:
        return vol(a.intersect(b))
    except ValueError:
        return 0.0


def export(s, name, stl=True):
    s.exportStep(f'{OUT}/{name}.step')
    if stl:
        s.exportStl(f'{OUT}/{name}.stl', tolerance=0.02, angularTolerance=0.1)


# ---------------------------------------------------------------- casting analysis
def analyse_casting(cast, label, pitch=0.5):
    cache = f'{OUT}/_{label}_analysis.json'
    key = round(vol(cast), 3)
    mesh = A.cq_mesh(cast)
    man = A.to_manifold(mesh)
    if os.path.exists(cache):
        c = json.load(open(cache, encoding='utf-8'))
        if c.get('key') == key:
            log(f'  [{label}] analysis: cached')
            return c['res'], man, mesh
    log(f'  [{label}] analysis: wall thickness, hot spots')
    pts, t = A.wall_thickness(mesh, 20000)
    ok = ~np.isnan(t)
    tt = t[ok]
    thin = pts[ok][tt < 3.5]
    spots, edt, grid, vox = A.hot_spots(man, pitch, n=6)
    for s_ in spots:
        s_['mod'] = A.section_modulus(man, s_['p'], window=3 * s_['d'])
        # heat leaves through the smallest dimension: the section across the member gives its modulus
        s_['M'] = min([v['M'] for v in s_['mod'].values()] or [s_['d'] / 4])
    res = dict(
        thickness=dict(samples=int(ok.sum()), min=float(tt.min()), p1=float(np.percentile(tt, 1)),
                       p5=float(np.percentile(tt, 5)), median=float(np.median(tt)),
                       below_3=int((tt < 3.0).sum()), below_3_5=int((tt < 3.5).sum()),
                       thin_points=thin[:: max(1, len(thin) // 40)].round(1).tolist()),
        hot_spots=[dict(p=s_['p'].round(2).tolist(), d=round(float(s_['d']), 2), M=round(float(s_['M']), 2),
                        mod={k: {kk: round(vv, 2) for kk, vv in v.items()} for k, v in s_['mod'].items()})
                   for s_ in spots],
        voxel_pitch=pitch)
    # thickness plot data
    np.savez_compressed(f'{OUT}/_{label}_thickness.npz', pts=pts, t=t)
    json.dump(dict(key=key, res=res), open(cache, 'w', encoding='utf-8'), default=float)
    return res, man, mesh


# ---------------------------------------------------------------- mould (generic)
def build_mould(label, cast, zp, cores, prints, sockets, core_vents, mould_vents, gating, risers, vents):
    """cast, cores...: part coordinates (nominal casting size). gating/risers/vents: MOULD coordinates."""
    log(f'  [{label}] mould: transform to mould coordinates')
    cast_m = to_mold(cast, zp)
    cores_m = {k: to_mold(v, zp) for k, v in cores.items()}
    sockets_m = [to_mold(s, zp) for s in sockets]
    mvents_m = [to_mold(s, zp) for s in mould_vents]
    metal_extra = gating + risers + vents                      # cavity beyond the casting
    allc = [cast_m, *cores_m.values(), *sockets_m, *metal_extra]
    b = bb(*allc)
    m = SAND['margin']
    x0, x1, y0, y1 = b.xmin - m, b.xmax + m, b.ymin - m, b.ymax + m
    z_top = gating[0].BoundingBox().zmax - 1.0      # cup cone pokes 1 mm through the top: risers/cup/vents open
    z_bot = b.zmin - m
    blk = box(x0, x1, y0, y1, z_bot, z_top)
    keys, ksock = keys_and_sockets(x0, x1, y0, y1)
    log(f'  [{label}] mould block {x1-x0:.0f} x {y1-y0:.0f} x {z_top-z_bot:.0f} mm; booleans …')
    cut = union([cast_m, *cores_m.values(), *sockets_m, *metal_extra, *mvents_m])
    sand = blk.cut(cut)
    # split 0.05 mm above Z'=0: pipe / print axes lie on Z'=0 and a split exactly through a cylinder
    # seam gives OCC an invalid face
    ZS = 0.05
    upper = box(x0 - 1, x1 + 1, y0 - 1, y1 + 1, ZS, z_top + 1)
    lower = box(x0 - 1, x1 + 1, y0 - 1, y1 + 1, z_bot - 1, ZS)
    cope = sand.intersect(upper).cut(union(ksock)).clean()
    drag = sand.intersect(lower).fuse(*keys).clean()
    cores_m = {k: v.clean() for k, v in cores_m.items()}
    gating_m = union(metal_extra)
    gaps_exp = [*sockets_m, *mvents_m]
    return dict(cast=cast_m, cores=cores_m, cope=cope, drag=drag, gating=gating_m, block=blk, gaps_exp=gaps_exp,
                block_dims=(x0, x1, y0, y1, z_bot, z_top), keys=keys, ksock=ksock, sockets=sockets_m)


def check_mould(label, M):
    log(f'  [{label}] checks: solids, interferences, volume balance')
    pieces = dict(cope=M['cope'], drag=M['drag'], **{f'core_{k}': v for k, v in M['cores'].items()},
                  **{f'chill_{k}': v for k, v in M.get('chills', {}).items()})
    res = dict(pieces={}, interference={}, )
    for k, s in pieces.items():
        res['pieces'][k] = dict(solids=len(s.Solids()), valid=s.isValid(), volume_cm3=round(vol(s) / 1000, 2),
                                faces=face_types(s))
    names = list(pieces)
    metal = M['cast'].fuse(M['gating']).clean()
    for i, a in enumerate(names):
        for bn in names[i + 1:]:
            res['interference'][f'{a}∩{bn}'] = round(ivol(pieces[a], pieces[bn]), 3)
        res['interference'][f'{a}∩metal'] = round(ivol(pieces[a], metal), 3)
    x0, x1, y0, y1, z0, z1 = M['block_dims']
    Vb = (x1 - x0) * (y1 - y0) * (z1 - z0)
    Vp = sum(vol(s) for s in pieces.values())
    Vm = vol(metal)
    blk = M['block']
    Vm_in = ivol(metal, blk)
    Vcores_in = sum(ivol(c, blk) for c in M['cores'].values())
    Vchill = sum(vol(c) for c in M.get('chills', {}).values())
    gaps = Vb - vol(M['cope']) - vol(M['drag']) - Vcores_in - Vm_in - Vchill
    # what the gaps should be: key-socket clearance + print-socket clearance + vent holes in the sand + core vents
    try:   # explicit gap solid (OCC can fail on this big union; the balance above does not need it)
        gap_solid = blk.cut(M['cope']).cut(M['drag']).cut(metal)
        for c in list(M['cores'].values()) + list(M.get('chills', {}).values()):
            gap_solid = gap_solid.cut(c)
        comps = sorted((vol(s) for s in gap_solid.Solids()), reverse=True)
        Vgs = vol(gap_solid)
    except Exception as e:
        comps, Vgs = [], float('nan')
    exp_keys = sum(vol(s) for s in M['ksock']) - sum(vol(k) for k in M['keys'])
    exp_other = 0.0
    if M.get('gaps_exp'):
        g = union(M['gaps_exp'])
        for c in M['cores'].values():
            g = g.cut(c)
        exp_other = ivol(g, blk)
    res['volume_balance'] = dict(block_cm3=round(Vb / 1000, 2), pieces_cm3=round(Vp / 1000, 2),
                                 metal_cavity_cm3=round(Vm / 1000, 3), metal_in_block_cm3=round(Vm_in / 1000, 3),
                                 residual_gaps_cm3=round(gaps / 1000, 3), gap_solid_cm3=round(Vgs / 1000, 3),
                                 gap_components=len(comps), largest_gaps_mm3=[round(c, 1) for c in comps[:12]],
                                 key_clearance_expected_cm3=round(exp_keys / 1000, 3),
                                 print_clearance_and_vents_expected_cm3=round(exp_other / 1000, 3),
                                 expected_total_cm3=round((exp_keys + exp_other) / 1000, 3))
    return res


# ================================================================ BODY
def body():
    t0 = time.time()
    rep = dict(part='1 Body – water pump (08SG3024 / 38.014.01B)')
    zp = P['pipeZ']                                   # parting plane in part coords (Z 25.4: inlet & outlet axes)
    log('[body] finished + as-cast solids')
    fin = build_body(False, log=lambda *a: None)
    brep = f'{OUT}/_body_cast.brep'
    if os.path.exists(brep):
        cast = cq.Shape.importBrep(brep)
        cast = cast.Solids()[0]
    else:
        cast = build_body(True, log=log)
        cast.exportBrep(brep)
    filled = build_body(True, cored_only=True, log=lambda *a: None)
    rep['finished'] = dict(volume_cm3=round(vol(fin) / 1000, 3), faces=face_types(fin))
    rep['casting'] = dict(volume_cm3=round(vol(cast) / 1000, 3), faces=face_types(cast), valid=cast.isValid(),
                          mass_kg=round(vol(cast) / 1000 * MAT['rho_solid'] / 1000, 3),
                          stock_check_finished_minus_cast_mm3=round(vol(fin.cut(cast)), 3))

    # ---- cores: exact complement of the casting inside the cored passages ----
    log('[body] cores = filled − casting')
    void = filled.cut(cast)
    sol = sorted(void.Solids(), key=lambda s: -vol(s))
    c1 = [s for s in sol if s.isInside(V(0, 0, 60))]
    c2 = [s for s in sol if s.isInside(V(70, P['outletY'], P['pipeZ']))]
    slivers = [round(vol(s), 3) for s in sol if s not in c1 + c2]
    assert c1 and c2, 'core voids not found'
    brgR = P['brgOD'] / 2 - CAST['bore_stock']
    bossEnd = P['bossEndZ'] + CAST['face_stock']
    Lp = dict(bearing=25.0, inlet=30.0, bypass=25.0, outlet=30.0, eye=5.0)   # print lengths
    prints1 = [cylZ(brgR, bossEnd - 0.5, bossEnd + Lp['bearing']),
               cyl(P['inletBore'] / 2, (P['inletEndX'] - 0.5, P['inletY'], zp), (1, 0, 0), 0.5 + Lp['inlet']),
               cyl(P['bypassBore'] / 2, (P['bypassX'], P['bypassTopY'] - 0.5, P['bypassZ']), (0, 1, 0), 0.5 + Lp['bypass']),
               cylZ(20, 17 - Lp['eye'], 17.3)]
    prints2 = [cyl(P['outletBore'] / 2, (P['outletEndX'] - 0.5, P['outletY'], zp), (1, 0, 0), 0.5 + Lp['outlet'])]
    socks = [cylZ(brgR + CLR, bossEnd - 0.5, bossEnd + Lp['bearing']),                       # bottom print: seated (0 end gap)
             cyl(P['inletBore'] / 2 + CLR, (P['inletEndX'] - 0.5, P['inletY'], zp), (1, 0, 0), 0.5 + Lp['inlet'] + 0.5),
             cyl(P['bypassBore'] / 2 + CLR, (P['bypassX'], P['bypassTopY'] - 0.5, P['bypassZ']), (0, 1, 0), 0.5 + Lp['bypass'] + 0.5),
             cylZ(20 + CLR, 17 - Lp['eye'] - 0.5, 17.0),
             cyl(P['outletBore'] / 2 + CLR, (P['outletEndX'] - 0.5, P['outletY'], zp), (1, 0, 0), 0.5 + Lp['outlet'] + 0.5)]
    cv = 3.0  # core vent radius (Ø6)
    cvent1 = [cylZ(cv, bossEnd + Lp['bearing'] - 30, bossEnd + Lp['bearing'] + 0.1),
              cyl(cv, (P['inletEndX'] + Lp['inlet'] - 30, P['inletY'], zp), (1, 0, 0), 30.1),
              cyl(cv, (P['bypassX'], P['bypassTopY'] + Lp['bypass'] - 30, P['bypassZ']), (0, 1, 0), 30.1)]
    cvent2 = [cyl(cv, (P['outletEndX'] + Lp['outlet'] - 30, P['outletY'], zp), (1, 0, 0), 30.1)]
    mvents = [cylZ(cv, bossEnd + Lp['bearing'] - 0.1, bossEnd + Lp['bearing'] + 80),
              cyl(cv, (P['inletEndX'] + Lp['inlet'] - 0.1, P['inletY'], zp), (1, 0, 0), 80),
              cyl(cv, (P['bypassX'], P['bypassTopY'] + Lp['bypass'] - 0.1, P['bypassZ']), (0, 1, 0), 80),
              cyl(cv, (P['outletEndX'] + Lp['outlet'] - 0.1, P['outletY'], zp), (1, 0, 0), 80)]
    C1 = union(c1 + prints1).cut(union(cvent1)).clean()
    C2 = union(c2 + prints2).cut(union(cvent2)).clean()
    rep['cores'] = dict(C1=dict(desc='inlet chamber + eye + seal bore + bearing bore + inlet bore + bypass bore',
                                void_cm3=round(sum(vol(s) for s in c1) / 1000, 3), core_cm3=round(vol(C1) / 1000, 3)),
                        C2=dict(desc='outlet bore', void_cm3=round(sum(vol(s) for s in c2) / 1000, 3),
                                core_cm3=round(vol(C2) / 1000, 3)),
                        slivers_dropped_mm3=slivers, print_lengths=Lp, clearance=CLR)

    # ---- analysis → risers ----
    an, man, mesh = analyse_casting(cast, 'body')
    rep['analysis'] = an
    # risers sit on the top face (rear/gasket face, Z = -2 → Z' = S(zp+2)) above the hot spots of the flange
    z_face = S * (zp + CAST['face_stock'])
    top_spots = [h for h in an['hot_spots'] if h['p'][2] < 21]          # in the flange (Z < blockZ): feedable from top face
    Mmax = max(h['M'] for h in top_spots)
    top_spots = [h for h in top_spots if h['M'] >= 0.85 * Mmax]          # every equivalent flange hot spot
    rinfo = []
    for h in top_spots:
        r = riser_for(h['M'])
        xm, ym, _ = p2m(h['p'], zp)
        rinfo.append(dict(at_part=h['p'], at_mould=[round(xm, 2), round(ym, 2)], **r))
    # feed volume check (risers H = 1.5 D)
    Vc = vol(cast) * S ** 3
    Vr = sum(math.pi * r['D'] ** 2 / 4 * r['H'] for r in rinfo)
    eta = 0.14
    rep['risers'] = dict(list=rinfo, V_risers_cm3=round(Vr / 1000, 2),
                         V_required_cm3=round(MAT['beta'] * Vc / (eta - MAT['beta']) / 1000, 2), efficiency=eta)
    z_top = z_face + max(r['H'] for r in rinfo)

    # ---- gating ----
    lugs = [p2m((x, y, 0), zp)[:2] for x, y in P['holes'] if x < 0]       # −X lugs (mould coords)
    lug_r = S * P['lugR']
    T_avg = an['thickness']['median']
    M_cast = vol(cast) * S ** 3 / 1000 * MAT['rho_solid'] / 1000
    W_est = (M_cast + Vr / 1000 * MAT['rho_solid'] / 1000) / 0.80        # gating ≈ 20 % of poured metal
    t_p = pour_time(W_est, T_avg)
    zc_top = z_face                                         # casting top (Z')
    zc_bot = S * (zp - (bossEnd))                           # casting bottom (Z')
    Ccast = zc_top - zc_bot
    r_ratio, g_ratio = 2.0, 1.5
    cup = 30.0
    for _ in range(3):                                      # cope height <-> head <-> choke
        Hs = z_top - 0.0                                    # metal level (cup top) above parting plane
        H_eff = Hs - zc_top ** 2 / (2 * Ccast)              # parting-line gating
        A_c, v_c = choke_area(W_est, t_p, H_eff)
        A_r, A_g = r_ratio * A_c, g_ratio * A_c
        # runner: in drag (Z' -h_r..0), 1:2 (w:h); ingates: in cope (Z' 0..h_g) into the -X lugs
        w_r = math.sqrt(A_r / 2); h_r = 2 * w_r
        z_top = max(z_face + max(r['H'] for r in rinfo), cup + 40.0)
    # risers: open if they reach the cope top, otherwise blind + Ø5 atmospheric vent
    risers, rvents = [], []
    for r in rinfo:
        xm, ym = r['at_mould']
        if z_top > z_face + r['H'] + 1:
            risers.append(cylZ(r['D'] / 2, z_face - 0.5, z_face + r['H'], xm, ym))
            rvents.append(cylZ(2.5, z_face + r['H'] - 1, z_top + 1, xm, ym))
            r['type'] = 'blind + Ø5 atmospheric vent'
        else:
            risers.append(cylZ(r['D'] / 2, z_face - 0.5, z_top + 1, xm, ym))
            r['type'] = 'open'
    # ingates in the cope, Z' 0..5: below the flange (starts Z' 5.45) so they touch only the lugs and stay
    # clear of the note-9 marking pad on the −X flange face. Largest ingate ratio <= 1.5 that fits the lug width.
    h_g = 5.0
    g_ratio = min(1.5, 2 * 0.95 * (2 * lug_r) * h_g / A_c)
    assert g_ratio >= 1.1, f'ingates cannot stay unpressurized (ratio {g_ratio:.2f})'
    A_g = g_ratio * A_c
    w_g = (A_g / 2) / h_g
    x_lug = lugs[0][0]
    x_cr = x_lug - lug_r - 18 - w_r / 2                    # cross runner centre
    x_f = x_cr - w_r / 2 - 30                              # filter centre
    FIL = dict(w=50.0, h=50.0, t=22.0)
    x_s = x_f - FIL['t'] / 2 - 25 - w_r                     # sprue centre
    ylo = min(l[1] for l in lugs) - w_g / 2 - 15
    yhi = max(l[1] for l in lugs) + w_g / 2 + 15
    sp, spi = sprue_parts(x_s, 0, 0.0, z_top, A_c, cup, -h_r - 0.5 * h_r)   # choke at the parting plane
    gat = sp + [
        box(x_s, x_cr + w_r / 2, -w_r / 2, w_r / 2, -h_r, 0),                 # main runner (drag)
        box(x_cr - w_r / 2, x_cr + w_r / 2, ylo, yhi, -h_r, 0),               # cross runner (ends = dross traps)
        box(x_f - FIL['t'] / 2 - 0.5, x_f + FIL['t'] / 2 + 0.5, -FIL['w'] / 2 - 0.2, FIL['w'] / 2 + 0.2,
            -h_r / 2 - FIL['h'] / 2 - 0.2, -h_r / 2 + FIL['h'] / 2 + 0.2),        # filter print
    ]
    for (xl, yl) in lugs:
        gat.append(box(x_cr - w_r / 2 + 1, xl, yl - w_g / 2, yl + w_g / 2, -0.01, h_g))   # ingate (cope, overlaps lug)
    filt = box(x_f - FIL['t'] / 2, x_f + FIL['t'] / 2, -FIL['w'] / 2, FIL['w'] / 2, -h_r / 2 - FIL['h'] / 2, -h_r / 2 + FIL['h'] / 2)
    # ---- vents (mould coords): last-to-fill high points ----
    vents = list(rvents)
    vpts = [((P['outletEndX'] - 1.5, P['outletY'], zp - P['outletBeadD'] / 2), 3.0),
            ((P['inletEndX'] - 1.5, P['inletY'], zp - P['inletBeadD'] / 2), 3.0),
            ((P['holes'][2][0], P['holes'][2][1], -CAST['face_stock']), 4.0),
            ((P['holes'][3][0], P['holes'][3][1], -CAST['face_stock']), 4.0)]
    kept = []
    for p, r in vpts:
        xm, ym, zm = p2m(p, zp)
        # a riser within reach already vents this area (and the vent would cut into it)
        if any(math.hypot(xm - q['at_mould'][0], ym - q['at_mould'][1]) < q['D'] / 2 + r + 8 for q in rinfo):
            continue
        vents.append(cylZ(r, zm - 0.6, z_top + 1, xm, ym))
        kept.append((p, r))
    vpts = kept
    rep['gating'] = dict(
        W_estimate_kg=round(W_est, 3), casting_kg=round(M_cast, 3), T_avg_mm=round(T_avg, 2), pour_time_s=round(t_p, 2),
        sprue_height_mm=round(Hs, 1), casting_height_mm=round(Ccast, 1), above_parting_mm=round(zc_top, 1),
        H_eff_mm=round(H_eff, 1), v_choke_m_s=round(v_c, 3), A_choke_mm2=round(A_c, 1), ratio=f'1 : 2 : {g_ratio:.2f}',
        runner=dict(w=round(w_r, 1), h=round(h_r, 1), A=round(w_r * h_r, 1)),
        ingates=dict(n=2, w=round(w_g, 1), h=h_g, A_total=round(2 * w_g * h_g, 1), into='−X mounting lugs, cope side of the parting line (Z\' 0..5, below the flange)'),
        filter=dict(**FIL, type='ceramic foam (SiC) 10 ppi', face_area=FIL['w'] * FIL['h']),
        v_ingate_m_s=round(v_c * A_c / (2 * w_g * h_g), 3), **spi,
        layout_mould=dict(x_sprue=round(x_s, 1), x_filter=round(x_f, 1), x_cross_runner=round(x_cr, 1)),
        vents=[dict(at_part=list(p), d=2 * r) for p, r in vpts])

    cores = dict(C1=C1, C2=C2)
    M = build_mould('body', cast, zp, cores, None, socks, None, mvents + cvent1 + cvent2, gat, risers, vents)
    M['filter'] = filt
    # ---- chill: the pour simulation (tools/mold/pour_sim.py) showed the bearing boss + hub ring
    # freezing last (~110 s) while the thin housing walls that connect them to the risers freeze at
    # 20-40 s -> isolated liquid pocket. No riser can reach it (core C1 above, boss points down).
    # Fix = conformal external chill: the drag sand around the boss / under the hub ring is replaced
    # by a grey-iron (or steel) insert, which extracts heat ~10x faster than sand (effusivity
    # 12 000 vs 1 170 W s^0.5 m^-2 K^-1). It is dropped into its pocket in the drag from above
    # before the cores are set (its top face is the parting plane, so it is not trapped).
    CHILL = dict(r=40.0, z0=-64.0)   # whole bearing boss (its end face, Z' ~ -66, stays in sand)
    zone = Solid.makeCylinder(CHILL['r'], 0.05 - CHILL['z0'], V(0, 0, CHILL['z0']))
    chill = M['drag'].intersect(zone).clean()
    parts_ch = sorted(chill.Solids(), key=lambda x: -x.Volume())
    chill = parts_ch[0]
    M['drag'] = M['drag'].cut(chill).clean()
    M['chills'] = dict(hub=chill)
    rep['chill'] = dict(where='around the bearing boss and under the hub ring (drag), r <= 40 mm, Z\' -64 .. 0',
                        why='pour simulation: isolated liquid pocket at the boss / hub ring (last to freeze, cut off from the risers)',
                        material='grey iron or steel chill, clean, dry, refractory-washed (zircon), pre-heated ~150 degC',
                        volume_cm3=round(vol(chill) / 1000, 1), mass_kg=round(vol(chill) * 7.2e-6, 2),
                        fragments_dropped_mm3=[round(x.Volume(), 1) for x in parts_ch[1:]], drag_solids=len(M['drag'].Solids()))
    log(f'  [body] chill {rep["chill"]["volume_cm3"]} cm3, {rep["chill"]["mass_kg"]} kg; drag solids {rep["chill"]["drag_solids"]}')
    for k in ('cope', 'drag'):
        M[k].exportBrep(f'{OUT}/_body_{k}.brep')
    for k, c in M['cores'].items():
        c.exportBrep(f'{OUT}/_body_core_{k}.brep')
    chk = check_mould('body', M)
    rep['mould'] = dict(block_mm=[round(M['block_dims'][1] - M['block_dims'][0], 1),
                                  round(M['block_dims'][3] - M['block_dims'][2], 1),
                                  round(M['block_dims'][5] - M['block_dims'][4], 1)],
                        parting_plane='Z 25.4 (part) = Z\' 0 (mould)', up='−Z of the part (gasket face up)', **chk)
    # cope lift (metallostatic) and core buoyancy
    rho = MAT['rho_liquid'] * 1e-6  # kg/mm3
    metal = M['cast'].fuse(M['gating'])
    up_box = box(-1e3, 1e3, -1e3, 1e3, 0, 1e3)
    metal_up = metal.intersect(up_box)
    proj = A.to_manifold(A.cq_mesh(metal_up)).project().area()
    F_metal = rho * G * (proj * Hs - vol(metal_up))
    Vsub = sum(vol(s) for s in c1 + c2) * S ** 3
    F_core = (rho - SAND['rho'] * 1e-6) * G * Vsub
    W_cope = SAND['rho'] * 1e-6 * vol(M['cope']) * G
    rep['cope_lift'] = dict(projected_area_mm2=round(proj, 0), F_metal_N=round(F_metal, 1), F_core_buoyancy_N=round(F_core, 1),
                            cope_weight_N=round(W_cope, 1), net_N=round(F_metal + F_core - W_cope, 1),
                            clamp_N_recommended=round(max(0, 1.5 * (F_metal + F_core) - W_cope), 1))
    # ---- exports ----
    log('[body] exports')
    export(fin, 'body_finished', stl=False)
    export(cast, 'body_casting', stl=False)
    export(cast.scale(S), 'body_pattern_size', stl=False)
    export(M['cope'], 'body_mould_cope')
    export(M['drag'], 'body_mould_drag')
    export(M['cores']['C1'], 'body_core_C1')
    export(M['cores']['C2'], 'body_core_C2')
    export(M['chills']['hub'], 'body_chill_hub')
    export(filt, 'body_filter_50x50x22', stl=False)
    asm = cq.Assembly(name='38.018.40_body_mould')
    asm.add(M['drag'], name='drag', color=cq.Color(0.80, 0.70, 0.50, 1))
    asm.add(M['cope'], name='cope', color=cq.Color(0.90, 0.82, 0.62, 0.5))
    asm.add(M['cores']['C1'], name='core_C1', color=cq.Color(0.45, 0.55, 0.70, 1))
    asm.add(M['cores']['C2'], name='core_C2', color=cq.Color(0.45, 0.70, 0.60, 1))
    asm.add(filt, name='filter', color=cq.Color(0.3, 0.3, 0.3, 1))
    asm.add(M['chills']['hub'], name='chill', color=cq.Color(0.30, 0.33, 0.38, 1))
    asm.add(M['cast'], name='casting_reference', color=cq.Color(0.85, 0.35, 0.25, 1))
    asm.add(M['gating'], name='gating_risers_vents_reference', color=cq.Color(0.95, 0.55, 0.2, 1))
    try:
        asm.export(f'{OUT}/body_mould_assembly.step')
    except AttributeError:
        asm.save(f'{OUT}/body_mould_assembly.step')
    M['metal'] = metal
    sections_plot('body', M, zp, [('y', 0.0, 'Y\'=0 – through pump axis, sprue, filter, risers'),
                                  ('x', float(p2m((-53, 0, 0), zp)[0]), 'X\'=−53.5 – through −X lugs and ingates'),
                                  ('y', float(p2m((0, P['outletY'], 0), zp)[1]), 'outlet pipe + core C2'),
                                  ('y', float(p2m((0, P['inletY'], 0), zp)[1]), 'inlet pipe + core C1'),
                                  ('z', 3.0, 'Z\'=+3 (just above parting) – runners, cores'),
                                  ('z', -3.0, 'Z\'=−3 (just below parting) – ingates')])
    rep['time_s'] = round(time.time() - t0, 1)
    return rep


# ================================================================ IMPELLER
def impeller():
    t0 = time.time()
    rep = dict(part='4 Impeller – water pump (37447194(N) / 38.002.01(N))')
    log('[impeller] finished + as-cast solids')
    fin = build_impeller(False)
    brep = f'{OUT}/_imp_cast.brep'
    if os.path.exists(brep):
        cast = cq.Shape.importBrep(brep).Solids()[0]
    else:
        cast = build_impeller(True, log=log)
        cast.exportBrep(brep)
    zp = P['impBackZ'] - CAST['imp_face_stock']          # parting = cast back face (flat-back casting)
    rep['finished'] = dict(volume_cm3=round(vol(fin) / 1000, 3), faces=face_types(fin))
    rep['casting'] = dict(volume_cm3=round(vol(cast) / 1000, 3), faces=face_types(cast), valid=cast.isValid(),
                          mass_kg=round(vol(cast) / 1000 * MAT['rho_solid'] / 1000, 4),
                          stock_check_finished_minus_cast_mm3=round(vol(fin.cut(cast)), 3))
    an, man, mesh = analyse_casting(cast, 'impeller', pitch=0.25)
    rep['analysis'] = an
    hs = max(an['hot_spots'], key=lambda h: h['M'])
    r = riser_for(hs['M'])
    D = max(r['D'], 26)
    r.update(D=D, H=round(1.5 * D))
    Vc = vol(cast) * S ** 3
    T_avg = an['thickness']['median']
    M_cast = Vc / 1000 * MAT['rho_solid'] / 1000
    z_run = 6.0                                                   # runner floor: 6 mm sand over the back face
    cup = 25.0
    z_top = r['H']
    Vr = math.pi * D ** 2 / 4 * r['H']                            # blind riser H = 1.5 D
    for _ in range(3):                                            # cope height <-> head <-> choke
        W_est = (M_cast + Vr / 1000 * MAT['rho_solid'] / 1000) / 0.8
        t_p = pour_time(W_est, T_avg)
        H_eff = z_top - z_run                                     # top-gated through riser
        A_c, v_c = choke_area(W_est, t_p, H_eff)
        A_r = 2 * A_c
        w_r = max(8.0, math.sqrt(A_r / 2)); h_r = max(10.0, A_r / w_r)
        z_top = max(r['H'], z_run + h_r + cup + 30.0)              # room for cup + >= 30 mm sprue
    # blind riser on hub centre (back face, machined) + Ø5 pencil vent to atmosphere keeps it open-acting
    blind = z_top > r['H'] + 1
    risers = [cylZ(D / 2, -0.5, r['H'], 0, 0)] if blind else [cylZ(D / 2, -0.5, z_top + 1, 0, 0)]
    riser_vent = [cylZ(2.5, r['H'] - 1, z_top + 1, 0, 0)] if blind else []
    r['type'] = 'blind + Ø5 atmospheric vent' if blind else 'open'
    rep['risers'] = dict(list=[dict(at_part=[0, 0, zp], **r)], V_risers_cm3=round(Vr / 1000, 2),
                         V_required_cm3=round(MAT['beta'] * Vc / (0.14 - MAT['beta']) / 1000, 2), efficiency=0.14,
                         note='hot riser: the runner feeds the casting through the riser')
    x_s = -(D / 2 + 45)
    sp, spi = sprue_parts(x_s, 0, z_run + h_r, z_top, A_c, cup, max(1.0, z_run - 5))
    gat = sp + [box(x_s, 0, -w_r / 2, w_r / 2, z_run, z_run + h_r)]          # runner into riser side
    vents = list(riser_vent)
    vpts = []
    for a in (90, 210, 330):
        x, y = 26 * math.cos(math.radians(a)), 26 * math.sin(math.radians(a))
        vpts.append((x, y))
        xm, ym, _ = p2m((x, y, zp), zp)
        vents.append(cylZ(2.5, -0.6, z_top + 1, xm, ym))
    rep['gating'] = dict(W_estimate_kg=round(W_est, 3), casting_kg=round(M_cast, 4), T_avg_mm=round(T_avg, 2),
                         pour_time_s=round(t_p, 2), H_eff_mm=round(H_eff, 1), v_choke_m_s=round(v_c, 3),
                         A_choke_calc_mm2=round(A_c, 1), runner=dict(w=round(w_r, 1), h=round(h_r, 1), floor_Z=z_run),
                         **spi, vents=[dict(at_part=[round(x, 1), round(y, 1), zp], d=5.0) for x, y in vpts],
                         scheme='top-gated through hot riser on hub; casting entirely in drag (flat back on parting plane)')
    M = build_mould('impeller', cast, zp, {}, None, [], None, [], gat, risers, vents)
    chk = check_mould('impeller', M)
    rep['mould'] = dict(block_mm=[round(M['block_dims'][1] - M['block_dims'][0], 1),
                                  round(M['block_dims'][3] - M['block_dims'][2], 1),
                                  round(M['block_dims'][5] - M['block_dims'][4], 1)],
                        parting_plane=f'Z {zp} (cast back face) = Z\' 0', up='−Z of the part (vanes down)', **chk)
    log('[impeller] exports')
    export(fin, 'impeller_finished', stl=False)
    export(cast, 'impeller_casting', stl=False)
    export(cast.scale(S), 'impeller_pattern_size', stl=False)
    export(M['cope'], 'impeller_mould_cope')
    export(M['drag'], 'impeller_mould_drag')
    asm = cq.Assembly(name='38.018.40_impeller_mould')
    asm.add(M['drag'], name='drag', color=cq.Color(0.80, 0.70, 0.50, 1))
    asm.add(M['cope'], name='cope', color=cq.Color(0.90, 0.82, 0.62, 0.5))
    asm.add(M['cast'], name='casting_reference', color=cq.Color(0.85, 0.35, 0.25, 1))
    asm.add(M['gating'], name='gating_risers_vents_reference', color=cq.Color(0.95, 0.55, 0.2, 1))
    try:
        asm.export(f'{OUT}/impeller_mould_assembly.step')
    except AttributeError:
        asm.save(f'{OUT}/impeller_mould_assembly.step')
    M['metal'] = M['cast'].fuse(M['gating'])
    sections_plot('impeller', M, zp, [('y', 0.0, 'Y\'=0 – through hub, riser, runner, sprue'),
                                      ('z', -10.0, 'Z\'=−10 – through vanes'),
                                      ('z', 8.0, 'Z\'=+8 – runner level')])
    rep['time_s'] = round(time.time() - t0, 1)
    return rep


# ================================================================ section plots
def sections_plot(label, M, zp, planes):
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    from matplotlib.path import Path as MPath
    from matplotlib.patches import PathPatch
    log(f'  [{label}] section plots')
    layers = [('drag', M['drag'], '#cdb27f'), ('cope', M['cope'], '#e6d3a3')]
    for k, c in M['cores'].items():
        layers.append((f'core {k}', c, '#7f95b5' if k == 'C1' else '#7fb59f'))
    for k, c in M.get('chills', {}).items():
        layers.append((f'chill ({k})', c, '#4a5260'))
    layers.append(('metal (casting + gating)', M['metal'], '#d9583b'))
    mans = [(n, A.manifold_of(s), c) for n, s, c in layers]
    n = len(planes)
    cols = 2 if n > 1 else 1
    rows = math.ceil(n / cols)
    fig, axs = plt.subplots(rows, cols, figsize=(9 * cols, 6.5 * rows))
    axs = np.atleast_1d(axs).ravel()
    for ax, (axis, c, title) in zip(axs, planes):
        for name, man, col in mans:
            g = A.section(man, axis, c)
            geoms = getattr(g, 'geoms', [g])
            first = True
            for pg in geoms:
                if pg.is_empty or pg.geom_type != 'Polygon':
                    continue
                verts, codes = [], []
                for ring in [pg.exterior, *pg.interiors]:
                    xs, ys = ring.xy
                    if axis == 'y':
                        xs, ys = ys, xs   # plot X' horizontal, Z' vertical
                    pts = list(zip(xs, ys))
                    verts += pts
                    codes += [MPath.MOVETO] + [MPath.LINETO] * (len(pts) - 2) + [MPath.CLOSEPOLY]
                ax.add_patch(PathPatch(MPath(verts, codes), fc=col, ec='k', lw=0.3, label=name if first else None))
                first = False
        ax.autoscale_view()
        ax.axhline(0, color='b', lw=0.6, ls='--') if axis != 'z' else None
        ax.set_aspect('equal')
        lab = {'x': ("Y'", "Z'"), 'y': ("X'", "Z'"), 'z': ("X'", "Y'")}[axis]
        ax.set_xlabel(lab[0] + ' mm'); ax.set_ylabel(lab[1] + ' mm')
        ax.set_title(f'{axis.upper()}\' = {c:.1f}: {title}', fontsize=10)
        ax.grid(alpha=0.3)
        h, l = ax.get_legend_handles_labels()
        d = dict(zip(l, h))
        ax.legend(d.values(), d.keys(), fontsize=7, loc='lower right')
    for ax in axs[n:]:
        ax.axis('off')
    fig.suptitle(f'38.018.40 {label} mould sections (mould coords, Z\' up, parting plane Z\'=0 dashed)')
    fig.tight_layout()
    fig.savefig(f'{NOTES}/img/{label}_mould_sections.png', dpi=110)
    plt.close(fig)


if __name__ == '__main__':
    which = sys.argv[1] if len(sys.argv) > 1 else 'all'
    reps = {}
    rp = f'{OUT}/report.json'
    if os.path.exists(rp):
        reps = json.load(open(rp, encoding='utf-8'))
    reps['material'] = MAT
    reps['shrink_scale'] = S
    reps['allowances'] = CAST
    if which in ('impeller', 'all'):
        reps['impeller'] = impeller()
        json.dump(reps, open(rp, 'w', encoding='utf-8'), indent=1, ensure_ascii=False, default=float)
    if which in ('body', 'all'):
        reps['body'] = body()
        json.dump(reps, open(rp, 'w', encoding='utf-8'), indent=1, ensure_ascii=False, default=float)
    log('done ->', rp)
