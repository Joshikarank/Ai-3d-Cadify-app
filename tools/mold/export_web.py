"""Export the mould assemblies as per-part STLs + index.json for the /mold.html viewer.

Run after mold.py:  .venv-cq/Scripts/python.exe tools/mold/export_web.py
"""
import json, os
import cadquery as cq

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, 'output', '38.018.40', 'mold')
DST = os.path.join(ROOT, 'public', 'mold')

LABEL = {'drag': 'Drag (lower half)', 'cope': 'Cope (upper half)', 'core_C1': 'Core C1 (inlet / eye / bores / bypass)',
         'core_C2': 'Core C2 (outlet bore)', 'filter': 'Ceramic foam filter 50×50×22',
         'casting_reference': 'Casting (metal)', 'gating_risers_vents_reference': 'Gating, risers, vents (metal)'}
ROLE = {'drag': 'sand', 'cope': 'sand', 'core_C1': 'core', 'core_C2': 'core', 'filter': 'filter',
        'casting_reference': 'metal', 'gating_risers_vents_reference': 'metal'}

report = json.load(open(os.path.join(SRC, 'report.json'), encoding='utf-8'))
index = {}
for part in ('body', 'impeller'):
    a = cq.Assembly.importStep(os.path.join(SRC, f'{part}_mould_assembly.step'))
    os.makedirs(os.path.join(DST, part), exist_ok=True)
    items = []
    for name, child in a.traverse():
        if not isinstance(child.obj, cq.Shape):
            continue
        shp = child.obj
        f = f'{part}/{name}.stl'
        shp.exportStl(os.path.join(DST, f), tolerance=0.05, angularTolerance=0.2)
        col = list(child.color.toTuple()) if child.color else [0.95, 0.55, 0.2, 1]
        bb = shp.BoundingBox()
        items.append(dict(name=name, label=LABEL.get(name, name), role=ROLE.get(name, 'other'), file=f,
                          color=col[:3], volume_cm3=round(shp.Volume() / 1000, 3),
                          bbox=[round(v, 2) for v in (bb.xmin, bb.ymin, bb.zmin, bb.xmax, bb.ymax, bb.zmax)]))
        print(part, name, os.path.getsize(os.path.join(DST, f)) // 1024, 'kB')
    r = report[part]
    index[part] = dict(items=items, report=dict(casting=r['casting'], risers=r['risers'], gating=r['gating'],
                                                 cope_lift=r.get('cope_lift'), cores=r.get('cores'),
                                                 checks={k: r['mould'][k] for k in ('interference', 'volume_balance', 'block_mm')},
                                                 pieces={k: {kk: v[kk] for kk in ('solids', 'valid', 'volume_cm3')}
                                                         for k, v in r['mould']['pieces'].items()}))
json.dump(index, open(os.path.join(DST, 'index.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('->', DST)
