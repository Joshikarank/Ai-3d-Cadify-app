// Write planar slices of an assembly part to JSON for plotting: node tools/slices.mjs B out.json "z:1,10" "x:0" "y:0"
import { buildAssembly } from '../src/assy_model.js';
import Module from 'manifold-3d'; import fs from 'node:fs';
const wasm = await Module(); wasm.setup();
const [key, out, ...specs] = process.argv.slice(2);
const parts = buildAssembly(wasm); const res = [];
const sel = key === 'all' ? parts : parts.filter((p) => p.key === key);
for (const spec of specs) {
  const [ax, list] = spec.split(':');
  for (const v of list.split(',').map(Number)) {
    const polys = [];
    for (const p of sel) {
      let m = p.manifold;
      if (ax === 'x') m = m.rotate([0, -90, 0]); // x -> z  (slice plane x=v), plot (Z,Y)
      if (ax === 'y') m = m.rotate([90, 0, 0]);  // y -> z (with sign), plot (X,Z)
      const h = v;
      polys.push({ key: p.key, polys: m.slice(ax === 'x' ? v : h).toPolygons() });
    }
    res.push({ ax, v, polys });
  }
}
fs.writeFileSync(out, JSON.stringify(res));
