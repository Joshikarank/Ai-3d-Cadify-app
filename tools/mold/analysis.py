"""Casting analysis on a tessellated solid:
  wall thickness (inward ray casting), hot spots (voxel Euclidean distance transform),
  local section modulus M = A / P_cooling (windowed 2-D sections through a hot spot).
All lengths in mm."""
import numpy as np
import trimesh
import manifold3d as m3
from matplotlib.path import Path
from scipy import ndimage
from shapely.geometry import Polygon, box as sbox, Point
from shapely.ops import unary_union


def cq_mesh(shape, tol=0.02, ang=0.15):
    v, f = shape.tessellate(tol, ang)
    return trimesh.Trimesh(np.array([x.toTuple() for x in v]), np.array(f), process=True)


def to_manifold(mesh):
    return m3.Manifold(m3.Mesh(vert_properties=np.asarray(mesh.vertices, np.float32),
                               tri_verts=np.asarray(mesh.faces, np.uint32)))


def manifold_to_trimesh(m):
    mm = m.to_mesh()
    return trimesh.Trimesh(np.asarray(mm.vert_properties)[:, :3], np.asarray(mm.tri_verts), process=False)


# cyclic axis permutations (proper rotations): bring plane-normal axis to Z
PERM = {'z': np.eye(3), 'x': np.array([[0, 1, 0], [0, 0, 1], [1, 0, 0]], float),
        'y': np.array([[0, 0, 1], [1, 0, 0], [0, 1, 0]], float)}


def section(man, axis, c):
    """Shapely geometry of the section of manifold `man` by plane <axis> = c, in the permuted (u,v)."""
    R = PERM[axis]
    mt = man.transform(np.hstack([R, np.zeros((3, 1))])) if axis != 'z' else man
    loops = mt.slice(c).to_polygons()
    # even-odd fill (XOR of all loops) keeps islands nested inside holes
    g = Polygon()
    for L in sorted((np.asarray(L) for L in loops if len(L) >= 3), key=lambda L: -abs(Polygon(L).area)):
        pg = Polygon(L)
        if not pg.is_valid:
            pg = pg.buffer(0)
        g = g.symmetric_difference(pg)
    return g


def uv_of(axis, p):
    q = PERM[axis] @ np.asarray(p, float)
    return q[0], q[1], q[2]


def section_modulus(man, p, window):
    """Local 2-D modulus A/P_cool of the section through p, for planes ⟂ x, y, z.
    Only boundary that is real casting surface counts as cooling perimeter (window cuts don't)."""
    res = {}
    for ax in 'xyz':
        u, v, w = uv_of(ax, p)
        g = section(man, ax, w)
        win = sbox(u - window / 2, v - window / 2, u + window / 2, v + window / 2)
        s = g.intersection(win)
        if s.is_empty:
            continue
        geoms = getattr(s, 'geoms', [s])
        pt = Point(u, v)
        comp = [x for x in geoms if x.geom_type == 'Polygon' and x.buffer(0.3).contains(pt)]
        if not comp:
            continue
        c = comp[0]
        cool = c.boundary.difference(win.exterior.buffer(1e-4)).length
        if cool > 0:
            res[ax] = dict(A=c.area, P=cool, M=c.area / cool)
    return res


def voxelize(man, pitch=0.5):
    bb = man.bounding_box()
    lo, hi = np.array(bb[:3]) - pitch, np.array(bb[3:]) + pitch
    xs = np.arange(lo[0] + pitch / 2, hi[0], pitch)
    ys = np.arange(lo[1] + pitch / 2, hi[1], pitch)
    zs = np.arange(lo[2] + pitch / 2, hi[2], pitch)
    X, Y = np.meshgrid(xs, ys, indexing='ij')
    pts = np.c_[X.ravel(), Y.ravel()]
    vox = np.zeros((len(xs), len(ys), len(zs)), bool)
    for k, z in enumerate(zs):
        loops = man.slice(z).to_polygons()
        if not loops:
            continue
        inside = np.zeros(len(pts), bool)
        for L in loops:                      # even-odd: XOR of every loop (holes, islands in holes)
            L = np.asarray(L)
            if len(L) >= 3:
                inside ^= Path(L).contains_points(pts)
        vox[:, :, k] = inside.reshape(X.shape)
    return vox, (xs, ys, zs)


def hot_spots(man, pitch=0.5, n=6, min_sep=25.0):
    vox, (xs, ys, zs) = voxelize(man, pitch)
    edt = ndimage.distance_transform_edt(vox, sampling=pitch)
    mx = ndimage.maximum_filter(edt, size=int(6 / pitch) | 1)
    cand = np.argwhere((edt == mx) & (edt > 0.35 * edt.max()))
    vals = edt[tuple(cand.T)]
    order = np.argsort(-vals)
    spots = []
    for i in order:
        p = np.array([xs[cand[i][0]], ys[cand[i][1]], zs[cand[i][2]]])
        if all(np.linalg.norm(p - s['p']) > min_sep for s in spots):
            spots.append(dict(p=p, d=2 * vals[i] + pitch))
        if len(spots) >= n:
            break
    return spots, edt, (xs, ys, zs), vox


def wall_thickness(mesh, n=20000, seed=1):
    pts, fi = trimesh.sample.sample_surface_even(mesh, n, seed=seed)
    nrm = mesh.face_normals[fi]
    org = pts - nrm * 1e-3
    loc, ir, _ = mesh.ray.intersects_location(org, -nrm, multiple_hits=False)
    t = np.full(len(pts), np.nan)
    t[ir] = np.linalg.norm(loc - org[ir], axis=1)
    return pts, t


def manifold_of(shape, tols=((0.05, 0.2), (0.02, 0.15), (0.01, 0.1), (0.1, 0.3))):
    """Mesh a B-rep into a Manifold, retrying finer / coarser tessellations if one is not 2-manifold."""
    err = None
    for tol, ang in tols:
        try:
            return to_manifold(cq_mesh(shape, tol=tol, ang=ang))
        except Exception as e:      # manifold3d.ManifoldError: Not manifold
            err = e
    raise err
