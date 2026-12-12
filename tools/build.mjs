// Headless build: generate both variants, validate, write STL files + report
import { buildHousing, meshVolume, toSTL } from '../src/model.js';
import fs from 'node:fs';
import Module from 'manifold-3d';
const wasm = await Module(); wasm.setup();
import * as THREE from 'three';
fs.mkdirSync('output', { recursive: true }); fs.mkdirSync('public/model', { recursive: true });
function check(geom) {
  // edge manifold check (by welded positions)
  const p = geom.attributes.position.array; const key = (i) => `${p[i].toFixed(4)},${p[i+1].toFixed(4)},${p[i+2].toFixed(4)}`;
  const edges = new Map(); let degenerate = 0;
  for (let i = 0; i < p.length; i += 9) {
    const k = [key(i), key(i + 3), key(i + 6)];
    if (k[0] === k[1] || k[1] === k[2] || k[0] === k[2]) { degenerate++; continue; }
    for (let j = 0; j < 3; j++) { const a = k[j], b = k[(j + 1) % 3]; const e = a < b ? a + '|' + b : b + '|' + a; edges.set(e, (edges.get(e) || 0) + 1); }
  }
  let open = 0, nonman = 0; for (const c of edges.values()) { if (c === 1) open++; else if (c > 2) nonman++; }
  return { tris: p.length / 9, degenerate, openEdges: open, nonManifoldEdges: nonman };
}
for (const mode of ['machined', 'casting']) {
  const t0 = Date.now();
  const { mesh, features, info, manifold } = buildHousing(wasm, { mode, onProgress: (m) => process.stdout.write(m + ' ') });
  const g = mesh.geometry; g.computeBoundingBox();
  const vol = meshVolume(g); const bb = g.boundingBox;
  console.log(`\n[${mode}] ${(Date.now() - t0) / 1000}s  volume ${(vol / 1000).toFixed(1)} cm3  mass(LM25 2.68 g/cc) ${(vol / 1000 * 2.68).toFixed(0)} g`);
  console.log('  bbox', bb.min.toArray().map((v) => v.toFixed(2)), bb.max.toArray().map((v) => v.toFixed(2)));
  const comps = manifold.decompose().map((c) => +(c.volume() / 1000).toFixed(3));
  console.log('  shells (cm3):', comps);
  console.log('  manifold', info, ' weld-check', check(g.index ? g.toNonIndexed() : g));
  fs.writeFileSync(`output/housing_17.332.01_${mode}.stl`, Buffer.from(toSTL(g)));
  // viewer payload: non-indexed positions/normals + material groups -> feature metadata
  const ng = g.index ? g.toNonIndexed() : g;
  const pos = ng.attributes.position.array, nor = ng.attributes.normal.array;
  const bin = Buffer.concat([Buffer.from(new Float32Array(pos).buffer), Buffer.from(new Float32Array(nor).buffer)]);
  fs.writeFileSync(`public/model/${mode}.bin`, bin);
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const meta = {
    mode, count: pos.length / 3, groups: ng.groups.map((gr) => ({ start: gr.start, count: gr.count, f: mats[gr.materialIndex].userData.feature.id })),
    features: features.map(({ id, name, op, dims, note }) => ({ id, name, op, dims, note })),
    volume: vol, bbox: [bb.min.toArray(), bb.max.toArray()],
  };
  fs.writeFileSync(`public/model/${mode}.json`, JSON.stringify(meta));
}
