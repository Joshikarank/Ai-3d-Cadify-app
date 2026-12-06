// Headless build of the water pump assembly 38.018.40: validates each part, writes STL per part + combined, and viewer payload.
import { buildAssembly, P } from '../src/assy_model.js';
import fs from 'node:fs';
import Module from 'manifold-3d';
const wasm = await Module(); wasm.setup();

const OUT = 'output/38.018.40', PUB = 'public/assy';
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(PUB, { recursive: true });

function stl(geoms, header) {
  const nTri = geoms.reduce((s, g) => s + g.attributes.position.count / 3, 0);
  const buf = Buffer.alloc(84 + nTri * 50); buf.write(header.slice(0, 79), 0); buf.writeUInt32LE(nTri, 80); let o = 84;
  for (const g of geoms) {
    const p = g.attributes.position.array;
    for (let i = 0; i < p.length; i += 9) {
      const ax = p[i], ay = p[i + 1], az = p[i + 2], bx = p[i + 3], by = p[i + 4], bz = p[i + 5], cx = p[i + 6], cy = p[i + 7], cz = p[i + 8];
      let nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay), ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az), nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      for (const v of [nx, ny, nz, ax, ay, az, bx, by, bz, cx, cy, cz]) { buf.writeFloatLE(v, o); o += 4; }
      buf.writeUInt16LE(0, o); o += 2;
    }
  }
  return buf;
}

const t0 = Date.now();
const parts = buildAssembly(wasm, { onProgress: (m) => process.stdout.write(m + ' … ') });
console.log(`\nbuilt in ${(Date.now() - t0) / 1000}s`);
const index = { drawing: '38.018.40', title: 'Water Pump Assy (with cosmetic port) — Simpson', params: P, parts: [] };
for (const pt of parts) {
  const g = pt.geometry; const pos = g.attributes.position.array, nor = g.attributes.normal.array;
  fs.writeFileSync(`${PUB}/${pt.key}.bin`, Buffer.concat([Buffer.from(new Float32Array(pos).buffer), Buffer.from(new Float32Array(nor).buffer)]));
  const slug = { B: 'body', Q: 'pulley', S: 'shaft_bearing_32346', I: 'impeller', W: 'seal_kaco' }[pt.key];
  fs.writeFileSync(`${OUT}/${pt.info.item}_${slug}.stl`, stl([g], `38.018.40 item ${pt.info.item} ${pt.name} (mm)`));
  const meta = {
    key: pt.key, name: pt.name, info: pt.info, count: pos.length / 3, groups: pt.groups, features: pt.features,
    volume: pt.volume, bbox: pt.bbox, genus: pt.genus, shells: pt.shells,
  };
  index.parts.push(meta);
  console.log(`[${pt.key}] ${pt.name.padEnd(30)} status ${pt.status}  shells ${pt.shells}  genus ${pt.genus}  vol ${(pt.volume / 1000).toFixed(2)} cm3  tris ${pt.tris}`);
  console.log(`     bbox ${pt.bbox[0].map((v) => v.toFixed(1))} → ${pt.bbox[1].map((v) => v.toFixed(1))}`);
}
fs.writeFileSync(`${OUT}/38.018.40_assembly.stl`, stl(parts.map((p) => p.geometry), '38.018.40 water pump assembly (mm)'));
fs.writeFileSync(`${PUB}/index.json`, JSON.stringify(index));

// interference check between mating parts (should be ~0 except press fits)
const pairs = [['B', 'Q'], ['B', 'I'], ['B', 'W'], ['Q', 'S'], ['I', 'S'], ['W', 'S'], ['B', 'S'], ['Q', 'I'], ['W', 'I']];
const by = Object.fromEntries(parts.map((p) => [p.key, p.manifold]));
for (const [a, b] of pairs) { const v = by[a].intersect(by[b]).volume(); console.log(`  overlap ${a}∩${b}: ${v.toFixed(2)} mm3`); }
