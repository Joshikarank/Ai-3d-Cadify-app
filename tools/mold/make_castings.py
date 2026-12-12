"""Build the as-cast (filleted) body and impeller and save them as BREP for mold.py.
Resumable: OCC may segfault on a fillet; just run it again (run_castings.sh loops until done)."""
import sys, os, json, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cq_parts import build_body, build_impeller

OUT = 'output/38.018.40/mold'
ST = f'{OUT}/_fillet_state'
rp = f'{OUT}/_fillet_report.json'
R = json.load(open(rp)) if os.path.exists(rp) else {}
for key, fn, brep in (('impeller', build_impeller, f'{OUT}/_imp_cast.brep'),
                      ('body', build_body, f'{OUT}/_body_cast.brep')):
    if os.path.exists(brep) and key in R:
        continue
    t = time.time()
    s = fn(True, log=lambda *a: print(*a, flush=True), state_dir=f'{ST}/{key}')
    R[key] = dict(s._fillet_report, valid=s.isValid(), volume_mm3=s.Volume(), seconds=round(time.time() - t, 1))
    s.exportBrep(brep)
    json.dump(R, open(rp, 'w'), indent=1)
    print(key, R[key], flush=True)
