// Water Pump Housing BS-VI (Viscous Fan) — drg. 17.332.01, Allena Auto Industries
// Parametric solid model built with CSG. Units: mm.
//
// Model coordinate system (matches the drawing's rear view on the right of the sheet):
//   X  right, Y up (as seen in the rear view),
//   Z  pump axis; Z = 0 is the machined gasket face, +Z runs toward the bearing-boss end (Z = 105).
//
// Every primitive carries a "feature" record (name + drawing dimensions). Results keep per-brush
// material groups, so any face of the final solid can be traced back to the feature that made it.

import * as THREE from 'three';
import { mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import profiles from './profiles.json' with { type: 'json' };

const D2R = Math.PI / 180;
const SEG = 72; // circle resolution

// ---------- volute depth table (drawing table, top-left of sheet) ----------
export const VOLUTE_TABLE = [
  [60, 5, 3.5], [90, 6, 4], [120, 7, 4.5], [150, 8, 5], [180, 9, 5.5], [210, 10, 6], [240, 11, 6.5], [270, 12, 7],
];
export function voluteDepth(a) {
  const T = VOLUTE_TABLE;
  if (a <= T[0][0]) return T[0][2];
  if (a >= 270) return 7.0; // "depth beyond 270° is constant (7.0 mm)"
  for (let i = 0; i < T.length - 1; i++) {
    if (a >= T[i][0] && a <= T[i + 1][0]) {
      const t = (a - T[i][0]) / (T[i + 1][0] - T[i][0]);
      return T[i][2] + t * (T[i + 1][2] - T[i][2]);
    }
  }
  return 7.0;
}
// drawing angle alpha: 0 at the bottom (-Y), increasing clockwise when seen from the rear (+Z)
const alphaDir = (a) => [-Math.sin(a * D2R), -Math.cos(a * D2R)];

// ---------- inlet pipe centreline (extracted from the drawing vectors) ----------
// leg 1 radial at 150° to r = 54.6, arc R70 (centre ≈ (-82.3,-33.3)), straight leg at 225° to the
// pipe end centre (-170, -22). In elevation (Section CC) the pipe axis is at Z = 22 and climbs at 20°
// over the last 71 mm (plan) to Z = 48 at the end face.
export const INLET = {
  r1: 54.6, R: 70, zAxis: 22, zEnd: 48, incline: 20, inclineLen: 71.43, blend: 26,
  boreBody: [15, 10], outerBody: [19, 14], boreEnd: 15, outerEnd: 19, bead: 20, beadLead: 5, beadLen: 4,
};
function inletPlan() {
  const { r1, R } = INLET;
  const h1 = 150 * D2R;
  const T1 = [r1 * Math.cos(h1), r1 * Math.sin(h1)];
  const n = [Math.cos(h1 + Math.PI / 2), Math.sin(h1 + Math.PI / 2)]; // left normal (turning CCW)
  const C = [T1[0] + R * n[0], T1[1] + R * n[1]];
  const a0 = Math.atan2(T1[1] - C[1], T1[0] - C[0]);
  const sweep = 75 * D2R; // heading 150° -> 225°
  const T2 = [C[0] + R * Math.cos(a0 + sweep), C[1] + R * Math.sin(a0 + sweep)];
  const h3 = 225 * D2R;
  const L3 = (T2[0] - -170) / Math.cos(45 * D2R); // to x = -170
  return { T1, C, a0, sweep, T2, h3, L3, h1, lenArc: R * sweep };
}
// point on plan path at arc-length s measured from the pump axis
function inletAt(s, P = inletPlan()) {
  const { r1, R } = INLET;
  if (s <= r1) return { p: [s * Math.cos(P.h1), s * Math.sin(P.h1)], h: P.h1 };
  s -= r1;
  if (s <= P.lenArc) {
    const a = P.a0 + s / R;
    return { p: [P.C[0] + R * Math.cos(a), P.C[1] + R * Math.sin(a)], h: P.h1 + s / R };
  }
  s -= P.lenArc;
  return { p: [P.T2[0] + s * Math.cos(P.h3), P.T2[1] + s * Math.sin(P.h3)], h: P.h3 };
}
export function inletTotalLen() { const P = inletPlan(); return INLET.r1 + P.lenArc + P.L3; }
function inletZ(s, sEnd) {
  const { zAxis, inclineLen, blend } = INLET;
  const k = Math.tan(INLET.incline * D2R);
  const sa = sEnd - inclineLen - blend / 2; // start of vertical bend
  if (s <= sa) return zAxis;
  if (s <= sa + blend) { const u = s - sa; return zAxis + k * u * u / (2 * blend); }
  return zAxis + k * blend / 2 + k * (s - sa - blend);
}

// ---------- low-level geometry helpers ----------
function clean(g) {
  g = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  g.clearGroups();
  if (!g.attributes.normal) g.computeVertexNormals();
  return g;
}
function signedVolume(g) {
  const p = g.attributes.position.array; let v = 0;
  for (let i = 0; i < p.length; i += 9) {
    v += (p[i] * (p[i + 4] * p[i + 8] - p[i + 5] * p[i + 7]) - p[i + 1] * (p[i + 3] * p[i + 8] - p[i + 5] * p[i + 6]) + p[i + 2] * (p[i + 3] * p[i + 7] - p[i + 4] * p[i + 6])) / 6;
  }
  return v;
}
function ensureOutward(g) {
  if (signedVolume(g) < 0) {
    const p = g.attributes.position.array;
    for (let i = 0; i < p.length; i += 9) for (let k = 0; k < 3; k++) { const t = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = t; }
    g.attributes.position.needsUpdate = true;
  }
  g.deleteAttribute('normal'); g.computeVertexNormals();
  return g;
}
// closed solid lofted through a list of closed 3D sections (each an array of [x,y,z], same count)
function loft(sections) {
  const pos = []; const n = sections[0].length; const tri = (a, b, c) => pos.push(...a, ...b, ...c);
  for (let i = 0; i < sections.length - 1; i++) {
    const A = sections[i], B = sections[i + 1];
    for (let j = 0; j < n; j++) { const j2 = (j + 1) % n; tri(A[j], B[j], B[j2]); tri(A[j], B[j2], A[j2]); }
  }
  const cap = (S, flip) => {
    const c = [0, 0, 0]; S.forEach((p) => { c[0] += p[0] / n; c[1] += p[1] / n; c[2] += p[2] / n; });
    for (let j = 0; j < n; j++) { const j2 = (j + 1) % n; flip ? tri(c, S[j2], S[j]) : tri(c, S[j], S[j2]); }
  };
  cap(sections[0], false); cap(sections[sections.length - 1], true);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return ensureOutward(g);
}
function cylZ(r, z0, z1, x = 0, y = 0, rTop = r, seg = SEG) {
  const g = new THREE.CylinderGeometry(rTop, r, z1 - z0, seg, 1);
  g.rotateX(Math.PI / 2); g.translate(x, y, (z0 + z1) / 2); return clean(g);
}
function cylAxis(r, a, b, seg = SEG, rB = r) { // cylinder from point a to b (radius r at a, rB at b)
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b); const d = B.clone().sub(A);
  const g = new THREE.CylinderGeometry(rB, r, d.length(), seg, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
  const m = A.clone().add(B).multiplyScalar(0.5); g.translate(m.x, m.y, m.z); return clean(g);
}
function prism(poly, z0, z1) {
  const sh = new THREE.Shape(poly.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: z1 - z0, bevelEnabled: false, curveSegments: 1 });
  g.translate(0, 0, z0); return ensureOutward(clean(g));
}
function box(x0, x1, y0, y1, z0, z1) {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); return clean(g);
}
// ring of a superellipse (half-axes a,b, exponent e) in the plane spanned by u,v around centre c
function superRing(c, u, v, a, b, e, n = 64) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2, ct = Math.cos(t), st = Math.sin(t);
    const x = a * Math.sign(ct) * Math.abs(ct) ** (2 / e), y = b * Math.sign(st) * Math.abs(st) ** (2 / e);
    out.push([c[0] + u[0] * x + v[0] * y, c[1] + u[1] * x + v[1] * y, c[2] + u[2] * x + v[2] * y]);
  }
  return out;
}

// ---------- feature registry ----------
export class FeatureSet {
  constructor() { this.list = []; }
  add(id, name, op, dims, note = '') {
    const mat = new THREE.MeshStandardMaterial({ color: 0xb9bec4, metalness: 0.55, roughness: 0.48, side: THREE.DoubleSide });
    const f = { id, name, op, dims, note, material: mat }; mat.userData.feature = f; this.list.push(f); return f;
  }
}

// ---------- the model ----------
export const HOLES = [
  { id: 'H1', x: -24, y: 59, d: 9, boss: 18, mark: true },
  { id: 'H2', x: 45, y: 45, d: 9, boss: 18, mark: true },
  { id: 'H3', x: 66, y: 0, d: 11, boss: 20 },
  { id: 'H4', x: 66, y: -55, d: 11, boss: 20 },
  { id: 'H5', x: 38, y: -74, d: 9, boss: 18, mark: true },
  { id: 'H6', x: -40, y: -40, d: 9, boss: 18, mark: true },
  { id: 'H7', x: -73, y: 0, d: 11, boss: 20 },
];

/**
 * @param {object} opt
 *   mode: 'machined' (finished part) | 'casting' (rough casting: drilled holes omitted, machining stock added)
 *   stock: machining allowance on machined faces/bores in casting mode (mm)
 *   onProgress(msg)
 */
export function buildHousing(wasm, opt = {}) {
  const { Manifold, Mesh } = wasm;
  const mode = opt.mode || 'machined';
  const cast = mode === 'casting';
  const stock = cast ? (opt.stock ?? 1.5) : 0;
  const _log = opt.onProgress || (() => {}); const _t0 = Date.now();
  const log = (m) => _log(`${m} (${((Date.now() - _t0) / 1000).toFixed(1)}s, ${acc ? acc.numTri() : 0} tris)`);
  const F = new FeatureSet();
  // Robust, guaranteed-manifold booleans via Manifold (WASM). Every input solid gets a unique originalID,
  // which Manifold carries through to the output triangles -> feature lookup.
  let acc = null;
  const idToFeature = new Map();
  const brush = (g, f) => {
    const w = mergeVertices(new THREE.BufferGeometry().setAttribute('position', g.attributes.position.clone()), 1e-4);
    const vert = w.attributes.position.array; const tri = w.index.array;
    let m;
    try { m = Manifold.ofMesh(new Mesh({ numProp: 3, vertProperties: new Float32Array(vert), triVerts: new Uint32Array(tri) })); }
    catch (e) {
      const ed = new Map(); for (let i = 0; i < tri.length; i += 3) for (let k = 0; k < 3; k++) { const a = tri[i + k], b = tri[i + (k + 1) % 3]; const key = a + ',' + b; ed.set(key, (ed.get(key) || 0) + 1); }
      let bad = 0, deg = 0; for (const [key, c] of ed) { const [a, b] = key.split(','); if (c !== 1 || !ed.has(b + ',' + a)) bad++; }
      for (let i = 0; i < tri.length; i += 3) if (tri[i] === tri[i + 1] || tri[i + 1] === tri[i + 2] || tri[i] === tri[i + 2]) deg++;
      throw new Error(`${f.id}: not manifold — ${bad} bad half-edges, ${deg} degenerate tris, ${tri.length / 3} tris`);
    }
    if (m.status() !== 'NoError') throw new Error(`${f.id}: invalid input solid (${m.status()})`);
    const o = m.asOriginal(); idToFeature.set(o.originalID(), f); return o;
  };
  const op = (g, f, kind) => {
    const b = brush(g, f);
    if (!acc) { acc = b; return; }
    acc = kind === 'add' ? acc.add(b) : acc.subtract(b);
  };
  const add = (g, f) => op(g, f, 'add');
  const sub = (g, f) => op(g, f, 'sub');
  const addIntersect = (g1, g2, f) => { acc = acc.add(brush(g1, f).intersect(brush(g2, f))); };

  // ===== 1. Flange plate (7 thick) =====
  log('flange');
  const fFl = F.add('flange', 'Mounting flange plate', 'add', [
    'Thickness 7 (Section CC, *)', 'Outline per face view: R74, R50, R30, R16, R10, R9 blends', 'Overall 159 × 157 envelope (X −83…76, Y −83…74)',
    'Gasket face Z=0: N11 machined, flatness ▱ 0.06',
  ]);
  add(prism(profiles.flange, -stock, 7), fFl);

  // ===== 2. Volute casing behind the groove =====
  const fCas = F.add('casing', 'Volute casing wall', 'add', ['Back of volute to Z=12', 'Wall ≥ 4.5 around groove (min wall 4 per Note 3b)']);
  add(prism(profiles.casing, 1, 12), fCas);

  // ===== 3. Main body shell =====
  log('body');
  const fShell = F.add('shell', 'Pump body shell', 'add', ['Ø90 outer (Section CC)', 'Z 0 → 40', 'Wall 5 around Ø80 chamber']);
  add(cylZ(45, 1, 40), fShell);
  const fHub2 = F.add('backhub', 'Rear shoulder', 'add', ['Ø74 (rear view)', 'Z 36 → 47']);
  add(cylZ(37, 36, 47), fHub2);

  // ===== 4. Bearing boss =====
  const fBB = F.add('bearingBoss', 'Bearing boss', 'add', ['Ø68 outer', 'Ends at Z = 105 ±0.2 from gasket face', 'Land 12 long at the end', 'End face N11, ⊚ 0.04 to datum A']);
  add(cylZ(34, 36, 105 + stock), fBB);

  // ===== 5. Six ribs =====
  const fRib = F.add('ribs', 'Stiffening ribs (6×)', 'add', ['Six ribs, equally spaced, 60° typ.', 'Thickness 6 typ.', 'Outer edge 11° to axis', 'From Ø90 at Z≈40 to Ø68 at Z=93']);
  for (let i = 0; i < 6; i++) {
    const th = (30 + 60 * i) * D2R;
    const sh = new THREE.Shape([[30, 36], [45, 36], [44.3, 40], [34, 93], [30, 93]].map(([r, z]) => new THREE.Vector2(r, z)));
    const g = new THREE.ExtrudeGeometry(sh, { depth: 6, bevelEnabled: false }); g.translate(0, 0, -3);
    const er = new THREE.Vector3(Math.cos(th), Math.sin(th), 0), ez = new THREE.Vector3(0, 0, 1), et = new THREE.Vector3(Math.sin(th), -Math.cos(th), 0);
    g.applyMatrix4(new THREE.Matrix4().makeBasis(er, ez, et));
    add(ensureOutward(clean(g)), fRib);
  }

  // ===== 6. Bolt bosses (13 thick) =====
  log('bosses');
  for (const h of HOLES) {
    const f = F.add('boss_' + h.id, `Bolt boss ${h.id}`, 'add', [`Ø${h.boss} ${h.d === 9 ? 'spot face' : 'boss'}`, 'Height 13 from gasket face (Section DD)', `Centre X ${h.x}, Y ${h.y} (±0.2)`]);
    add(cylZ(h.boss / 2, 1, 13, h.x, h.y, h.boss / 2, 48), f);
  }

  // ===== 7. Drain (weep) boss at the bottom =====
  const fDr = F.add('drainBoss', 'Drain / weep boss', 'add', ['Centre 53 below axis', 'R12.5 boss, 25 wide web', 'Rear face at Z = 50 (Section AA)']);
  add(cylZ(12.5, 1, 50, 0, -53, 12.5, 48), fDr);
  add(box(-12.5, 12.5, -53, -38, 1, 47), fDr);

  // ===== 8. Vent boss at the top (View X) =====
  const fVent = F.add('ventBoss', 'Vent boss (View X)', 'add', ['R8 end, Ø6 drilled', 'Axis at Z = 39 (39)', 'Top of boss Y ≈ 54']);
  add(cylAxis(8, [0, 34, 39], [0, 54, 39]), fVent);
  add(box(-8, 8, 34, 54, 31, 39), fVent);

  // ===== 9. Inlet pipe (Section CC, View Y, Section FF) =====
  log('inlet pipe');
  const P = inletPlan(); const sEnd = inletTotalLen();
  const inletSection = (s, kind) => {
    const { p, h } = inletAt(s, P);
    const z = inletZ(s, sEnd);
    const dz = (inletZ(s + 0.5, sEnd) - inletZ(s - 0.5, sEnd));
    const t = new THREE.Vector3(Math.cos(h), Math.sin(h), dz).normalize();
    const u = new THREE.Vector3(-Math.sin(h), Math.cos(h), 0); // plan-normal
    const v = new THREE.Vector3().crossVectors(t, u).normalize();
    const d = sEnd - s; // distance (plan) from the pipe end
    const k = THREE.MathUtils.clamp((d - 40) / 50, 0, 1); // 1 near body (rounded-rect) -> 0 at end (round)
    let a, b, e;
    if (kind === 'outer') {
      a = THREE.MathUtils.lerp(INLET.outerEnd, INLET.outerBody[0], k); b = THREE.MathUtils.lerp(INLET.outerEnd, INLET.outerBody[1], k); e = 2 + 2 * k;
      if (d <= INLET.beadLead) { const r = INLET.bead - Math.tan(15 * D2R) * (INLET.beadLead - d); a = b = r; }
      else if (d <= INLET.beadLead + INLET.beadLen) { a = b = INLET.bead; }
    } else {
      a = THREE.MathUtils.lerp(INLET.boreEnd, INLET.boreBody[0], k); b = THREE.MathUtils.lerp(INLET.boreEnd, INLET.boreBody[1], k); e = 2 + 2 * k;
    }
    return superRing([p[0], p[1], z], u.toArray(), v.toArray(), a, b, e);
  };
  const stations = (s0, s1, extra = []) => {
    const set = new Set(); for (let s = s0; s <= s1 + 1e-6; s += 2) set.add(+s.toFixed(3));
    set.add(+s1.toFixed(3)); extra.forEach((s) => s > s0 && s < s1 && set.add(+s.toFixed(3)));
    return [...set].sort((x, y) => x - y);
  };
  const beadS = [sEnd - INLET.beadLead, sEnd - INLET.beadLead - 0.01, sEnd - INLET.beadLead - INLET.beadLen, sEnd - INLET.beadLead - INLET.beadLen - 0.01];
  const fIn = F.add('inletPipe', 'Inlet pipe (from radiator)', 'add', [
    'Centreline: radial 150° → R70 arc → 45° leg', 'End centre X −170, Y −22 (170 / 22)', 'End centre Z = 48 (+1), pipe climbs 20° over last 71',
    'Tube Ø38, hose bead Ø40 (0/−0.5), 15° lead, 4 wide', 'Near body: 36 MAX at R90, wall 4', 'Pipe end per TS:16425',
  ]);
  add(loft(stations(36, sEnd, beadS).map((s) => inletSection(s, 'outer'))), fIn);
  // web joining the duct to the flange plate (Section DD: duct sits on the face)
  {
    const L = [], Rr = [];
    for (let s = 36; s <= 110; s += 2) { const { p, h } = inletAt(s, P); const nx = -Math.sin(h), ny = Math.cos(h); L.push([p[0] + nx * 17, p[1] + ny * 17]); Rr.push([p[0] - nx * 17, p[1] - ny * 17]); }
    const web = prism([...L, ...Rr.reverse()], 1, 22);
    const clip = prism(profiles.flange, 0, 30);
    const fW = F.add('inletWeb', 'Inlet duct web', 'add', ['Duct wall 11 to gasket face (Section DD)', 'Merges duct into flange']);
    addIntersect(web, clip, fW);
  }
  // hose stop tab (View Y / Section FF): 35 from pipe end, 20 wide, R25 from pipe axis
  {
    const s = sEnd - 37; const { p, h } = inletAt(s, P); const z = inletZ(s, sEnd);
    const u = new THREE.Vector3(-Math.sin(h), Math.cos(h), 0);
    const dirOut = u.clone().multiplyScalar(Math.SQRT1_2).add(new THREE.Vector3(0, 0, -Math.SQRT1_2)).normalize();
    const g = new THREE.BoxGeometry(20, 25, 4); g.translate(0, 12.5, 0);
    const t = new THREE.Vector3(Math.cos(h), Math.sin(h), Math.tan(INLET.incline * D2R)).normalize();
    dirOut.addScaledVector(t, -dirOut.dot(t)).normalize();
    const xAx = new THREE.Vector3().crossVectors(dirOut, t).normalize();
    g.applyMatrix4(new THREE.Matrix4().makeBasis(xAx, dirOut, t)); g.translate(p[0], p[1], z);
    const fT = F.add('hoseTab', 'Hose locating tab (Section FF)', 'add', ['20 wide', 'Reaches R25 from pipe axis', '35 from pipe end', 'At 45°']);
    add(ensureOutward(clean(g)), fT);
  }

  // ===== 10. Bypass pipe at 22°30' (Section AA) =====
  log('bypass pipe');
  const bd = [Math.sin(22.5 * D2R), Math.cos(22.5 * D2R)];
  const bp = (r, z = 20) => [bd[0] * r, bd[1] * r, z];
  const fBy = F.add('bypassPipe', 'Bypass pipe (22°30′)', 'add', [
    'Axis at 22°30′ from vertical, Z = 20 from face', 'End 105 from pump axis', 'Cast Ø23, machined Ø22 × 25 long', 'Bead Ø24 (0/−0.5) × 4', 'Pipe end per TS:16425',
  ]);
  add(cylAxis(11.5, bp(38), bp(80), 48), fBy);
  add(cylAxis(11, bp(79.9), bp(101.2), 48), fBy);
  add(cylAxis(12, bp(101), bp(104), 48), fBy);
  add(cylAxis(12, bp(104), bp(105), 48, 11), fBy);
  {
    const n = [-bd[1], bd[0]]; const w = 8.5; const r0 = 38, r1 = 72;
    const poly = [[bd[0] * r0 + n[0] * w, bd[1] * r0 + n[1] * w], [bd[0] * r0 - n[0] * w, bd[1] * r0 - n[1] * w], [bd[0] * r1 - n[0] * w, bd[1] * r1 - n[1] * w], [bd[0] * r1 + n[0] * w, bd[1] * r1 + n[1] * w]];
    const fW = F.add('bypassWeb', 'Bypass pipe web', 'add', ['Solid under pipe to gasket face (Section AA)']);
    addIntersect(prism(poly, 1, 20), prism(profiles.flange, 0, 30), fW);
  }

  // ===================== SUBTRACTIONS =====================
  log('chamber');
  const fCh = F.add('chamber', 'Suction chamber', 'cut', ['Ø80 (Section AA/CC)', 'Depth 26: Z 5 → 31', 'R4 corners (as cast)']);
  sub(cylZ(40, 5, 31), fCh);
  const fHub = F.add('sealHub', 'Seal hub', 'add', ['Ø45 hub', 'Seal seat face at Z = 27 (−0.2)']);
  add(cylZ(22.5, 27 + (cast ? stock : 0), 32), fHub);
  const fEye = F.add('eye', 'Impeller eye opening', 'cut', ['Ø60 ±0.5', 'Through front wall Z 1.5 → 5']);
  sub(cylZ(30, -5, 5.01), fEye);
  const fRec = F.add('recess', 'Impeller recess', 'cut', ['Ø93 (+0.5) impeller clearance', 'Depth 1.5 from gasket face']);
  sub(cylZ(46.5, -5, 1.5), fRec);

  // volute groove, variable depth per table
  log('volute');
  const fVol = F.add('volute', 'Volute groove', 'cut', [
    'Spiral from tongue (α≈57°) to discharge port', 'Width W: 5 @60° … 12 @270°', 'Depth H: 3.5 @60° … 7 @270°, 7 beyond 270°', 'Inner edge R44, tongue R2.5, port R15', 'Discharges into engine block through face',
  ]);
  {
    const secs = profiles.volute.map(([a, ri, ro]) => {
      const [dx, dy] = alphaDir(a); const H = voluteDepth(a);
      const pr = (r, z) => [dx * r, dy * r, z];
      return [pr(ri, -5), pr(ro, -5), pr(ro, H), pr(ri, H)];
    });
    sub(loft(secs), fVol);
  }

  log('bores');
  if (!cast) {
    const fSeal = F.add('sealBore', 'Seal bore', 'cut', ['Ø36.45 H8 (+0.039/0)', 'Z 27 → 44', 'N7 finish, ⊚ to datum A']);
    sub(cylZ(18.225, 20, 44.01), fSeal);
  } else {
    const fSeal = F.add('sealBore', 'Seal bore (cored)', 'cut', [`Cored Ø${(36.45 - 2 * stock).toFixed(2)} (machine to Ø36.45 H8)`]);
    sub(cylZ(18.225 - stock, 20, 44.01), fSeal);
  }
  const fWeepA = F.add('weepAnnulus', 'Weep chamber', 'cut', ['Ø46 groove between seal and bearing', 'Z 36 → 42']);
  sub(cylZ(23, 36, 42), fWeepA);
  const fBear = F.add('bearingBore', 'Bearing bore', 'cut', cast
    ? [`Cored Ø${58 - 2 * stock} (machine to Ø58 −0.080/−0.101)`]
    : ['Ø58 −0.080/−0.101 (press fit)', 'Depth 61 from boss end (Z 44 → 105)', '1 × 45° entry chamfer', 'N6, ⊚ 0.04 to A']);
  sub(cylZ(29 - stock, 44, 106 + stock), fBear);
  if (!cast) sub(cylZ(29, 104, 105.02, 0, 0, 30.02), fBear); // entry chamfer 1×45°

  const fInB = F.add('inletBore', 'Inlet passage', 'cut', ['Ø30 bore at hose end', '20 × 30 duct near body (wall 4)', 'Joins Ø80 suction chamber']);
  {
    const s1 = sEnd + 2; const st = stations(30, sEnd).concat([s1]);
    sub(loft(st.map((s) => inletSection(Math.min(s, s1), 'bore')).map((ring, i, arr) => ring)), fInB);
  }
  const fByB = F.add('bypassBore', 'Bypass passage', 'cut', ['Ø14 bore', 'Into suction chamber']);
  sub(cylAxis(7, bp(30), bp(106), 40), fByB);

  const fDrB = F.add('drainBore', 'Drain bore', 'cut', ['Ø18 +0.05 × 18 deep from Z=50', 'Ø16 cored, 4° taper, 43 deep', 'Centre 53 below axis']);
  if (!cast) sub(cylZ(9.0, 32, 50.5, 0, -53), fDrB);
  sub(cylZ(7.13, 7, cast ? 50.5 : 32.01, 0, -53, 8), fDrB);

  if (!cast) {
    const fW6 = F.add('weepHole', 'Weep / vent drilling', 'cut', ['Ø6 drilled through at Z = 39', 'Links weep chamber → drain bore and vent boss']);
    sub(cylAxis(3, [0, -53, 39], [0, 55, 39], 24), fW6);
    const fB4 = F.add('bleed', 'Bleed hole', 'cut', ['Ø4 hole', 'At R49 on the 22°30′ line, from volute into bypass']);
    sub(cylZ(2, -5, 20, bd[0] * 49, bd[1] * 49, 2, 24), fB4);
    for (const h of HOLES) {
      const f = F.add('hole_' + h.id, `Bolt hole ${h.id}`, 'cut', [`Ø${h.d} through${h.mark ? ' (marked ✱)' : ''}`, `Position X ${h.x} ±0.2, Y ${h.y} ±0.2`, h.d === 9 ? 'Ø18 spot face max 0.5 deep if req.' : 'Ø20 boss']);
      sub(cylZ(h.d / 2, -5, 20, h.x, h.y, h.d / 2, 40), f);
    }
  }

  log('done');
  // ---- convert to three.js: one group per feature ----
  const mm = acc.getMesh();
  const vp = mm.vertProperties, tv = mm.triVerts, np = mm.numProp;
  const byFeat = new Map();
  for (let r = 0; r < mm.runOriginalID.length; r++) {
    const f = idToFeature.get(mm.runOriginalID[r]); if (!f) continue;
    if (!byFeat.has(f)) byFeat.set(f, []);
    byFeat.get(f).push([mm.runIndex[r], mm.runIndex[r + 1]]);
  }
  const pos = []; const groups = []; const mats = [];
  for (const [f, runs] of byFeat) {
    const start = pos.length / 3;
    for (const [a, b] of runs) for (let i = a; i < b; i++) { const v = tv[i]; pos.push(vp[v * np], vp[v * np + 1], vp[v * np + 2]); }
    groups.push({ start, count: pos.length / 3 - start, materialIndex: mats.length }); mats.push(f.material);
  }
  let geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry = toCreasedNormals(geometry, 35 * D2R);
  geometry.clearGroups(); groups.forEach((g) => geometry.addGroup(g.start, g.count, g.materialIndex));
  const mesh = new THREE.Mesh(geometry, mats);
  const info = { volume: acc.volume(), area: acc.surfaceArea(), genus: acc.genus(), status: acc.status(), tris: acc.numTri() };
  return { mesh, features: F.list, mode, stock, info, manifold: acc };
}

// ---------- utilities ----------
export function meshVolume(geom) { // mm^3, geometry must be closed
  const g = geom.index ? geom.toNonIndexed() : geom; return Math.abs(signedVolume(g));
}
export function toSTL(geom, scale = 1) { // binary STL
  const g = geom.index ? geom.toNonIndexed() : geom; const p = g.attributes.position.array; const nTri = p.length / 9;
  const buf = new ArrayBuffer(84 + nTri * 50); const dv = new DataView(buf);
  const hdr = 'Water pump housing 17.332.01 (mm)'; for (let i = 0; i < hdr.length; i++) dv.setUint8(i, hdr.charCodeAt(i));
  dv.setUint32(80, nTri, true); let o = 84;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < p.length; i += 9) {
    a.set(p[i], p[i + 1], p[i + 2]).multiplyScalar(scale); b.set(p[i + 3], p[i + 4], p[i + 5]).multiplyScalar(scale); c.set(p[i + 6], p[i + 7], p[i + 8]).multiplyScalar(scale);
    n.subVectors(c, b).cross(a.clone().sub(b)).normalize();
    for (const v of [n, a, b, c]) { dv.setFloat32(o, v.x, true); dv.setFloat32(o + 4, v.y, true); dv.setFloat32(o + 8, v.z, true); o += 12; }
    dv.setUint16(o, 0, true); o += 2;
  }
  return buf;
}
