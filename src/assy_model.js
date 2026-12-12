// Water Pump Assy (Simpson) — drg. 38.018.40 — parametric solid model of all 5 BOM items.
// Coordinates: origin on pump axis at body rear (mounting) face; Z along axis toward pulley;
// X right / Y up as in the drawing's front view (seen from the pulley side, +Z).
// Sources: see notes/38.018.40/NOTES.md. "D" = dimension printed on the drawing,
// "M" = measured from the raster drawing at 3.77 px/mm (views are drawn to scale though sheet says N.T.S.).
import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const P = {
  // --- D: dimensions on the drawing ---
  hubFaceZ: 109.5, grooveZ: 65.88, pilotD: 40.945, pilotL: 4.8,
  tapPCD: 63.5, tapDrill: 6.8, tapDrillDepth: 24, tapThread: 'M8×1.25', tapDepth: 19,
  bypassTopY: 88.9, bypassX: 7.9, bypassOD: 28.6, bypassBeadD: 30.2,
  outletY: 58.7, outletOD: 36, outletBeadD: 37,
  inletY: -74.6, inletOD: 38.1, inletBeadD: 41.3,
  pipeZ: 25.4, sealWorkLen: 10.2,
  // --- M: measured ---
  pulleyOD: 104.8, pulleyRearZ: 55.8, grooveBottomR: 37.5, grooveFlat: 3.7,
  hubR0: 43.5, hubR1: 42.7, noseD: 32, noseEndZ: 130,
  holes: [[-53, 26], [-53, -25.5], [47.5, 26], [47.5, -25.5]], holeD: 8.5, lugR: 9, lugZ: 32,
  blockZ: 20, casingR: 54, casingZ: 24, housingR: 34, frontZ: 31.8, hubRingR: 23, hubRingZ: 36.3,
  bossR0: 22, bossR1: 19, bossEndZ: 88.5,
  bypassZ: 31.9, bypassBore: 22.6, outletEndX: 82.5, outletBore: 28,
  inletBendR: 25, inletEndX: 57, inletBore: 31,
  shaftD: 16, shaftZ0: 3.5, shaftZ1: 111, brgOD: 26, brgZ0: 38.5, brgZ1: 88.5,
  sealSeatZ: 27, sealBoreD: 32, impOD: 61, impBackZ: 2.3, impHubD: 25,
};
P.impFrontZ = P.sealSeatZ - P.sealWorkLen; // 16.8 — note 6

const D2R = Math.PI / 180;

class Part {
  constructor(wasm, key, name, info) {
    this.w = wasm; this.key = key; this.name = name; this.info = info; this.feats = []; this.idMap = new Map(); this.acc = null;
  }
  feat(name, dims, op = 'solid', src = 'D/M') { const f = { id: `${this.key}${this.feats.length}`, name, dims, op, src }; this.feats.push(f); return f; }
  tag(m, f) { const t = m.asOriginal(); this.idMap.set(t.originalID(), f); return t; }
  add(m, name, dims, src) { const f = this.feat(name, dims, 'solid', src); const t = this.tag(m, f); this.acc = this.acc ? this.acc.add(t) : t; return f; }
  sub(m, name, dims, src) { const f = this.feat(name, dims, 'cut', src); this.acc = this.acc.subtract(this.tag(m, f)); return f; }
  inter(m) { this.acc = this.acc.intersect(m); }
}

export function buildAssembly(wasm, opt = {}) {
  const { Manifold, CrossSection } = wasm;
  const SEG = opt.seg || 128;
  const log = opt.onProgress || (() => {});

  // ---------- helpers ----------
  const basis = (d) => { // orthonormal u,v perpendicular to unit d
    const t = Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    let u = [d[1] * t[2] - d[2] * t[1], d[2] * t[0] - d[0] * t[2], d[0] * t[1] - d[1] * t[0]];
    const l = Math.hypot(...u); u = u.map((x) => x / l);
    const v = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
    return [u, v];
  };
  const place = (m, a, d) => { const [u, v] = basis(d); return m.transform([...u, 0, ...v, 0, ...d, 0, ...a, 1]); };
  // cylinder/cone from point a along unit dir d, length L
  const cyl = (r0, r1, a, d, L, seg = SEG) => place(Manifold.cylinder(L, r0, r1, seg), a, d);
  const cylZ = (r0, r1, z0, z1, x = 0, y = 0, seg = SEG) => Manifold.cylinder(z1 - z0, r0, r1, seg).translate([x, y, z0]);
  const rev = (pts, seg = SEG) => Manifold.revolve(new CrossSection([pts]), seg); // pts = [r,z]
  const box = (x0, x1, y0, y1, z0, z1) => Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);
  const roundRect = (x0, x1, y0, y1, r) => {
    const pts = []; const c = [[x1 - r, y1 - r, 0], [x0 + r, y1 - r, 90], [x0 + r, y0 + r, 180], [x1 - r, y0 + r, 270]];
    for (const [cx, cy, a0] of c) for (let i = 0; i <= 8; i++) { const a = (a0 + (i * 90) / 8) * D2R; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
    return new CrossSection([pts]);
  };
  // quarter torus elbow: centre C, starting dir from C 'a' (unit) sweeping toward 'b' (unit), in plane spanned by a,b
  const elbow = (r, R, C, a, b) => {
    const t = Manifold.revolve(CrossSection.circle(r, 64).translate([R, 0]), SEG, 90); // around local Z, +X → +Y
    const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    return t.transform([...a, 0, ...b, 0, ...n, 0, ...C, 1]);
  };
  const parts = [];

  // =====================================================================
  // 1. BODY — water pump (08SG3024 / 38.014.01B)
  // =====================================================================
  log('body');
  const B = new Part(wasm, 'B', 'Body – water pump', { item: 1, ref: '08SG3024', drg: '38.014.01B', material: 'Cast iron / Al casting (not stated on assy drg)', density: 7.2 });
  const H = P.holes;
  B.add(Manifold.extrude(roundRect(-62, 56.5, -34.5, 35, 9), P.blockZ), 'Mounting flange block',
    ['Outline X −62…+56.5, Y −34.5…+35 (M)', `Depth Z 0 → ${P.blockZ} (M, left view)`, 'Rear face Z 0 = mounting / gasket face'], 'M');
  B.add(Manifold.union(H.map(([x, y]) => cylZ(P.lugR, P.lugR, 0, P.lugZ, x, y, 64))), 'Mounting lugs ×4',
    [`Boss Ø${2 * P.lugR} × ${P.lugZ} long (M, right & left views)`, ...H.map(([x, y]) => `at X ${x}, Y ${y} (M ±0.3)`)], 'M');
  B.add(cylZ(P.casingR, P.casingR - 1, 0, P.casingZ), 'Volute casing',
    [`Ø${2 * P.casingR} (M, front view arc outside pulley)`, `Z 0 → ${P.casingZ}`], 'M');
  B.add(cylZ(P.housingR, P.housingR - 1, 0, P.frontZ), 'Inlet-chamber housing',
    [`Ø${2 * P.housingR}, front face Z ${P.frontZ} (M, right view)`], 'M');
  B.add(cylZ(P.hubRingR, P.hubRingR, P.frontZ - 0.5, P.hubRingZ), 'Front hub ring',
    [`Ø${2 * P.hubRingR}, Z ${P.frontZ} → ${P.hubRingZ} (M, right view)`], 'M');
  B.add(cylZ(P.bossR0, P.bossR1, P.hubRingZ - 0.5, P.bossEndZ), 'Bearing boss',
    [`Ø${2 * P.bossR0} → Ø${2 * P.bossR1} taper (M)`, `Front end Z ${P.bossEndZ} (M, exploded view)`], 'M');
  // bypass pipe (vertical, +Y)
  const bpA = (y) => [P.bypassX, y, P.bypassZ];
  const up = [0, 1, 0];
  B.add(Manifold.union([
    cyl(17.5, 17.5, bpA(15), up, 25), cyl(17.5, P.bypassOD / 2, bpA(40), up, 30),
    cyl(P.bypassOD / 2, P.bypassOD / 2, bpA(70), up, P.bypassTopY - 3 - 70 + 0.1),
  ]), 'Bypass pipe', [`OD Ø${P.bypassOD} ±1.0 (D)`, `Axis offset ${P.bypassX} from pump axis (D)`, `Top end ${P.bypassTopY} above axis (D)`, `Axis Z ${P.bypassZ} (M)`, 'Base flares to Ø35 (M)'], 'D');
  B.add(Manifold.union([
    cyl(P.bypassBeadD / 2 - 0.8, P.bypassBeadD / 2, bpA(P.bypassTopY - 3), up, 0.8),
    cyl(P.bypassBeadD / 2, P.bypassBeadD / 2, bpA(P.bypassTopY - 2.25), up, 1.5),
    cyl(P.bypassBeadD / 2, P.bypassBeadD / 2 - 0.8, bpA(P.bypassTopY - 0.85), up, 0.85),
  ]), 'Bypass hose bead', [`Bead Ø${P.bypassBeadD} ±1.0 (D)`, `Pipe end at ${P.bypassTopY} from axis (D)`], 'D');
  // outlet pipe (+X at Y 58.7, Z 25.4)
  const ox = [1, 0, 0]; const oA = (x) => [x, P.outletY, P.pipeZ];
  B.add(Manifold.hull([box(10, 36, 34, 60, 0, 2), box(10, 23, 40, 70, 12, 38), cyl(P.outletOD / 2, P.outletOD / 2, oA(38), ox, 2)]),
    'Outlet base (volute discharge)', ['Transition volute → outlet pipe (M, front view: top line (23,70)→(55,77))'], 'M');
  B.add(cyl(P.outletOD / 2, P.outletOD / 2, oA(38), ox, P.outletEndX - 3 - 38 + 0.1), 'Outlet pipe',
    [`OD Ø${P.outletOD} ±1.0 (D)`, `Axis ${P.outletY} above pump axis (D)`, `Axis ${P.pipeZ} from rear face (D)`, `Pipe end X ${P.outletEndX} (M)`], 'D');
  B.add(Manifold.union([
    cyl(P.outletBeadD / 2 - 0.6, P.outletBeadD / 2, oA(P.outletEndX - 3), ox, 0.6), cyl(P.outletBeadD / 2, P.outletBeadD / 2, oA(P.outletEndX - 2.45), ox, 1.9),
    cyl(P.outletBeadD / 2, P.outletBeadD / 2 - 0.6, oA(P.outletEndX - 0.65), ox, 0.65),
  ]), 'Outlet hose bead', [`Bead Ø${P.outletBeadD} ±1.0 (D)`], 'D');
  // inlet elbow: down from body at X0, bend R25, then +X at Y −74.6
  const yB = P.inletY + P.inletBendR; // −49.6
  const iR = P.inletOD / 2; const dn = [0, -1, 0];
  B.add(Manifold.union([
    cyl(iR, iR, [0, -20, P.pipeZ], dn, -20 - yB),
    elbow(iR, P.inletBendR, [P.inletBendR, yB, P.pipeZ], [-1, 0, 0], [0, -1, 0]),
    cyl(iR, iR, [P.inletBendR, P.inletY, P.pipeZ], ox, P.inletEndX - 3 - P.inletBendR + 0.1),
  ]), 'Inlet elbow', [`OD Ø${P.inletOD} ±1.0 (D)`, `Axis ${-P.inletY} below pump axis (D)`, `Axis ${P.pipeZ} from rear face (D)`, `Bend R${P.inletBendR}, end X ${P.inletEndX} (M)`], 'D');
  B.add(Manifold.union([
    cyl(P.inletBeadD / 2 - 0.8, P.inletBeadD / 2, [P.inletEndX - 3, P.inletY, P.pipeZ], ox, 0.8),
    cyl(P.inletBeadD / 2, P.inletBeadD / 2, [P.inletEndX - 2.25, P.inletY, P.pipeZ], ox, 1.5),
    cyl(P.inletBeadD / 2, P.inletBeadD / 2 - 0.8, [P.inletEndX - 0.85, P.inletY, P.pipeZ], ox, 0.85),
  ]), 'Inlet hose bead', [`Bead Ø${P.inletBeadD} ±1.0 (D)`], 'D');

  log('body cuts');
  // --- cavities ---
  // volute scroll: spiral r 33 → 46 clockwise (seen from +Z) starting at tongue α=60° (math angle), then tangential exit to outlet
  const vol = [];
  for (let i = 0; i <= 120; i++) { const t = i / 120; const a = (60 - 360 * t) * D2R; const r = 33 + 13 * t; vol.push([r * Math.cos(a), r * Math.sin(a)]); }
  const volCS = CrossSection.union([new CrossSection([vol.reverse()]).hull(), CrossSection.circle(33, 96)]);
  B.sub(Manifold.extrude(volCS, 18).translate([0, 0, -1]), 'Impeller chamber & volute',
    ['Open to rear (engine side), depth Z 0 → 17 (M, exploded section)', 'Scroll r 33 → 46 toward outlet (interpreted)', `Impeller Ø${P.impOD} runs inside`], 'M');
  B.sub(Manifold.hull([cylZ(10, 10, -1, 19, 18, 40, 48), cylZ(10, 10, -1, 19, 26, 48, 48)]), 'Volute discharge throat',
    ['Connects scroll to outlet bore (interpreted)'], 'M');
  B.sub(cyl(P.outletBore / 2, P.outletBore / 2, oA(28), ox, P.outletEndX + 1 - 28), 'Outlet bore', [`Bore Ø${P.outletBore} (M, left view end circles)`], 'M');
  B.sub(cylZ(30, 30, 20, 29), 'Inlet chamber', ['Annulus Ø60, Z 20 → 29 in front of impeller wall (M/interpreted from exploded section)'], 'M');
  B.sub(cylZ(20, 20, 16, 21), 'Impeller eye opening', ['Ø40 hole in impeller wall Z 17 → 20 (M, exploded section)'], 'M');
  // seal housing added back inside chamber
  B.add(Manifold.union([cylZ(20, 20, P.sealSeatZ, 29.5)]), 'Seal housing',
    [`Seal seat face Z ${P.sealSeatZ} (from note 6: impeller hub Z ${P.impFrontZ} + ${P.sealWorkLen})`], 'M');
  B.sub(cylZ(P.sealBoreD / 2, P.sealBoreD / 2, P.sealSeatZ - 0.01, 38.5), 'Seal bore',
    [`Ø${P.sealBoreD} (M), Z ${P.sealSeatZ} → 38.5`, `KACO seal DE006975, working length ${P.sealWorkLen} ±0.2 (D, note 6)`], 'M');
  B.sub(cylZ(P.brgOD / 2, P.brgOD / 2, 38.4, P.bossEndZ + 1), 'Bearing bore',
    [`Ø${P.brgOD} press fit for shaft-bearing 32346 (M)`, `Z 38.5 → ${P.bossEndZ}`], 'M');
  B.sub(Manifold.union([
    cyl(P.inletBore / 2, P.inletBore / 2, [0, -42, P.pipeZ], dn, -42 - yB),
    elbow(P.inletBore / 2, P.inletBendR, [P.inletBendR, yB, P.pipeZ], [-1, 0, 0], [0, -1, 0]),
    cyl(P.inletBore / 2, P.inletBore / 2, [P.inletBendR, P.inletY, P.pipeZ], ox, P.inletEndX + 1 - P.inletBendR),
    box(-12, 12, -43, -25, 20.5, 29),
  ]), 'Inlet bore', [`Bore Ø${P.inletBore} (M, left view end circles)`, 'Throat into inlet chamber'], 'M');
  B.sub(cyl(P.bypassBore / 2, P.bypassBore / 2, bpA(24), up, P.bypassTopY + 1 - 24), 'Bypass bore',
    [`Bore Ø${P.bypassBore} (M)`, 'Returns into inlet chamber'], 'M');
  B.sub(Manifold.union(H.map(([x, y]) => cylZ(P.holeD / 2, P.holeD / 2, -1, P.lugZ + 1, x, y, 48))), 'Mounting holes ×4',
    [`Ø${P.holeD} through (M; M8 bolts)`, ...H.map(([x, y]) => `X ${x}, Y ${y}`)], 'M');
  B.sub(box(54, 60, -14, 15, 7, 20), 'Side pocket (+X)', ['Cored recess Z 7 → 20, Y −14 → 15 (M, left view)'], 'M');
  parts.push(B);

  // =====================================================================
  // 2. PULLEY (S4006709 / 38.202.01)
  // =====================================================================
  log('pulley');
  const Q = new Part(wasm, 'Q', 'Pulley – water pump', { item: 2, ref: 'S4006709', drg: '38.202.01', material: 'Steel / cast iron (not stated)', density: 7.85 });
  const z0 = P.pulleyRearZ, Ro = P.pulleyOD / 2, gc = P.grooveZ, gb = P.grooveBottomR, hf = P.grooveFlat / 2;
  const wallDZ = (Ro - gb) * Math.tan(19 * D2R); // 38° included V
  const prof = [
    [33, z0], [Ro - 0.5, z0], [Ro, z0 + 0.5], [Ro, gc - hf - wallDZ - 0.0], [gb, gc - hf], [gb, gc + hf], [Ro, gc + hf + wallDZ],
    [Ro, 76.4 - 0.5], [Ro - 0.5, 76.4], [44.6, 76.4], [44.6, 78], [P.hubR0, 78], [P.hubR1, P.hubFaceZ],
    [0, P.hubFaceZ], [0, 101.5], [23, 101.5], [26, 98.5], [26, 84], [31, 79], [31, 62],
  ];
  Q.add(rev(prof, 192), 'Pulley body (V-groove + hub)', [
    `Groove centre ${P.grooveZ} ±0.2 from body rear face (D)`, `Hub front face ${P.hubFaceZ} from body rear face (D)`,
    `OD Ø${P.pulleyOD} (M)`, `V-groove 38° incl., bottom Ø${2 * gb} (M)`, `Hub Ø${2 * P.hubR0} → Ø${2 * P.hubR1} (M)`,
    'Rev 2: wall thickness at V-groove increased → 6.5 under groove (M)'], 'D');
  const pz = P.hubFaceZ, pr = P.pilotD / 2;
  Q.add(rev([[0, pz - 0.2], [pr, pz - 0.2], [pr, pz + P.pilotL - 0.4], [pr - 0.4, pz + P.pilotL], [0, pz + P.pilotL]], 192), 'Fan pilot collar',
    [`Ø40.97 / Ø40.92 (D)`, `Length ${P.pilotL} (D)`], 'D');
  Q.add(rev([[0, pz + P.pilotL - 0.1], [15.2, pz + P.pilotL - 0.1], [15.2, pz + P.pilotL + 1.5], [P.noseD / 2, pz + P.pilotL + 1.5], [P.noseD / 2, 126.8], [13.9, P.noseEndZ], [0, P.noseEndZ]], 128), 'Nose',
    [`Ø${P.noseD} (M), Z ${(P.hubFaceZ + P.pilotL + 1.5).toFixed(1)} → 126.8, chamfer to Ø27.8 at Z ${P.noseEndZ} (M)`], 'M');
  const tapHoles = [0, 90, 180, 270].map((a) => {
    const x = (P.tapPCD / 2) * Math.cos(a * D2R), y = (P.tapPCD / 2) * Math.sin(a * D2R);
    const tipL = (P.tapDrill / 2) / Math.tan(59 * D2R);
    return Manifold.union([
      cylZ(P.tapDrill / 2, P.tapDrill / 2, P.hubFaceZ - P.tapDrillDepth, P.hubFaceZ + 1, x, y, 32),
      cylZ(0.01, P.tapDrill / 2, P.hubFaceZ - P.tapDrillDepth - tipL, P.hubFaceZ - P.tapDrillDepth, x, y, 32),
      cylZ(P.tapDrill / 2, P.tapDrill / 2 + 0.6, P.hubFaceZ - 0.6, P.hubFaceZ + 0.01, x, y, 32),
    ]);
  });
  Q.sub(Manifold.union(tapHoles), 'Tapped holes ×4 (fan mounting)', [
    `4 holes drill Ø${P.tapDrill} × ${P.tapDrillDepth} deep (D)`, `Tap ${P.tapThread} × ${P.tapDepth} deep (D)`, `PCD ${P.tapPCD} ±0.2 (D)`, 'At 0°/90°/180°/270° (on X & Y axes, front view)'], 'D');
  Q.sub(cylZ(P.shaftD / 2, P.shaftD / 2, 101, 131, 0, 0, 64), 'Shaft bore (press fit)',
    [`Ø${P.shaftD} (M – front view bore circle Ø16.8)`, 'Pressed on to S.T.D. 241 (note 5)'], 'M');
  parts.push(Q);

  // =====================================================================
  // 3. SHAFT BEARING 32346 (38.002.02) — bought-out
  // =====================================================================
  log('bearing');
  const S = new Part(wasm, 'S', 'Shaft bearing – W.P. (32346)', { item: 3, ref: '32346', drg: '38.002.02', material: 'Bearing steel (bought-out)', density: 7.8 });
  const sr = P.shaftD / 2;
  S.add(rev([[0, P.shaftZ0], [sr - 0.6, P.shaftZ0], [sr, P.shaftZ0 + 0.6], [sr, P.shaftZ1 - 0.6], [sr - 0.6, P.shaftZ1], [0, P.shaftZ1]], 64), 'Shaft',
    [`Ø${P.shaftD} (M)`, `Length ${(P.shaftZ1 - P.shaftZ0).toFixed(1)} (M, exploded view)`, `Z ${P.shaftZ0} → ${P.shaftZ1}`], 'M');
  const br = P.brgOD / 2;
  S.add(rev([[sr - 0.5, P.brgZ0], [br - 2.5, P.brgZ0], [br - 2.5, P.brgZ0 + 1], [br - 0.5, P.brgZ0 + 1], [br, P.brgZ0 + 1.5], [br, P.brgZ1 - 0.5], [br - 0.5, P.brgZ1], [sr - 0.5, P.brgZ1]], 96), 'Bearing outer race',
    [`OD Ø${P.brgOD} (M), length ${P.brgZ1 - P.brgZ0} (M)`, `Pressed in body boss, flush at Z ${P.brgZ1}`, 'Double-row ball, integral shaft (WIB type)'], 'M');
  parts.push(S);

  // =====================================================================
  // 4. IMPELLER (37447194(N) / 38.002.01(N))
  // =====================================================================
  log('impeller');
  const I = new Part(wasm, 'I', 'Impeller – water pump', { item: 4, ref: '37447194(N)', drg: '38.002.01(N)', material: 'Cast iron / sintered (not stated)', density: 7.2 });
  const iz0 = P.impBackZ, iz1 = P.impFrontZ, ir = P.impOD / 2;
  I.add(cylZ(ir, ir, iz0, iz0 + 3), 'Back plate', [`Ø${P.impOD} × 3 (M)`, `Back face Z ${iz0}`], 'M');
  I.add(cylZ(P.impHubD / 2, P.impHubD / 2, iz0, iz1), 'Hub', [`Ø${P.impHubD} (M)`, `Front (seal counter-face) Z ${iz1} = seal seat − ${P.sealWorkLen} (D, note 6)`], 'D');
  const vanes = [];
  for (let k = 0; k < 6; k++) { // backward-curved vanes (rotation clockwise seen from +Z)
    const pts = []; const n = 14;
    const ang = (r) => k * 60 + 35 * ((r - P.impHubD / 2 + 1) / (ir - P.impHubD / 2 + 1)) ** 1.2;
    for (let i = 0; i <= n; i++) { const r = P.impHubD / 2 - 1 + ((ir - 0.5 - P.impHubD / 2 + 1) * i) / n; const a = (ang(r) * D2R); const ht = 1.5 / r; pts.push([r * Math.cos(a + ht), r * Math.sin(a + ht)]); }
    for (let i = n; i >= 0; i--) { const r = P.impHubD / 2 - 1 + ((ir - 0.5 - P.impHubD / 2 + 1) * i) / n; const a = (ang(r) * D2R); const ht = 1.5 / r; pts.push([r * Math.cos(a - ht), r * Math.sin(a - ht)]); }
    vanes.push(Manifold.extrude(new CrossSection([pts.reverse()]), iz1 - 0.2 - (iz0 + 2.9)).translate([0, 0, iz0 + 2.9]));
  }
  I.add(Manifold.union(vanes), 'Vanes ×6', ['3 mm thick, backward curved, face +Z toward eye (M/interpreted, exploded view)', `Tip clearance 0.2 to body wall Z 17`], 'M');
  I.sub(cylZ(sr, sr, iz0 - 1, iz1 + 1, 0, 0, 64), 'Bore (press fit on shaft)', [`Ø${P.shaftD} (M)`], 'M');
  parts.push(I);

  // =====================================================================
  // 5. SEAL KACO (DE006975 / 38.017.27) — bought-out
  // =====================================================================
  log('seal');
  const W = new Part(wasm, 'W', 'Seal – W.P. (KACO)', { item: 5, ref: 'DE006975', drg: '38.017.27', material: 'Cartridge: steel case, carbon/ceramic faces', density: 5 });
  const sz = P.sealSeatZ;
  W.add(rev([[sr + 0.6, sz], [P.sealBoreD / 2, sz], [P.sealBoreD / 2, 38.2], [sr + 0.6, 38.2]], 96), 'Seal case (pressed in body)',
    [`OD Ø${P.sealBoreD} press fit (M)`, `Seated Z ${sz} → 38.2`], 'M');
  W.add(rev([[sr + 0.6, sz - 0.8], [17.5, sz - 0.8], [17.5, sz + 0.01], [sr + 0.6, sz + 0.01]], 96), 'Seal flange', ['Ø35 (M)'], 'M');
  W.add(rev([[sr + 0.4, P.impFrontZ], [12, P.impFrontZ], [12, P.impFrontZ + 2.7], [13, P.impFrontZ + 2.7], [13, P.impFrontZ + 5.2], [14, P.impFrontZ + 5.2], [14, sz - 0.79], [sr + 0.4, sz - 0.79]], 96),
    'Rotating face & bellows', [`Working length ${P.sealWorkLen} ±0.2 (D, note 6)`, `Running face on impeller hub at Z ${P.impFrontZ}`, 'Rev 1: was 12.21/12.06'], 'D');
  parts.push(W);

  // ---------- output ----------
  log('mesh');
  return parts.map((pt) => {
    const m = pt.acc; const mm = m.getMesh();
    const vp = mm.vertProperties, tv = mm.triVerts, np = mm.numProp;
    const byF = new Map();
    for (let r = 0; r < mm.runOriginalID.length; r++) {
      const f = pt.idMap.get(mm.runOriginalID[r]); if (!f) continue;
      if (!byF.has(f)) byF.set(f, []); byF.get(f).push([mm.runIndex[r], mm.runIndex[r + 1]]);
    }
    const pos = []; const groups = [];
    for (const [f, runs] of byF) {
      const start = pos.length / 3;
      for (const [a, b] of runs) for (let i = a; i < b; i++) { const v = tv[i]; pos.push(vp[v * np], vp[v * np + 1], vp[v * np + 2]); }
      groups.push({ start, count: pos.length / 3 - start, f: f.id });
    }
    let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g = toCreasedNormals(g, 30 * D2R);
    const bb = m.boundingBox();
    return {
      key: pt.key, name: pt.name, info: pt.info, features: pt.feats, groups, geometry: g, manifold: m,
      volume: m.volume(), genus: m.genus(), status: m.status(), tris: m.numTri(), shells: m.decompose().length,
      bbox: [Array.from(bb.min), Array.from(bb.max)],
    };
  });
}
