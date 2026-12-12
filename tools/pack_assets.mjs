// Pack the web viewer's binary assets losslessly: node tools/pack_assets.mjs [--keep]
//   public/**/*.stl           -> *.stl.pk  (indexed vertices, exact float bits; normals recomputed in the viewer)
//   public/{model,assy}/*.bin -> *.bin.pk  (deduplicated position+normal pairs, byte-identical on decode)
//   public/mold/sim/*.bin     -> *.bin.pk  (planar, delta-coded voxel columns, byte-identical on decode)
// Every file is decoded again with the viewer's own decoder (src/pack.js) and compared before the
// raw file is removed (--keep leaves the raw files). Re-run after any build that rewrites public/.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { decode } from '../src/pack.js';

const keep = process.argv.includes('--keep');
const ESZ = { u8: 1, u16: 2, u32: 4 };

function shuffle(a) {
  const size = a.BYTES_PER_ELEMENT, src = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  if (size === 1) return Buffer.from(src);
  const n = a.length, out = Buffer.alloc(src.length);
  for (let b = 0; b < size; b++) for (let i = 0; i < n; i++) out[b * n + i] = src[i * size + b];
  return out;
}
function delta(a) {
  const d = new a.constructor(a.length); let p = 0;
  for (let i = 0; i < a.length; i++) { d[i] = a[i] - p; p = a[i]; } // typed-array store wraps modulo 2^bits
  return d;
}
const gz = (b) => zlib.gzipSync(b, { level: 9 });

// column: pick delta or plain, whichever compresses smaller
function column(t, a) {
  const plain = shuffle(a), dl = shuffle(delta(a));
  const useD = gz(dl).length < gz(plain).length;
  return { meta: { t, n: a.length, d: useD ? 1 : 0 }, bytes: useD ? dl : plain };
}
function container(type, extra, cols) {
  const json = Buffer.from(JSON.stringify({ type, ...extra, cols: cols.map((c) => c.meta) }));
  const parts = [Buffer.from('CPK1'), Buffer.alloc(4), json];
  parts[1].writeUInt32LE(json.length);
  let len = 8 + json.length;
  const pad = () => { const p = (4 - (len % 4)) % 4; if (p) { parts.push(Buffer.alloc(p)); len += p; } };
  pad();
  for (const c of cols) { parts.push(c.bytes); len += c.bytes.length; pad(); }
  return Buffer.concat(parts);
}
const u32of = (buf) => new Uint32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));

function packSTL(buf) {
  const nTri = buf.readUInt32LE(80);
  if (buf.length !== 84 + nTri * 50) throw new Error('not a binary STL');
  const raw = new Uint32Array(nTri * 9); // vertex float bits
  for (let t = 0; t < nTri; t++) for (let j = 0; j < 9; j++) raw[t * 9 + j] = buf.readUInt32LE(84 + t * 50 + 12 + j * 4);
  const map = new Map(), verts = [], idx = new Uint32Array(nTri * 3);
  for (let i = 0; i < nTri * 3; i++) {
    const key = raw[3 * i] + ',' + raw[3 * i + 1] + ',' + raw[3 * i + 2];
    let v = map.get(key);
    if (v === undefined) { v = verts.length / 3; map.set(key, v); verts.push(raw[3 * i], raw[3 * i + 1], raw[3 * i + 2]); }
    idx[i] = v;
  }
  const out = container('stl', {}, [column('u32', new Uint32Array(verts)), column('u32', idx)]);
  const back = decode(out).positions;
  const want = new Float32Array(raw.buffer);
  if (back.length !== want.length || !Buffer.from(back.buffer).equals(Buffer.from(want.buffer))) throw new Error('STL round-trip mismatch');
  return out;
}

function packPlanar(buf) {
  if (buf.length % 24) throw new Error('planar bin size not a multiple of 24');
  const w = u32of(buf), n = buf.length / 24;
  const map = new Map(), uniq = [], idx = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const r = [w[3 * i], w[3 * i + 1], w[3 * i + 2], w[3 * n + 3 * i], w[3 * n + 3 * i + 1], w[3 * n + 3 * i + 2]];
    const key = r.join(',');
    let v = map.get(key);
    if (v === undefined) { v = uniq.length / 6; map.set(key, v); uniq.push(...r); }
    idx[i] = v;
  }
  const out = container('planar', {}, [column('u32', new Uint32Array(uniq)), column('u32', idx)]);
  if (!Buffer.from(decode(out)).equals(buf)) throw new Error('planar round-trip mismatch');
  return out;
}

function packSim(buf, jsonPath) {
  const n = JSON.parse(fs.readFileSync(jsonPath, 'utf8')).web.n;
  if (buf.length !== n * 16) throw new Error(`sim bin is ${buf.length} B, expected ${n * 16}`);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length);
  const ijk = new Uint16Array(ab, 0, n * 3);
  const comp = [0, 1, 2].map((c) => { const a = new Uint16Array(n); for (let i = 0; i < n; i++) a[i] = ijk[3 * i + c]; return a; });
  const cols = comp.map((a) => column('u16', a));
  let off = n * 6;
  for (let k = 0; k < 4; k++) { cols.push(column('u16', new Uint16Array(ab, off, n).slice())); off += n * 2; }
  for (let k = 0; k < 2; k++) { cols.push(column('u8', new Uint8Array(ab, off, n).slice())); off += n; }
  const out = container('sim', {}, cols);
  if (!Buffer.from(decode(out)).equals(buf)) throw new Error('sim round-trip mismatch');
  return out;
}

function* walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(p); else yield p;
  }
}

let rawTot = 0, pkTot = 0, count = 0;
for (const f of walk('public')) {
  const rel = f.split(path.sep).join('/');
  let packed;
  const buf = fs.readFileSync(f);
  if (rel.endsWith('.stl')) packed = packSTL(buf);
  else if (/^public\/(model|assy)\/[^/]+\.bin$/.test(rel)) packed = packPlanar(buf);
  else if (/^public\/mold\/sim\/[^/]+\.bin$/.test(rel)) packed = packSim(buf, f.replace(/\.bin$/, '.json'));
  else continue;
  const z = gz(packed);
  fs.writeFileSync(f + '.pk', z);
  if (!keep) fs.unlinkSync(f);
  rawTot += buf.length; pkTot += z.length; count++;
  console.log(`${rel.padEnd(52)} ${(buf.length / 1024).toFixed(0).padStart(6)} KB -> ${(z.length / 1024).toFixed(0).padStart(5)} KB  (x${(buf.length / z.length).toFixed(1)})`);
}
console.log(`${count} files: ${(rawTot / 1048576).toFixed(1)} MB -> ${(pkTot / 1048576).toFixed(1)} MB, all verified lossless${keep ? '' : '; raw files removed'}`);
