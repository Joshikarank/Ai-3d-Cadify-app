"""Compare a CadQuery solid with the Manifold STL of the same part: symmetric-difference volume."""
import sys, numpy as np, trimesh, manifold3d as m3
import cadquery as cq
sys.path.insert(0, 'tools/mold')

def to_manifold(mesh):
    return m3.Manifold(m3.Mesh(vert_properties=np.asarray(mesh.vertices, np.float32), tri_verts=np.asarray(mesh.faces, np.uint32)))

def cq_to_trimesh(shape, tol=0.01, ang=0.1):
    v, f = shape.tessellate(tol, ang)
    return trimesh.Trimesh([x.toTuple() for x in v], f, process=True)

def compare(shape, stl):
    a = to_manifold(cq_to_trimesh(shape)); b = to_manifold(trimesh.load(stl))
    return a.volume(), b.volume(), (a - b).volume(), (b - a).volume()

if __name__ == '__main__':
    from cq_parts import build_body, build_impeller
    for name, s, stl in [('body', build_body(False, log=lambda *a: None), 'output/38.018.40/1_body.stl'),
                         ('impeller', build_impeller(False), 'output/38.018.40/4_impeller.stl')]:
        va, vb, ab, ba = compare(s, stl)
        print(f'{name}: CQ {va/1000:.3f} cm3, Manifold {vb/1000:.3f} cm3, CQ−M {ab:.1f} mm3, M−CQ {ba:.1f} mm3, '
              f'sym diff {(ab+ba)/vb*100:.3f} %')
