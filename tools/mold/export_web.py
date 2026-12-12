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
         'chill': 'Chill insert (grey iron / steel)', 'casting_reference': 'Casting (metal)', 'gating_risers_vents_reference': 'Gating, risers, vents (metal)'}
ROLE = {'drag': 'sand', 'cope': 'sand', 'core_C1': 'core', 'core_C2': 'core', 'filter': 'filter', 'chill': 'core',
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
    # after-casting states, mould orientation at nominal (room-temperature) size:
    # X' = X, Y' = -Y, Z' = Zp - Z  (same 180 deg turn about X as the mould, without the 1 % shrink scale)
    zp = {'body': 25.4, 'impeller': 0.8}[part]
    for nm, lab in (('casting', 'Casting, fettled (nominal size)'), ('finished', 'Finished part (machined)')):
        shp = cq.importers.importStep(os.path.join(SRC, f'{part}_{nm}.step')).val()
        shp = shp.rotate((0, 0, 0), (1, 0, 0), 180).translate((0, 0, zp))
        f = f'{part}/after_{nm}.stl'
        shp.exportStl(os.path.join(DST, f), tolerance=0.05, angularTolerance=0.2)
        items.append(dict(name=f'after_{nm}', label=lab, role='after', file=f, color=[0.62, 0.64, 0.68] if nm == 'finished' else [0.42, 0.40, 0.38],
                          volume_cm3=round(shp.Volume() / 1000, 3)))
        print(part, f, os.path.getsize(os.path.join(DST, f)) // 1024, 'kB')
    r = report[part]
    index[part] = dict(items=items, report=dict(casting=r['casting'], risers=r['risers'], gating=r['gating'],
                                                 cope_lift=r.get('cope_lift'), cores=r.get('cores'),
                                                 checks={k: r['mould'][k] for k in ('interference', 'volume_balance', 'block_mm')},
                                                 pieces={k: {kk: v[kk] for kk in ('solids', 'valid', 'volume_cm3')}
                                                         for k, v in r['mould']['pieces'].items()}))
json.dump(index, open(os.path.join(DST, 'index.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('->', DST)
