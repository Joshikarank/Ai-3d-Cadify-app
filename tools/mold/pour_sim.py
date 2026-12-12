"""In-house pour + solidification simulation for the 38.018.40 printed-sand moulds.

What it does (all free / local: numpy + numba + scipy, geometry from public/mold/*.stl):
  1. Voxelises the metal (casting + gating) in mould coordinates on a uniform grid; everything
     else inside the mould block is bonded sand (mould + cores).
  2. FILLING: gravity priority-flood from the sprue base. A cell is reached once the metal level
     has risen to the lowest "spill height" on any path from the sprue (falling metal is free,
     climbing needs the level). Ties fill bottom-up. Time = poured volume / constant flow rate,
     with the total equal to the calculated pour time. While filling, the heat equation runs; a
     newly-wetted cell takes the enthalpy of the hottest metal neighbour that feeds it, so the
     metal front loses heat as it travels (misrun / cold-shut check). Sprue cells are held at
     the pouring temperature while pouring.
  3. SOLIDIFICATION: explicit finite-volume enthalpy method, grey iron (latent heat released
     as primary austenite between liquidus and eutectic, then the eutectic plateau), furan
     silica sand. Records per metal cell: fill time, temperature at fill, time at liquidus,
     time at fs = 0.7 (feeding stops), time at solidus, Niyama G/sqrt(dT/dt).
  4. SHRINKAGE: sweeps the fs = 0.7 front; any liquid pocket that loses its liquid connection
     to a riser / the sprue is an isolated pocket (shrinkage risk); volume and location logged.

This is an engineering check, not a CFD code: no momentum / turbulence, constant properties.
Run:  .venv-cq/Scripts/python.exe tools/mold/pour_sim.py validate | body | impeller
"""
import functools
import heapq
import json
import os
import sys
import time

import numba as nb
import numpy as np
import trimesh
from matplotlib.path import Path
from scipy import ndimage

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import analysis as A  # noqa: E402

print = functools.partial(print, flush=True)  # noqa: A001 (live logs)
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PUB = os.path.join(ROOT, 'public', 'mold')
OUT = os.path.join(ROOT, 'output', '38.018.40', 'mold', 'sim')
os.makedirs(OUT, exist_ok=True)
os.makedirs(os.path.join(PUB, 'sim'), exist_ok=True)

# ---------------------------------------------------------------- material data (SI)
IRON = dict(rho=7000.0, c=800.0, k=35.0, L=230e3,       # grey iron EN-GJL-200, CE ~4.0
            T_liq=1175.0, T_eut=1150.0, T_sol=1140.0, fs_eut=0.30)
SAND = dict(rho=1500.0, c=1100.0, k=0.80)                # printed furan silica sand
CHILL = dict(rho=7200.0, c=600.0, k=40.0)                # grey-iron / steel chill insert
H_CHILL = 2000.0                                         # W/m2K, coated (zircon-washed) chill / iron interface
T_FLOW_LOSS = 10.0                                       # degC lost between cup and ingates while pouring
T0 = 25.0
FS_CRIT = 0.70                                           # mass feeding stops
POUR = {'body': 1380.0, 'impeller': 1400.0}              # low end of the recommended range
PITCH = {'body': 1.0, 'impeller': 0.6}                   # mm
BETA = 0.03                                              # liquid + solidification shrink, no graphite credit


def iron_breaks():
    r, c, L = IRON['rho'], IRON['c'], IRON['L']
    Ts, Te, Tl, fe = IRON['T_sol'], IRON['T_eut'], IRON['T_liq'], IRON['fs_eut']
    Hs = r * c * Ts
    He = r * c * Te + r * L * (1 - fe)
    Hl = r * c * Tl + r * L
    return Hs, He, Hl


def H_of_T(T):
    r, c, L = IRON['rho'], IRON['c'], IRON['L']
    Ts, Te, Tl, fe = IRON['T_sol'], IRON['T_eut'], IRON['T_liq'], IRON['fs_eut']
    if T >= Tl:
        fs = 0.0
    elif T >= Te:
        fs = fe * (Tl - T) / (Tl - Te)
    elif T >= Ts:
        fs = fe + (1 - fe) * (Te - T) / (Te - Ts)
    else:
        fs = 1.0
    return r * c * T + r * L * (1 - fs)


def T_at_fs(fs):
    Ts, Te, Tl, fe = IRON['T_sol'], IRON['T_eut'], IRON['T_liq'], IRON['fs_eut']
    if fs <= fe:
        return Tl - fs / fe * (Tl - Te)
    return Te - (fs - fe) / (1 - fe) * (Te - Ts)


# ---------------------------------------------------------------- kernels
@nb.njit(inline='always')
def _face(a, b, ma, mb, dx, hc):
    # face conductivity (W/m K); metal-chill faces get the coating / gap resistance 1/hc in series
    if a == 0.0 or b == 0.0:
        return 0.0
    if (ma == 2 and mb == 4) or (ma == 4 and mb == 2):
        return dx / (0.5 * dx / a + 0.5 * dx / b + 1.0 / hc)
    return 2.0 * a * b / (a + b)


@nb.njit(parallel=True, fastmath=True, cache=True)
def step(T, Tn, H, k, mat, nx, ny, nz, cdt, rc_m, rL, Ts, Te, Tl, Hs, He, Hl, rc_tab,
         midx, t, dt, dx_mm, tliq, tcrit, tsol, nyama, Tcr, Tny, teut, dx, hc):
    sx = ny * nz
    for i in nb.prange(nx):
        for j in range(ny):
            for l in range(nz):
                c = i * sx + j * nz + l
                kc = k[c]
                Tc = T[c]
                mc = mat[c]
                if kc == 0.0:
                    Tn[c] = Tc
                    continue
                s = 0.0
                if i > 0:
                    s += _face(kc, k[c - sx], mc, mat[c - sx], dx, hc) * (T[c - sx] - Tc)
                if i < nx - 1:
                    s += _face(kc, k[c + sx], mc, mat[c + sx], dx, hc) * (T[c + sx] - Tc)
                if j > 0:
                    s += _face(kc, k[c - nz], mc, mat[c - nz], dx, hc) * (T[c - nz] - Tc)
                if j < ny - 1:
                    s += _face(kc, k[c + nz], mc, mat[c + nz], dx, hc) * (T[c + nz] - Tc)
                if l > 0:
                    s += _face(kc, k[c - 1], mc, mat[c - 1], dx, hc) * (T[c - 1] - Tc)
                if l < nz - 1:
                    s += _face(kc, k[c + 1], mc, mat[c + 1], dx, hc) * (T[c + 1] - Tc)
                h = H[c] + cdt * s
                H[c] = h
                if mat[c] == 2:
                    if h <= Hs:
                        tn = h / rc_m
                    elif h <= He:
                        tn = Ts + (h - Hs) / (He - Hs) * (Te - Ts)
                    elif h <= Hl:
                        tn = Te + (h - He) / (Hl - He) * (Tl - Te)
                    else:
                        tn = (h - rL) / rc_m
                    m = midx[c]
                    if tliq[m] < 0.0 and tn < Tl:
                        tliq[m] = t
                    if tcrit[m] < 0.0 and tn < Tcr:
                        tcrit[m] = t
                    if teut[m] < 0.0 and tn < Te:
                        teut[m] = t
                    if tsol[m] < 0.0 and tn < Ts:
                        tsol[m] = t
                    if nyama[m] < 0.0 and Tc >= Tny and tn < Tny:
                        g2 = 0.0
                        # gradient inside the metal only (one-sided at the sand wall)
                        a = mat[c - sx] == 2 if i > 0 else False
                        b = mat[c + sx] == 2 if i < nx - 1 else False
                        if a and b:
                            g = (T[c + sx] - T[c - sx]) * 0.5
                        elif a:
                            g = Tc - T[c - sx]
                        elif b:
                            g = T[c + sx] - Tc
                        else:
                            g = 0.0
                        g2 += g * g
                        a = mat[c - nz] == 2 if j > 0 else False
                        b = mat[c + nz] == 2 if j < ny - 1 else False
                        if a and b:
                            g = (T[c + nz] - T[c - nz]) * 0.5
                        elif a:
                            g = Tc - T[c - nz]
                        elif b:
                            g = T[c + nz] - Tc
                        else:
                            g = 0.0
                        g2 += g * g
                        a = mat[c - 1] == 2 if l > 0 else False
                        b = mat[c + 1] == 2 if l < nz - 1 else False
                        if a and b:
                            g = (T[c + 1] - T[c - 1]) * 0.5
                        elif a:
                            g = Tc - T[c - 1]
                        elif b:
                            g = T[c + 1] - Tc
                        else:
                            g = 0.0
                        g2 += g * g
                        G = np.sqrt(g2) / dx_mm              # degC / mm
                        rate = (Tc - tn) / dt                 # degC / s
                        nyama[m] = G / np.sqrt(rate) if rate > 0 else 99.0
                else:
                    tn = h / rc_tab[mat[c]]
                Tn[c] = tn


@nb.njit(cache=True)
def activate(order_cells, a, b, T, H, k, mat, nx, ny, nz, Hpour, Tpour, kiron, rc_m, rL,
             Ts, Te, Tl, Hs, He, Hl, midx, tfillT):
    """Wet cells order_cells[a:b] in fill order; each takes the hottest wetted metal neighbour."""
    sx = ny * nz
    for q in range(a, b):
        c = order_cells[q]
        i = c // sx
        j = (c // nz) % ny
        l = c % nz
        best = -1.0
        if i > 0 and mat[c - sx] == 2 and H[c - sx] > best:
            best = H[c - sx]
        if i < nx - 1 and mat[c + sx] == 2 and H[c + sx] > best:
            best = H[c + sx]
        if j > 0 and mat[c - nz] == 2 and H[c - nz] > best:
            best = H[c - nz]
        if j < ny - 1 and mat[c + nz] == 2 and H[c + nz] > best:
            best = H[c + nz]
        if l > 0 and mat[c - 1] == 2 and H[c - 1] > best:
            best = H[c - 1]
        if l < nz - 1 and mat[c + 1] == 2 and H[c + 1] > best:
            best = H[c + 1]
        h = best if best > 0 else Hpour
        H[c] = h
        if h <= Hs:
            tn = h / rc_m
        elif h <= He:
            tn = Ts + (h - Hs) / (He - Hs) * (Te - Ts)
        elif h <= Hl:
            tn = Te + (h - He) / (Hl - He) * (Tl - Te)
        else:
            tn = (h - rL) / rc_m
        T[c] = tn
        mat[c] = 2
        k[c] = kiron
        tfillT[midx[c]] = tn


@nb.njit(cache=True)
def priority_flood(metal, seed, nx, ny, nz):
    """Fill rank of every metal cell (-1 = seed, -2 = never reached)."""
    n = nx * ny * nz
    sx = ny * nz
    rank = np.full(n, -2, np.int64)
    visited = np.zeros(n, np.uint8)
    nmet = 0
    for c in range(n):
        if metal[c]:
            nmet += 1
    ids = np.empty(nmet + 1, np.int64)
    heap = [np.int64(0)]
    heap.pop()
    cnt = 0
    MASK = (np.int64(1) << 36) - 1
    for c in range(n):
        if seed[c]:
            visited[c] = 1
            rank[c] = -1
    for c in range(n):
        if not seed[c]:
            continue
        i = c // sx
        j = (c // nz) % ny
        l = c % nz
        for d in range(6):
            if d == 0 and i > 0:
                e = c - sx
            elif d == 1 and i < nx - 1:
                e = c + sx
            elif d == 2 and j > 0:
                e = c - nz
            elif d == 3 and j < ny - 1:
                e = c + nz
            elif d == 4 and l > 0:
                e = c - 1
            elif d == 5 and l < nz - 1:
                e = c + 1
            else:
                continue
            if metal[e] and not visited[e]:
                visited[e] = 1
                z = e % nz
                ids[cnt] = e
                heapq.heappush(heap, (np.int64(z) << 45) | (np.int64(z) << 36) | np.int64(cnt))
                cnt += 1
    r = 0
    while len(heap) > 0:
        key = heapq.heappop(heap)
        c = ids[key & MASK]
        pr = key >> 45
        rank[c] = r
        r += 1
        i = c // sx
        j = (c // nz) % ny
        l = c % nz
        for d in range(6):
            if d == 0 and i > 0:
                e = c - sx
            elif d == 1 and i < nx - 1:
                e = c + sx
            elif d == 2 and j > 0:
                e = c - nz
            elif d == 3 and j < ny - 1:
                e = c + nz
            elif d == 4 and l > 0:
                e = c - 1
            elif d == 5 and l < nz - 1:
                e = c + 1
            else:
                continue
            if metal[e] and not visited[e]:
                visited[e] = 1
                z = np.int64(e % nz)
                p = pr if pr > z else z
                ids[cnt] = e
                heapq.heappush(heap, (p << 45) | (z << 36) | np.int64(cnt))
                cnt += 1
    return rank


# ---------------------------------------------------------------- geometry
def vox_on(bodies, xs, ys, zs):
    """Even-odd voxelisation of a list of closed solids (meshes) on the given cell centres (OR of bodies)."""
    out = np.zeros((len(xs), len(ys), len(zs)), bool)
    X, Y = np.meshgrid(xs, ys, indexing='ij')
    pts = np.c_[X.ravel(), Y.ravel()]
    for body in bodies:
        man = body
        bb = man.bounding_box()
        ks = np.nonzero((zs > bb[2]) & (zs < bb[5]))[0]
        for kk in ks:
            loops = man.slice(zs[kk]).to_polygons()
            if not loops:
                continue
            inside = np.zeros(len(pts), bool)
            for L in loops:
                L = np.asarray(L)
                if len(L) >= 3:
                    inside ^= Path(L).contains_points(pts)
            out[:, :, kk] |= inside.reshape(X.shape)
    return out


class Bodies(list):
    """Solids of one assembly component, meshed from the exact B-rep (mould coordinates)."""
    @property
    def bounds(self):
        b = np.array([m.bounding_box() for m in self])
        return np.array([b[:, :3].min(0), b[:, 3:].max(0)])

    @property
    def volume(self):
        return sum(m.volume() for m in self)


def load_component(part, name):
    import cadquery as cq
    asm = cq.Assembly.importStep(os.path.join(ROOT, 'output', '38.018.40', 'mold', f'{part}_mould_assembly.step'))
    for n, ch in asm.traverse():
        if n == name:
            return Bodies(A.manifold_of(s, tols=((0.03, 0.2), (0.02, 0.15), (0.01, 0.1), (0.06, 0.3))) for s in ch.obj.Solids())
    raise KeyError(name)


# ---------------------------------------------------------------- simulation driver
class Sim:
    def __init__(self, mat_grid, metal_ids, pitch, Tpour, seed, fill_t, t_pour):
        self.nx, self.ny, self.nz = mat_grid.shape
        self.n = mat_grid.size
        self.pitch = pitch
        dx = pitch * 1e-3
        self.dx = dx
        self.Tpour = Tpour
        self.mat = mat_grid.ravel().astype(np.uint8)          # 0 air, 1 sand, 2 metal, 3 empty cavity, 4 chill
        self.k = np.select([self.mat == 1, self.mat == 2, self.mat == 4], [SAND['k'], IRON['k'], CHILL['k']], 0.0).astype(np.float64)
        self.T = np.full(self.n, T0, np.float64)
        self.rc_tab = np.array([1.0, SAND['rho'] * SAND['c'], 1.0, 1.0, CHILL['rho'] * CHILL['c']])
        self.H = np.where((self.mat == 1) | (self.mat == 4), self.rc_tab[self.mat] * T0, 0.0).astype(np.float64)
        self.hold = np.zeros(0, np.int64)                      # flow-path cells (flat ids), in fill order
        self.hold_t = np.zeros(0)
        self.metal_ids = metal_ids                             # flat ids of all metal cells
        self.midx = np.full(self.n, -1, np.int64)
        self.midx[metal_ids] = np.arange(len(metal_ids))
        m = len(metal_ids)
        self.tliq = np.full(m, -1.0)
        self.tcrit = np.full(m, -1.0)
        self.teut = np.full(m, -1.0)
        self.tsol = np.full(m, -1.0)
        self.nyama = np.full(m, -1.0)
        self.tfillT = np.full(m, np.nan)
        self.Hs, self.He, self.Hl = iron_breaks()
        self.Hpour = H_of_T(Tpour)
        self.Hflow = H_of_T(Tpour - T_FLOW_LOSS)
        # explicit stability: dt < dx^2 / (6 alpha) for the most diffusive material present
        alpha = IRON['k'] / (IRON['rho'] * IRON['c'])
        if (self.mat == 4).any():
            alpha = max(alpha, CHILL['k'] / (CHILL['rho'] * CHILL['c']))
        self.dt = 0.9 * dx * dx / (6 * alpha)
        self.seed = seed
        self.fill_t = fill_t                                   # per metal cell
        self.t_pour = t_pour
        order = np.argsort(fill_t, kind='stable')
        self.fill_order = metal_ids[order]
        self.fill_sorted_t = fill_t[order]
        self.Tcr = T_at_fs(FS_CRIT)
        Ts = IRON['T_sol']
        self.Tny = Ts + 0.1 * (IRON['T_liq'] - Ts)

    def _activate(self, a, b):
        I = IRON
        activate(self.fill_order, a, b, self.T, self.H, self.k, self.mat, self.nx, self.ny, self.nz,
                 self.Hpour, self.Tpour, I['k'], I['rho'] * I['c'], I['rho'] * I['L'],
                 I['T_sol'], I['T_eut'], I['T_liq'], self.Hs, self.He, self.Hl, self.midx, self.tfillT)

    def run(self, watch_ids, t_max=1500.0, log=print):
        I = IRON
        t = 0.0
        ptr = 0
        nfill = len(self.fill_order)
        Tn = self.T.copy()
        t_last = time.time()
        nstep = 0
        rc_m = I['rho'] * I['c']
        rL = I['rho'] * I['L']
        seeds = self.seed
        while True:
            # wet everything scheduled up to now
            end = np.searchsorted(self.fill_sorted_t, t, side='right')
            if end > ptr:
                self._activate(ptr, end)
                ptr = end
            if t <= self.t_pour and len(seeds):
                self.H[seeds] = self.Hpour
                self.T[seeds] = self.Tpour
                # metal keeps streaming through the sprue / runners / filter / ingates during the pour
                nh = np.searchsorted(self.hold_t, t, side='right')
                if nh:
                    hid = self.hold[:nh]
                    self.H[hid] = self.Hflow
                    self.T[hid] = self.Tpour - T_FLOW_LOSS
            step(self.T, Tn, self.H, self.k, self.mat, self.nx, self.ny, self.nz,
                 self.dt / (self.dx * self.dx), rc_m, rL, I['T_sol'], I['T_eut'], I['T_liq'],
                 self.Hs, self.He, self.Hl, self.rc_tab, self.midx, t + self.dt, self.dt,
                 self.pitch, self.tliq, self.tcrit, self.tsol, self.nyama, self.Tcr, self.Tny,
                 self.teut, self.dx, H_CHILL)
            self.T, Tn = Tn, self.T
            t += self.dt
            nstep += 1
            if nstep % 500 == 0:
                done = np.mean(self.tsol[watch_ids] >= 0)
                if time.time() - t_last > 20:
                    log(f'    t {t:7.1f} s  step {nstep}  solid {100 * done:5.1f} %  wetted {ptr}/{nfill}')
                    t_last = time.time()
                if ptr >= nfill and done >= 1.0:
                    break
            if t > t_max:
                log('    t_max reached')
                break
        return t, nstep


# ---------------------------------------------------------------- validation
def validate(log=print):
    """Infinite plate 20 mm thick in sand vs. Chvorinov's sand-controlled solution."""
    pitch = 1.0
    half = 10
    sand = 80
    nx = 2 * (sand + half)
    grid = np.ones((nx, 3, 3), np.uint8)
    grid[sand:sand + 2 * half] = 2
    metal_ids = np.nonzero(grid.ravel() == 2)[0]
    s = Sim(grid, metal_ids, pitch, 1380.0, np.zeros(0, np.int64), np.zeros(len(metal_ids)), 0.0)
    s.mat[metal_ids] = 3
    s.k[metal_ids] = 0.0
    s._activate(0, len(metal_ids))                       # all wetted at t = 0 at pour temperature
    t, n = s.run(np.arange(len(metal_ids)), t_max=3000, log=log)
    t_sim = s.tsol.max()
    r, c, L = IRON['rho'], IRON['c'], IRON['L']
    Tm = 0.5 * (IRON['T_eut'] + IRON['T_sol'])
    Hp = L + c * (1380.0 - Tm)
    M = half * 1e-3
    t_chv = np.pi / 4 * (r * Hp / (Tm - T0)) ** 2 * M ** 2 / (SAND['k'] * SAND['rho'] * SAND['c'])
    res = dict(case='infinite plate 20 mm, grey iron 1380 degC in furan sand', pitch_mm=pitch,
               t_sim_s=round(float(t_sim), 1), t_chvorinov_s=round(float(t_chv), 1),
               ratio=round(float(t_sim / t_chv), 3), dt_s=s.dt, steps=n)
    log(f'  validate: {res}')
    json.dump(res, open(os.path.join(OUT, 'validation.json'), 'w'), indent=1)
    return res


# ---------------------------------------------------------------- part run
def run_part(part, log=print):
    t0 = time.time()
    idx = json.load(open(os.path.join(PUB, 'index.json'), encoding='utf-8'))[part]
    rep = idx['report']
    pitch = PITCH[part]
    Tpour = POUR[part]
    t_pour = float(rep['gating']['pour_time_s'])
    log(f'[{part}] pitch {pitch} mm, pour {Tpour} degC, pour time {t_pour} s')

    cast_m = load_component(part, 'casting_reference')
    gate_m = load_component(part, 'gating_risers_vents_reference')
    bb_sand = np.array([it['bbox'] for it in idx['items'] if it['role'] == 'sand'])
    blo, bhi = bb_sand[:, :3].min(0), bb_sand[:, 3:].max(0)
    mlo = np.minimum(cast_m.bounds[0], gate_m.bounds[0])
    mhi = np.maximum(cast_m.bounds[1], gate_m.bounds[1])
    margin = 25.0
    lo = np.maximum(mlo - margin, blo)
    hi = np.minimum(mhi + margin, bhi)
    xs = np.arange(lo[0] + pitch / 2, hi[0], pitch)
    ys = np.arange(lo[1] + pitch / 2, hi[1], pitch)
    zs = np.arange(lo[2] + pitch / 2, hi[2], pitch)
    log(f'  grid {len(xs)} x {len(ys)} x {len(zs)} = {len(xs) * len(ys) * len(zs) / 1e6:.1f} M cells')
    vc = vox_on(cast_m, xs, ys, zs)
    vg = vox_on(gate_m, xs, ys, zs) & ~vc
    metal = vc | vg
    try:
        vch = vox_on(load_component(part, 'chill'), xs, ys, zs) & ~metal
    except KeyError:
        vch = np.zeros_like(metal)
    log(f'  chill cells: {vch.sum()} ({vch.sum() * pitch ** 3 / 1e3:.1f} cm3)')
    cv = pitch ** 3
    log(f'  voxel volumes: casting {vc.sum() * cv / 1e3:.1f} cm3 (exact {cast_m.volume / 1e3:.1f}), '
        f'gating {vg.sum() * cv / 1e3:.1f} cm3')

    # ---- labels: risers, seeds (sprue + cup)
    X, Y, Z = np.meshgrid(xs, ys, zs, indexing='ij')
    riser = np.zeros_like(metal)
    rlist = []
    for r in rep['risers']['list']:
        if 'at_mould' in r:
            rx, ry = r['at_mould']
        else:
            rx, ry = r['at_part'][0] * 1.01, -r['at_part'][1] * 1.01
        sel = vg & ((X - rx) ** 2 + (Y - ry) ** 2 <= (r['D'] / 2 + 1.0) ** 2) & (Z > -1.0)
        riser |= sel
        rlist.append(dict(x=rx, y=ry, D=r['D'], H=r['H'], type=r['type'], mask=sel))
    top = np.nonzero(metal.any(axis=(0, 1)))[0].max()
    lab2, nlab = ndimage.label(metal[:, :, top - 2])
    sizes = ndimage.sum(np.ones_like(lab2), lab2, range(1, nlab + 1))
    cup = lab2 == (np.argmax(sizes) + 1)
    cx, cy = X[:, :, 0][cup].mean(), Y[:, :, 0][cup].mean()
    g = rep['gating']
    z_seed = (g['runner']['floor_Z'] + g['runner']['h'] + 1.0) if 'floor_Z' in g['runner'] else 1.0
    seed = vg & ((X - cx) ** 2 + (Y - cy) ** 2 <= 32.0 ** 2) & (Z > z_seed) & ~riser
    log(f'  sprue axis ({cx:.1f}, {cy:.1f}), seeds above Z\' {z_seed:.1f}: {seed.sum()} cells; risers {riser.sum()} cells')
    del X, Y, Z

    # ---- fill order
    mflat = metal.ravel()
    sflat = seed.ravel()
    rank = priority_flood(mflat, sflat, *metal.shape)
    metal_ids = np.nonzero(mflat)[0]
    rk = rank[metal_ids]
    unreached = rk == -2
    nonseed = rk >= 0
    fill_t = np.zeros(len(metal_ids))
    fill_t[nonseed] = (rk[nonseed] + 1) / max(1, nonseed.sum()) * t_pour
    fill_t[unreached] = t_pour
    log(f'  fill: {nonseed.sum()} cells ranked, {unreached.sum()} unreached (set to end of pour)')

    # ---- thermal
    mat = np.where(metal, 3, np.where(vch, 4, 1)).astype(np.uint8)
    flat_mat = mat.ravel()
    sim = Sim(mat, metal_ids, pitch, Tpour, np.nonzero(sflat)[0], fill_t, t_pour)
    cast_flag = vc.ravel()[metal_ids]
    riser_flag = riser.ravel()[metal_ids]
    # active flow path while pouring = gating wetted before the metal first enters the casting
    t_first_cast = fill_t[cast_flag].min()
    gflag = vg.ravel()[metal_ids] & ~riser_flag & (fill_t <= t_first_cast) & ~sflat[metal_ids]
    o = np.argsort(fill_t[gflag], kind='stable')
    sim.hold = metal_ids[gflag][o]
    sim.hold_t = fill_t[gflag][o]
    log(f'  flow path held at pour - {T_FLOW_LOSS:.0f} degC while pouring: {gflag.sum()} cells')
    watch = np.nonzero(cast_flag | riser_flag)[0]
    log(f'  dt {sim.dt * 1e3:.2f} ms')
    t_end, nsteps = sim.run(watch, log=log)
    log(f'  thermal done: t {t_end:.1f} s, {nsteps} steps, {time.time() - t0:.0f} s wall')

    # ---- isolated liquid pockets
    # grey-iron criterion: liquid cut off from every feeder before the eutectic starts (fs < 0.3) must
    # feed its primary-austenite contraction and cannot -> shrinkage. Once the eutectic runs, graphite
    # precipitation expands the metal (rigid furan mould), so pockets isolated later self-feed.
    # conservative (steel-like) criterion: isolated before fs = 0.7, no graphite credit.
    feeder = (riser | seed)

    def pockets_of(tfield):
        tf = tfield.copy()
        tf[tf < 0] = t_end
        grid = np.full(metal.size, -1.0)
        grid[metal_ids] = tf
        grid = grid.reshape(metal.shape)
        levels = np.unique(np.quantile(tf[cast_flag], np.linspace(0, 1, 160)))
        found, mask = {}, np.zeros(metal.shape, bool)
        for tau in levels:
            liq = grid > tau
            lab, nl = ndimage.label(liq)
            if nl == 0:
                continue
            fed = set(np.unique(lab[feeder & liq]).tolist())
            objs = ndimage.find_objects(lab)
            for li in range(1, nl + 1):
                if li in fed:
                    continue
                sl = objs[li - 1]
                comp = lab[sl] == li
                sub = np.where(comp, grid[sl], -1)
                am = np.unravel_index(np.argmax(sub), sub.shape)
                key = tuple(int(a.start + b) for a, b in zip(sl, am))
                if key in found:
                    continue
                incast = int((comp & vc[sl]).sum())
                if incast == 0:
                    continue
                n = int(comp.sum())
                cidx = np.argwhere(comp).mean(0) + [a.start for a in sl]
                found[key] = dict(t_isolated_s=round(float(tau), 1), cells=n, volume_mm3=round(n * cv, 1),
                                  volume_in_casting_mm3=round(incast * cv, 1),
                                  at_mould=[round(float(xs[0] + cidx[0] * pitch), 1), round(float(ys[0] + cidx[1] * pitch), 1),
                                            round(float(zs[0] + cidx[2] * pitch), 1)],
                                  shrink_mm3_no_graphite_credit=round(BETA * n * cv, 1))
                mask[sl] |= comp & vc[sl]
        return sorted(found.values(), key=lambda p: -p['volume_mm3']), mask

    plist, pocket_mask = pockets_of(sim.tcrit)
    plist_g, pocket_mask_g = pockets_of(sim.teut)
    log(f'  isolated pockets: grey-iron criterion {len(plist_g)} (largest {plist_g[0]["volume_mm3"] if plist_g else 0} mm3); '
        f'conservative fs 0.7: {len(plist)} (largest {plist[0]["volume_mm3"] if plist else 0} mm3)')

    # ---- verdict numbers
    cf = cast_flag
    Tfill = sim.tfillT
    fs_fill = np.array([0.0 if T >= IRON['T_liq'] else (1.0 if T < IRON['T_sol'] else
                        (IRON['fs_eut'] * (IRON['T_liq'] - T) / (IRON['T_liq'] - IRON['T_eut']) if T >= IRON['T_eut']
                         else IRON['fs_eut'] + (1 - IRON['fs_eut']) * (IRON['T_eut'] - T) / (IRON['T_eut'] - IRON['T_sol'])))
                        for T in Tfill[cf]])
    tsol = sim.tsol.copy()
    tsol[tsol < 0] = t_end
    risers_out = []
    for r in rlist:
        rm = r.pop('mask').ravel()[metal_ids]
        risers_out.append(dict(**{k: (round(v, 1) if isinstance(v, float) else v) for k, v in r.items()},
                               t_solid_s=round(float(tsol[rm].max()), 1) if rm.any() else None))
    ny_c = sim.nyama[cf]
    ny_c = ny_c[ny_c >= 0]
    summary = dict(
        part=part, pitch_mm=pitch, grid=[len(xs), len(ys), len(zs)], origin=[float(xs[0]), float(ys[0]), float(zs[0])],
        T_pour_C=Tpour, t_pour_s=t_pour, chill_cm3=round(float(vch.sum() * cv / 1e3), 1), T_flow_loss_C=T_FLOW_LOSS, dt_s=sim.dt, steps=nsteps, t_end_s=round(t_end, 1),
        wall_s=round(time.time() - t0), materials=dict(iron=IRON, sand=SAND, chill=CHILL, h_chill_W_m2K=H_CHILL, T0=T0, fs_crit=FS_CRIT),
        cells=dict(metal=int(len(metal_ids)), casting=int(cf.sum()), risers=int(riser_flag.sum()),
                   seeds=int(sflat.sum()), unreached=int(unreached.sum()),
                   unreached_in_casting=int((unreached & cf).sum())),
        volumes_cm3=dict(casting_voxel=round(vc.sum() * cv / 1e3, 2), casting_exact=round(cast_m.volume / 1e3, 2),
                         gating_voxel=round(vg.sum() * cv / 1e3, 2)),
        fill=dict(complete=bool((unreached & cf).sum() == 0),
                  casting_T_at_fill_min_C=round(float(np.nanmin(Tfill[cf])), 1),
                  casting_T_at_fill_p1_C=round(float(np.nanpercentile(Tfill[cf], 1)), 1),
                  casting_fs_at_fill_max=round(float(fs_fill.max()), 3),
                  casting_cells_mushy_at_fill=int((fs_fill > 0).sum()),
                  casting_cells_fs_over_0_3_at_fill=int((fs_fill > 0.3).sum())),
        solidification=dict(casting_t_solid_max_s=round(float(tsol[cf].max()), 1),
                            casting_t_solid_median_s=round(float(np.median(tsol[cf])), 1),
                            risers=risers_out),
        niyama=dict(casting_min=round(float(ny_c.min()), 2) if len(ny_c) else None,
                    casting_p1=round(float(np.percentile(ny_c, 1)), 2) if len(ny_c) else None,
                    frac_below_1=round(float(np.mean(ny_c < 1.0)), 4) if len(ny_c) else None),
        pockets_grey_iron=plist_g[:30], pockets_grey_iron_total=len(plist_g),
        shrink_grey_iron_mm3=round(sum(p['shrink_mm3_no_graphite_credit'] for p in plist_g), 1),
        pockets=plist[:30], pockets_total=len(plist),
        pocket_volume_total_mm3=round(sum(p['volume_in_casting_mm3'] for p in plist), 1),
        shrink_total_mm3_no_graphite_credit=round(sum(p['shrink_mm3_no_graphite_credit'] for p in plist), 1),
    )
    # ---- web data: per metal cell
    ijk = np.array(np.unravel_index(metal_ids, metal.shape)).T.astype(np.uint16)
    TQ = 0.02
    flags = (cf.astype(np.uint8) | (riser_flag.astype(np.uint8) << 1) | (sflat[metal_ids].astype(np.uint8) << 2)
             | (pocket_mask_g.ravel()[metal_ids].astype(np.uint8) << 3)
             | (pocket_mask.ravel()[metal_ids].astype(np.uint8) << 4))
    tl = sim.tliq.copy()
    tl[tl < 0] = t_end
    arrs = [ijk.ravel(),
            np.clip(np.round(fill_t * 1000), 0, 65535).astype(np.uint16),          # ms
            np.clip(np.round(tl / TQ), 0, 65535).astype(np.uint16),
            np.clip(np.round(tsol / TQ), 0, 65535).astype(np.uint16),
            np.clip(np.round(np.nan_to_num(Tfill, nan=Tpour)), 0, 65535).astype(np.uint16),
            np.clip(np.round(np.where(sim.nyama < 0, 99, sim.nyama) * 10), 0, 255).astype(np.uint8),
            flags]
    with open(os.path.join(PUB, 'sim', f'{part}.bin'), 'wb') as f:
        for a in arrs:
            f.write(a.tobytes())
    summary['web'] = dict(file=f'sim/{part}.bin', n=int(len(metal_ids)), t_quant_s=TQ,
                          layout=['ijk u16x3', 'fill_ms u16', 't_liq u16', 't_sol u16', 'T_fill_C u16', 'niyama x10 u8', 'flags u8'],
                          flags=dict(casting=1, riser=2, sprue=4, pocket_grey_iron=8, pocket_conservative=16))
    for p in (os.path.join(OUT, f'{part}_summary.json'), os.path.join(PUB, 'sim', f'{part}.json')):
        json.dump(summary, open(p, 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
    log(f'[{part}] done in {time.time() - t0:.0f} s')
    return summary


if __name__ == '__main__':
    what = sys.argv[1:] or ['validate', 'impeller', 'body']
    for w in what:
        validate() if w == 'validate' else run_part(w)
