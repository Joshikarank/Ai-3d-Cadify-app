// Lossless packed binary assets (*.pk), written by tools/pack_assets.mjs.
//
// File = gzip( 'CPK1' | u32 jsonLen | json | pad to 4 | columns... )
// Each column is a typed array stored byte-plane shuffled and optionally delta-coded,
// which makes mesh / voxel data compress 4–8x better than plain gzip. Decoding restores
// the exact original values (float bits included), so nothing is lost.
//   type 'stl'    -> { positions: Float32Array (non-indexed, 9 floats per triangle) }
//   type 'planar' -> ArrayBuffer identical to the original pos-plane + normal-plane .bin
//   type 'sim'    -> ArrayBuffer identical to the original pour-simulation .bin

const ARR = { u8: Uint8Array, u16: Uint16Array, u32: Uint32Array };

function unshuffle(bytes, size) {
  if (size === 1) return bytes;
  const n = bytes.length / size, out = new Uint8Array(bytes.length);
  for (let b = 0; b < size; b++) { const o = b * n; for (let i = 0; i < n; i++) out[i * size + b] = bytes[o + i]; }
  return out;
}
function undelta(a) {
  if (a instanceof Uint32Array) { let p = 0; for (let i = 0; i < a.length; i++) a[i] = p = (p + a[i]) >>> 0; }
  else { const m = a instanceof Uint16Array ? 0xffff : 0xff; let p = 0; for (let i = 0; i < a.length; i++) a[i] = p = (p + a[i]) & m; }
  return a;
}

export function decode(u8) {
  u8 = new Uint8Array(u8.buffer, u8.byteOffset, u8.byteLength); // plain view (Node Buffer.slice does not copy)
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (String.fromCharCode(u8[0], u8[1], u8[2], u8[3]) !== 'CPK1') throw new Error('not a CPK1 pack');
  const jl = dv.getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(u8.subarray(8, 8 + jl)));
  let off = (8 + jl + 3) & ~3;
  const cols = head.cols.map((c) => {
    const T = ARR[c.t], bytes = u8.subarray(off, off + c.n * T.BYTES_PER_ELEMENT);
    off += bytes.length; off = (off + 3) & ~3;
    const a = new T(unshuffle(bytes, T.BYTES_PER_ELEMENT).slice().buffer);
    return c.d ? undelta(a) : a;
  });
  return assemble[head.type](head, cols);
}

const assemble = {
  stl(h, [verts, idx]) {
    const v = new Float32Array(verts.buffer), pos = new Float32Array(idx.length * 3);
    for (let i = 0; i < idx.length; i++) { const k = idx[i] * 3; pos[3 * i] = v[k]; pos[3 * i + 1] = v[k + 1]; pos[3 * i + 2] = v[k + 2]; }
    return { positions: pos };
  },
  planar(h, [uniq, idx]) {
    const n = idx.length, out = new Uint32Array(n * 6);
    for (let i = 0; i < n; i++) {
      const k = idx[i] * 6;
      out[3 * i] = uniq[k]; out[3 * i + 1] = uniq[k + 1]; out[3 * i + 2] = uniq[k + 2];
      out[3 * n + 3 * i] = uniq[k + 3]; out[3 * n + 3 * i + 1] = uniq[k + 4]; out[3 * n + 3 * i + 2] = uniq[k + 5];
    }
    return out.buffer;
  },
  sim(h, [i, j, k, ...rest]) {
    const n = i.length, parts = [];
    const ijk = new Uint16Array(n * 3);
    for (let q = 0; q < n; q++) { ijk[3 * q] = i[q]; ijk[3 * q + 1] = j[q]; ijk[3 * q + 2] = k[q]; }
    parts.push(ijk, ...rest);
    const out = new Uint8Array(parts.reduce((s, a) => s + a.byteLength, 0));
    let o = 0; for (const a of parts) { out.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), o); o += a.byteLength; }
    return out.buffer;
  },
};

// Fetch + gunzip + decode. If a host already applied Content-Encoding the body arrives
// un-gzipped; the magic-byte check handles both cases.
export async function fetchPacked(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  let u8 = new Uint8Array(await r.arrayBuffer());
  if (u8[0] === 0x1f && u8[1] === 0x8b) {
    u8 = new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  }
  return decode(u8);
}
