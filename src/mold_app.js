// Viewer for the printed-sand moulds of 38.018.40 (body + impeller).
// Data: public/mold/index.json + per-piece meshes (*.stl.pk, lossless packed STL; see src/pack.js),
// written by tools/mold/export_web.py + tools/pack_assets.mjs.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { fetchPacked } from './pack.js';

const $ = (s) => document.querySelector(s);
const view = $('#view');

// ---------------------------------------------------------------- renderer / scene
const renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.localClippingEnabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
view.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0f1216);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const sun = new THREE.DirectionalLight(0xffffff, 1.2);
sun.position.set(300, -400, 600);
scene.add(sun, new THREE.AmbientLight(0xffffff, 0.25));

const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 1, 10000);
camera.up.set(0, 0, 1);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

const axes = new THREE.AxesHelper(80);
axes.visible = false;
scene.add(axes);

// section plane (keeps the side where normal·p + c >= 0)
const clip = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let clipOn = true;

// parting plane helper
const partPlane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
  new THREE.MeshBasicMaterial({ color: 0x4fb3ff, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }));
const partEdge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(1, 1)), new THREE.LineBasicMaterial({ color: 0x4fb3ff }));
partPlane.add(partEdge);
partPlane.renderOrder = 1000;
scene.add(partPlane);

// ---------------------------------------------------------------- state
// packed STL -> flat-shaded geometry (same vertices as the STL; face normals recomputed)
async function loadMesh(file) {
  const { positions } = await fetchPacked(`/mold/${file}.pk`);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.computeVertexNormals();
  return g;
}
let loadSeq = 0;
let afterReady = Promise.resolve();
let index = null;
let current = null;         // 'body' | 'impeller'
let pieces = [];            // {item, group, mesh, edges, cap, back, front, visible}
let root = new THREE.Group();
scene.add(root);
let bbox = new THREE.Box3();
let sandOpacity = 0.35;
let lift = 0;
let showEdges = true;

const ROLE_ORDER = { metal: 0, core: 1, filter: 2, sand: 3, after: 4 };

function clipPlanes() { return clipOn ? [clip] : []; }

function disposePieces() {
  for (const p of pieces) {
    p.group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });
    scene.remove(p.cap);
    p.cap.geometry.dispose(); p.cap.material.dispose();
  }
  root.clear();
  pieces = [];
}

function makePiece(item, geom, order) {
  const color = new THREE.Color().setRGB(...item.color, THREE.SRGBColorSpace);
  const isSand = item.role === 'sand';
  const group = new THREE.Group();

  const mat = new THREE.MeshStandardMaterial({
    color, roughness: isSand ? 0.95 : 0.55, metalness: item.role === 'metal' ? 0.25 : 0,
    side: THREE.DoubleSide, clippingPlanes: clipPlanes(),
    transparent: isSand, opacity: isSand ? sandOpacity : 1, depthWrite: !isSand,
  });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.renderOrder = 100 + order;
  mesh.userData.piece = item;
  group.add(mesh);

  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geom, 28),
    new THREE.LineBasicMaterial({ color: isSand ? 0x6b5a3a : 0x1a1a1a, transparent: isSand, opacity: isSand ? 0.5 : 1, clippingPlanes: clipPlanes() }));
  edges.renderOrder = 101 + order;
  edges.visible = showEdges;
  group.add(edges);

  // stencil caps (three.js clipping-stencil technique): count back/front faces behind the
  // plane; where the count is non-zero the plane lies inside this solid -> draw the cap.
  const base = { depthWrite: false, depthTest: false, colorWrite: false, stencilWrite: true,
    stencilFunc: THREE.AlwaysStencilFunc, clippingPlanes: clipPlanes() };
  const back = new THREE.Mesh(geom, new THREE.MeshBasicMaterial({ ...base, side: THREE.BackSide,
    stencilFail: THREE.IncrementWrapStencilOp, stencilZFail: THREE.IncrementWrapStencilOp, stencilZPass: THREE.IncrementWrapStencilOp }));
  const front = new THREE.Mesh(geom, new THREE.MeshBasicMaterial({ ...base, side: THREE.FrontSide,
    stencilFail: THREE.DecrementWrapStencilOp, stencilZFail: THREE.DecrementWrapStencilOp, stencilZPass: THREE.DecrementWrapStencilOp }));
  back.renderOrder = front.renderOrder = order * 2 + 1;
  group.add(back, front);

  const cap = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.MeshBasicMaterial({
    color: color.clone().multiplyScalar(isSand ? 0.9 : 1), toneMapped: false,
    stencilWrite: true, stencilRef: 0, stencilFunc: THREE.NotEqualStencilFunc,
    stencilFail: THREE.ReplaceStencilOp, stencilZFail: THREE.ReplaceStencilOp, stencilZPass: THREE.ReplaceStencilOp,
    polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
  }));
  cap.renderOrder = order * 2 + 2;
  cap.onAfterRender = (r) => r.clearStencil();
  scene.add(cap);

  root.add(group);
  return { item, group, mesh, edges, cap, back, front, visible: true };
}

async function load(part) {
  $('#loading').style.display = 'grid';
  disposePieces();
  current = part;
  frameBox = null;
  document.querySelectorAll('[data-proc]').forEach((x) => x.classList.toggle('on', x.dataset.proc === 'mould'));
  const seq = ++loadSeq;
  const items = [...index[part].items].sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role]);
  // mould + metal first (what is on screen); the post-casting parts ('after', hidden until a
  // process step is picked) and the simulation voxels stream in afterwards in the background.
  const first = items.filter((it) => it.role !== 'after'), later = items.filter((it) => it.role === 'after');
  const [geoms, metaOk] = await Promise.all([Promise.all(first.map((it) => loadMesh(it.file))), simLoadMeta(part)]);
  if (seq !== loadSeq) return;
  bbox = new THREE.Box3();
  first.forEach((it, i) => {
    const g = geoms[i];
    g.computeBoundingBox();
    if (it.role === 'sand') bbox.union(g.boundingBox);
    pieces.push(makePiece(it, g, i));
  });
  afterReady = Promise.all(later.map((it) => loadMesh(it.file))).then((gs) => {
    if (seq !== loadSeq) return;
    later.forEach((it, i) => { const p = makePiece(it, gs[i], first.length + i); pieces.push(p); setVisible(p, false); });
    buildPartsTable();
  });
  // parting plane
  const s = bbox.getSize(new THREE.Vector3());
  partPlane.scale.set(s.x * 1.08, s.y * 1.08, 1);
  partPlane.position.set((bbox.min.x + bbox.max.x) / 2, (bbox.min.y + bbox.max.y) / 2, 0);
  // section slider range
  updateSecRange();
  buildPartsTable();
  buildInfo();
  $('#secImg').src = `/mold/${part}_mould_sections.png`;
  applyLift(); updateCaps(); setView('iso');
  $('#loading').style.display = 'none';
  if (metaOk) simLoadPoints(part);
}

// ---------------------------------------------------------------- UI: pieces
function buildPartsTable() {
  const tb = $('#parts tbody');
  tb.innerHTML = '';
  for (const p of pieces) {
    const tr = document.createElement('tr');
    const c = '#' + new THREE.Color().setRGB(...p.item.color, THREE.SRGBColorSpace).getHexString();
    tr.innerHTML = `<td><span class="sw" style="background:${c}"></span>${p.item.label}</td><td class="n">${p.item.volume_cm3.toFixed(1)}</td>`;
    tr.onclick = () => { setVisible(p, !p.visible); };
    p.row = tr;
    tb.appendChild(tr);
  }
}
function setVisible(p, v) {
  p.visible = v;
  p.group.visible = v;
  p.cap.visible = v && clipOn;
  p.row?.classList.toggle('off', !v);
}
$('#showAll').onclick = () => pieces.forEach((p) => setVisible(p, true));
$('#onlyMetal').onclick = () => pieces.forEach((p) => setVisible(p, p.item.role === 'metal'));
$('#onlyMould').onclick = () => pieces.forEach((p) => setVisible(p, p.item.role !== 'metal'));

document.querySelectorAll('[data-part]').forEach((b) => b.onclick = () => {
  document.querySelectorAll('[data-part]').forEach((x) => x.classList.toggle('on', x === b));
  load(b.dataset.part);
});

// ---------------------------------------------------------------- UI: opacity / lift
$('#opac').oninput = (e) => {
  sandOpacity = +e.target.value;
  $('#opVal').textContent = Math.round(sandOpacity * 100) + '%';
  for (const p of pieces) if (p.item.role === 'sand') {
    p.mesh.material.opacity = sandOpacity;
    p.mesh.material.transparent = sandOpacity < 0.999;
    p.mesh.material.depthWrite = sandOpacity >= 0.999;
  }
};
function applyLift() {
  const h = bbox.isEmpty() ? 0 : (bbox.max.z - bbox.min.z) * 1.1 * lift;
  for (const p of pieces) if (p.item.name === 'cope') p.group.position.z = h;
  $('#liftVal').textContent = Math.round(h) + ' mm';
}
$('#lift').oninput = (e) => { lift = +e.target.value; applyLift(); };

// ---------------------------------------------------------------- UI: section
function updateSecRange() {
  const ax = $('#secAxis').value || 'y';
  const lo = bbox.min[ax], hi = bbox.max[ax];
  const r = $('#secPos');
  r.min = Math.floor(lo); r.max = Math.ceil(hi);
  if (+r.value < lo || +r.value > hi) r.value = 0;
}
function updateCaps() {
  const ax = $('#secAxis').value;
  clipOn = !!ax;
  const flip = $('#secFlip').classList.contains('on') ? -1 : 1;
  const pos = +$('#secPos').value;
  if (ax) {
    const n = new THREE.Vector3(ax === 'x' ? 1 : 0, ax === 'y' ? 1 : 0, ax === 'z' ? 1 : 0).multiplyScalar(flip);
    clip.normal.copy(n);
    clip.constant = -pos * flip;  // keeps coord >= pos (flip: <= pos)
  }
  $('#secVal').textContent = ax ? pos.toFixed(1) : '—';
  for (const p of pieces) {
    for (const o of [p.mesh, p.edges, p.back, p.front]) { o.material.clippingPlanes = clipPlanes(); o.material.needsUpdate = true; }
    p.back.visible = p.front.visible = clipOn;
    p.cap.visible = clipOn && p.visible;
    if (clipOn) {
      clip.coplanarPoint(p.cap.position);
      p.cap.lookAt(p.cap.position.clone().sub(clip.normal));
    }
  }
}
$('#secAxis').onchange = () => { updateSecRange(); updateCaps(); };
$('#secPos').oninput = updateCaps;
$('#secFlip').onclick = (e) => { e.target.classList.toggle('on'); updateCaps(); };

// ---------------------------------------------------------------- UI: view
let frameBox = null;   // when set, views frame this box instead of the mould block
function setView(v) {
  const B = frameBox || bbox;
  const c = B.getCenter(new THREE.Vector3());
  const r = B.getSize(new THREE.Vector3()).length() * (frameBox ? 2.2 : 1.7);
  const d = { iso: [0.55, -0.75, 0.55], top: [0, -0.0001, 1], front: [0, -1, 0.0001], side: [1, 0, 0.0001] }[v];
  camera.position.copy(c).add(new THREE.Vector3(...d).normalize().multiplyScalar(r));
  controls.target.copy(c);
  controls.update();
}
document.querySelectorAll('[data-view]').forEach((b) => b.onclick = () => setView(b.dataset.view));
$('#edges').onclick = (e) => { showEdges = !showEdges; e.target.classList.toggle('on', showEdges); pieces.forEach((p) => p.edges.visible = showEdges); };
$('#axes').onclick = (e) => { axes.visible = !axes.visible; e.target.classList.toggle('on', axes.visible); };
$('#plane').onclick = (e) => { partPlane.visible = !partPlane.visible; e.target.classList.toggle('on', partPlane.visible); };

// ---------------------------------------------------------------- hover
const ray = new THREE.Raycaster();
const tip = $('#tip');
renderer.domElement.addEventListener('pointermove', (ev) => {
  const m = new THREE.Vector2((ev.clientX / innerWidth) * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(m, camera);
  const hits = ray.intersectObjects(pieces.filter((p) => p.visible).map((p) => p.mesh), false)
    .filter((h) => !clipOn || clip.distanceToPoint(h.point) >= 0);
  if (!hits.length) { tip.style.display = 'none'; return; }
  const h = hits[0], it = h.object.userData.piece, q = h.point.clone().sub(h.object.parent.position);
  tip.innerHTML = `<b>${it.label}</b><br/><span class="note">X′ ${q.x.toFixed(1)} · Y′ ${q.y.toFixed(1)} · Z′ ${q.z.toFixed(1)} mm</span>`;
  tip.style.display = 'block';
  tip.style.left = ev.clientX + 14 + 'px';
  tip.style.top = ev.clientY + 14 + 'px';
});

// ---------------------------------------------------------------- info panel
const f1 = (x) => (x == null ? '—' : (+x).toFixed(1));
const RISKS = {
  body: [
    'Hub / bearing-boss hot spot: the simulation found an isolated pocket (27.6 cm³). Fixed by the chill insert in the drag.',
    'Residual small shrink risk where the bypass and inlet passages meet the hub (worst-case ≤ Ø6.5 mm): X-ray / section the first article.',
    'Walls ≈ 3 mm at the eye wall, inlet chamber and bypass pipe. Check against drg 38.014.01B.',
    'Pipe-to-body junctions are left sharp (the OpenCascade fillet fails there).',
    'Cope lift: put ≥ 22 N (≈ 2.5 kg) of weight or a clamp on the cope.',
    'Material assumed EN-GJL-200. SG iron needs a re-run.',
  ],
  impeller: [
    'Vanes ≈ 2.0–2.8 mm: the simulation fills them with metal ≥ 1363 °C (188 °C above liquidus) when poured at 1400 °C in 1.1 s. Do not pour colder.',
    'Vane thickness is not given on the assembly drawing. Confirm on drg 38.002.01(N).',
    'Some vane-root fillets are partial (OpenCascade refused them).',
  ],
};
function buildInfo() {
  const r = index[current].report, g = r.gating, ck = r.checks, vb = ck.volume_balance;
  const inter = Object.values(ck.interference).every((v) => v === 0);
  const valid = Object.values(r.pieces).every((p) => p.solids === 1 && p.valid);
  const gapOk = Math.abs(vb.residual_gaps_cm3 - vb.expected_total_cm3) < 0.1;
  const risers = r.risers.list.map((x) => `<tr><td>D${x.D} × H${x.H}</td><td>${x.type}</td><td class="n">M<sub>c</sub> ${f1(x.M_c)}</td></tr>`).join('');
  const ing = g.ingates ? `${g.ingates.n} × ${g.ingates.w} × ${g.ingates.h} mm` : 'through the riser (hot riser)';
  $('#info').innerHTML = `
    <h2 style="margin-top:0">${current === 'body' ? 'Body (item 1)' : 'Impeller (item 4)'}: checks</h2>
    <table>
      <tr><td>Every piece is 1 valid solid</td><td class="${valid ? 'ok' : 'warn'}">${valid ? '✓' : '✗'}</td></tr>
      <tr><td>Interferences (all pairs, including metal)</td><td class="${inter ? 'ok' : 'warn'}">${inter ? '0 ✓' : '✗'}</td></tr>
      <tr><td>Volume balance gaps vs expected</td><td class="${gapOk ? 'ok' : 'warn'}">${vb.residual_gaps_cm3} / ${vb.expected_total_cm3} cm³</td></tr>
      <tr><td>Finished − casting (stock everywhere)</td><td class="ok">${r.casting.stock_check_finished_minus_cast_mm3} mm³ ✓</td></tr>
      <tr><td>Mould block</td><td>${ck.block_mm.map((v) => Math.round(v)).join(' × ')} mm</td></tr>
    </table>
    <h2>Pour</h2>
    <table>
      <tr><td>Casting / poured mass</td><td class="n">${r.casting.mass_kg.toFixed(2)} / ${(g.W_estimate_kg).toFixed(2)} kg</td></tr>
      <tr><td>Pour time</td><td class="n">${g.pour_time_s} s</td></tr>
      <tr><td>Choke</td><td class="n">Ø${f1(g.d_choke)} (${f1(g.A_choke)} mm²)</td></tr>
      <tr><td>H<sub>eff</sub></td><td class="n">${g.H_eff_mm} mm</td></tr>
      <tr><td>Sprue top / length</td><td class="n">Ø${f1(g.d_sprue_top)} / ${f1(g.sprue_len)} mm</td></tr>
      <tr><td>Runner</td><td class="n">${g.runner.w} × ${f1(g.runner.h)} mm</td></tr>
      <tr><td>Ingates</td><td class="n">${ing}</td></tr>
      ${g.ratio ? `<tr><td>Gating ratio</td><td class="n">${g.ratio}</td></tr>` : ''}
      ${g.v_ingate_m_s ? `<tr><td>Ingate velocity</td><td class="n">${g.v_ingate_m_s} m/s</td></tr>` : ''}
      ${g.filter ? `<tr><td>Filter</td><td class="n">${g.filter.w}×${g.filter.h}×${g.filter.t} ${g.filter.type}</td></tr>` : ''}
      ${r.cope_lift ? `<tr><td>Cope clamp</td><td class="n">≥ ${r.cope_lift.clamp_N_recommended} N</td></tr>` : ''}
    </table>
    <h2>Risers (${f1(r.risers.V_risers_cm3)} cm³ vs ${f1(r.risers.V_required_cm3)} cm³ needed)</h2>
    <table>${risers}</table>
    <h2>Open points</h2>
    <ul class="risk">${RISKS[current].map((s) => `<li class="warn">${s}</li>`).join('')}</ul>
    <div class="note">Full record: notes/38.018.40-mold/NOTES.md · sign-off: FOUNDRY_SIGNOFF.md</div>`;
}

$('#secImg').onclick = () => { $('#zoom img').src = $('#secImg').src; $('#zoom').style.display = 'block'; };
$('#zoom').onclick = () => { $('#zoom').style.display = 'none'; };

// ---------------------------------------------------------------- loop
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
renderer.setAnimationLoop(() => { controls.update(); simTick(); renderer.render(scene, camera); });


// ================================================================ pour simulation playback
// Data from tools/mold/pour_sim.py: per metal voxel fill time, time at liquidus / solidus,
// metal temperature on arrival, Niyama, flags. Drawn as voxel-sized points.
const SIM = { data: {}, points: null, on: false, playing: false, t: 0, part: null };
const simMat = new THREE.ShaderMaterial({
  uniforms: {
    uT: { value: 0 }, uMode: { value: 0 }, uTpour: { value: 1400 }, uTmax: { value: 100 },
    uPx: { value: 1 }, uPitch: { value: 1 }, uClip: { value: new THREE.Vector4() }, uClipOn: { value: 0 },
    uGating: { value: 1 }, uLift: { value: 0 },
  },
  vertexShader: `
    attribute float aFill; attribute float aLiq; attribute float aSol; attribute float aTf; attribute float aNy; attribute float aFlag;
    uniform float uT, uMode, uTpour, uTmax, uPx, uPitch, uGating;
    varying vec3 vCol; varying float vHide; varying vec3 vW;
    vec3 ramp(float x) {            // blue -> cyan -> green -> yellow -> red
      x = clamp(x, 0.0, 1.0);
      vec3 a = vec3(0.18,0.30,0.85), b = vec3(0.10,0.75,0.85), c = vec3(0.35,0.80,0.30), d = vec3(0.98,0.85,0.20), e = vec3(0.90,0.20,0.12);
      if (x < 0.25) return mix(a,b,x/0.25); if (x < 0.5) return mix(b,c,(x-0.25)/0.25);
      if (x < 0.75) return mix(c,d,(x-0.5)/0.25); return mix(d,e,(x-0.75)/0.25);
    }
    vec3 heat(float T) {            // incandescent colour by temperature
      float x = clamp((T - 1140.0) / (uTpour - 1140.0), 0.0, 1.0);
      return mix(vec3(0.75,0.12,0.04), mix(vec3(1.0,0.50,0.08), vec3(1.0,0.95,0.70), x), smoothstep(0.0, 0.25, x));
    }
    void main() {
      float flag = aFlag; bool isCast = mod(flag, 2.0) > 0.5; bool pocket = mod(floor(flag/8.0), 2.0) > 0.5; bool pocketC = mod(floor(flag/16.0), 2.0) > 0.5;
      vHide = 0.0;
      if (!isCast && uGating < 0.5) vHide = 1.0;
      if (uMode < 0.5) {                                   // animation
        if (uT < aFill) vHide = 1.0;
        if (uT < aLiq) {
          float f = clamp((uT - aFill) / max(aLiq - aFill, 1e-3), 0.0, 1.0);
          vCol = heat(mix(aTf, 1175.0, f));
        } else if (uT < aSol) {
          float fs = clamp((uT - aLiq) / max(aSol - aLiq, 1e-3), 0.0, 1.0);
          vCol = mix(vec3(1.0,0.45,0.06), vec3(0.45,0.07,0.05), fs);
        } else {
          float age = clamp((uT - aSol) / max(uTmax * 0.4, 1.0), 0.0, 1.0);
          vCol = mix(vec3(0.40,0.12,0.08), vec3(0.36,0.38,0.42), age);
        }
      } else if (uMode < 1.5) {                            // freeze-time map
        vCol = ramp(aSol / uTmax);
      } else if (uMode < 2.5) {                            // temperature on arrival
        vCol = ramp((aTf - 1140.0) / (uTpour - 1140.0));
      } else {                                             // risk
        vCol = vec3(0.42, 0.44, 0.48);
        if (pocketC) vCol = vec3(0.95, 0.65, 0.20);
        if (pocket) vCol = vec3(1.0, 0.10, 0.10);
        // thin out the sound metal (every 3rd cell in each direction) so the pockets inside show through
        if (!pocket && !pocketC) {
          vec3 g = floor(position / uPitch + 0.5);
          if (mod(g.x, 3.0) > 0.5 || mod(g.y, 3.0) > 0.5 || mod(g.z, 3.0) > 0.5) vHide = 1.0;
        }
      }
      vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
      vec4 mv = viewMatrix * w;
      gl_Position = projectionMatrix * mv;
      gl_PointSize = max(2.0, uPx * uPitch * 1.9 / -mv.z);
    }`,
  fragmentShader: `
    uniform vec4 uClip; uniform float uClipOn;
    varying vec3 vCol; varying float vHide; varying vec3 vW;
    void main() {
      if (vHide > 0.5) discard;
      if (uClipOn > 0.5 && dot(uClip.xyz, vW) + uClip.w < 0.0) discard;
      vec2 q = gl_PointCoord - 0.5; float e = 1.0 - 0.35 * dot(q, q) * 4.0;
      gl_FragColor = vec4(vCol * e, 1.0);
    }`,
});

// sim summary (small JSON: verdict panel) is loaded with the mould; the voxel data (packed .bin)
// follows in the background and the Show / Play buttons wait for it.
async function simLoadMeta(part) {
  SIM.part = part;
  if (SIM.points) { scene.remove(SIM.points); SIM.points.geometry.dispose(); SIM.points = null; }
  let meta = SIM.data[part];
  if (!meta) {
    try { meta = await (await fetch(`/mold/sim/${part}.json`)).json(); SIM.data[part] = meta; }
    catch (e) { $('#simBox').style.display = 'none'; $('#simInfo').innerHTML = ''; return false; }
  }
  $('#simBox').style.display = '';
  simMat.uniforms.uTpour.value = meta.T_pour_C;
  simMat.uniforms.uTmax.value = meta.solidification.casting_t_solid_max_s;
  simMat.uniforms.uPitch.value = meta.pitch_mm;
  SIM.tEnd = Math.max(meta.solidification.casting_t_solid_max_s, ...meta.solidification.risers.map((r) => r.t_solid_s || 0)) * 1.05;
  SIM.t = 0; SIM.playing = false; $('#simPlay').textContent = '▶ Play'; setSimT(0);
  buildSimInfo(meta);
  simButtons(false);
  return true;
}
function simButtons(ready) {
  $('#simBtn').disabled = $('#simPlay').disabled = !ready;
  if (!ready) $('#simBtn').textContent = 'Loading simulation…';
}
async function simLoadPoints(part) {
  const meta = SIM.data[part];
  meta.bufP ??= fetchPacked(`/mold/${meta.web.file}.pk`);
  let buf;
  try { buf = await meta.bufP; } catch (e) { meta.bufP = null; $('#simBtn').textContent = 'Simulation data failed to load'; return; }
  if (SIM.part !== part || SIM.points) return;
  const n = meta.web.n, q = meta.web.t_quant_s, P = meta.pitch_mm, o = meta.origin;
  let off = 0;
  const ijk = new Uint16Array(buf, off, n * 3); off += n * 6;
  const fill = new Uint16Array(buf, off, n); off += n * 2;
  const liq = new Uint16Array(buf, off, n); off += n * 2;
  const sol = new Uint16Array(buf, off, n); off += n * 2;
  const tf = new Uint16Array(buf, off, n); off += n * 2;
  const ny = new Uint8Array(buf, off, n); off += n;
  const fl = new Uint8Array(buf, off, n);
  const pos = new Float32Array(n * 3), aF = new Float32Array(n), aL = new Float32Array(n), aS = new Float32Array(n),
    aT = new Float32Array(n), aN = new Float32Array(n), aG = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    pos[3 * i] = o[0] + ijk[3 * i] * P; pos[3 * i + 1] = o[1] + ijk[3 * i + 1] * P; pos[3 * i + 2] = o[2] + ijk[3 * i + 2] * P;
    aF[i] = fill[i] / 1000; aL[i] = liq[i] * q; aS[i] = sol[i] * q; aT[i] = tf[i]; aN[i] = ny[i] / 10; aG[i] = fl[i];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  [['aFill', aF], ['aLiq', aL], ['aSol', aS], ['aTf', aT], ['aNy', aN], ['aFlag', aG]].forEach(([k, a]) => g.setAttribute(k, new THREE.BufferAttribute(a, 1)));
  SIM.points = new THREE.Points(g, simMat);
  SIM.points.renderOrder = 50;
  SIM.points.visible = SIM.on;
  scene.add(SIM.points);
  simButtons(true);
  applySimVisibility();
}

// slider: first 35 % covers the pour, the rest the solidification
function sliderToT(v) {
  const m = SIM.data[SIM.part]; if (!m) return 0;
  const tp = m.t_pour_s; v /= 1000;
  return v < 0.35 ? (v / 0.35) * tp : tp + ((v - 0.35) / 0.65) ** 1.6 * (SIM.tEnd - tp);
}
function tToSlider(t) {
  const m = SIM.data[SIM.part]; if (!m) return 0;
  const tp = m.t_pour_s;
  return 1000 * (t <= tp ? 0.35 * t / tp : 0.35 + 0.65 * ((t - tp) / (SIM.tEnd - tp)) ** (1 / 1.6));
}
function setSimT(t) {
  SIM.t = t;
  simMat.uniforms.uT.value = t;
  $('#simT').value = tToSlider(t);
  const m = SIM.data[SIM.part];
  const phase = !m ? '' : t <= m.t_pour_s ? 'pouring' : 'solidifying';
  $('#simTval').textContent = (t < 10 ? t.toFixed(2) : t.toFixed(0)) + ' s ' + phase;
}
$('#simT').oninput = (e) => { SIM.playing = false; $('#simPlay').textContent = '▶ Play'; setSimT(sliderToT(+e.target.value)); };
$('#simPlay').onclick = () => {
  if (!SIM.on) $('#simBtn').click();
  SIM.playing = !SIM.playing;
  if (SIM.playing && SIM.t >= SIM.tEnd * 0.999) setSimT(0);
  $('#simMode').value = 'anim'; simMat.uniforms.uMode.value = 0; simLegend();
  $('#simPlay').textContent = SIM.playing ? '❚❚ Pause' : '▶ Play';
  SIM.last = performance.now();
};
$('#simBtn').onclick = () => { SIM.on = !SIM.on; applySimVisibility(); };
$('#simMode').onchange = (e) => { simMat.uniforms.uMode.value = { anim: 0, freeze: 1, tfill: 2, risk: 3 }[e.target.value]; simLegend(); };
$('#simGating').onclick = (e) => { e.target.classList.toggle('on'); simMat.uniforms.uGating.value = e.target.classList.contains('on') ? 1 : 0; };

function applySimVisibility() {
  $('#simBtn').classList.toggle('on', SIM.on);
  $('#simBtn').textContent = SIM.on ? 'Hide simulation' : 'Show simulation';
  if (SIM.points) SIM.points.visible = SIM.on;
  for (const p of pieces) if (p.item.role === 'metal') setVisible(p, !SIM.on);
  if (SIM.on) for (const p of pieces) if (p.item.role === 'after') setVisible(p, false);
  simLegend();
}

function simTick() {
  if (!SIM.points) return;
  const now = performance.now();
  if (SIM.playing) {
    const m = SIM.data[SIM.part];
    const dtw = (now - (SIM.last || now)) / 1000;
    // real time ×0.5 during the pour (it only lasts 1–4 s); ~20 s of playback for solidification
    const rate = SIM.t < m.t_pour_s ? 0.5 : (SIM.tEnd - m.t_pour_s) / 20;
    let t = SIM.t + dtw * rate;
    if (t >= SIM.tEnd) { t = SIM.tEnd; SIM.playing = false; $('#simPlay').textContent = '▶ Play'; }
    setSimT(t);
  }
  SIM.last = now;
  simMat.uniforms.uPx.value = renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / renderer.getPixelRatio() * renderer.getPixelRatio();
  simMat.uniforms.uClipOn.value = clipOn ? 1 : 0;
  simMat.uniforms.uClip.value.set(clip.normal.x, clip.normal.y, clip.normal.z, clip.constant);
}

function simLegend() {
  const m = SIM.data[SIM.part]; if (!m) return;
  const mode = $('#simMode').value;
  const grad = 'linear-gradient(90deg,#2e4dd9,#1abfd9,#59cc4d,#fad933,#e6331f)';
  const bar = (l, r) => `<div style="height:9px;border-radius:4px;background:${grad};margin:4px 0 2px"></div><div class="row" style="justify-content:space-between;margin:0"><span>${l}</span><span>${r}</span></div>`;
  $('#simLegend').innerHTML = !SIM.on ? '' : {
    anim: `<span class="sw" style="background:#fff2b3"></span>liquid, hot <span class="sw" style="background:#ff8014"></span>at liquidus <span class="sw" style="background:#73120d"></span>mushy → solid <span class="sw" style="background:#5c6169"></span>solid.<br/>Empty = metal has not arrived yet.`,
    freeze: `Time to become fully solid. Risers and sprue should be last (red), feeding the casting.` + bar('0 s', m.solidification.casting_t_solid_max_s.toFixed(0) + ' s'),
    tfill: `Metal temperature when it reached each point. Blue = near solidus (misrun / cold-lap risk).` + bar('1140 °C', m.T_pour_C + ' °C'),
    risk: `<span class="sw" style="background:#ff1a1a"></span>cut off from feeding before the eutectic (grey-iron shrinkage risk)<br/><span class="sw" style="background:#f2a633"></span>cut off later, during the eutectic: graphite expansion self-feeds it (shown for a conservative view)<br/><span class="sw" style="background:#6b7079"></span>fed until solid.`,
  }[mode];
}

function buildSimInfo(m) {
  const f = m.fill, s = m.solidification, ok = (b) => b === null ? '<td class="note">info</td>' : `<td class="${b ? 'ok' : 'warn'}">${b ? '✓' : '!'}</td>`;
  const rmax = Math.max(...s.risers.map((r) => r.t_solid_s || 0));
  // worst-case void = 3 % of the isolated liquid (no credit for grey-iron graphite expansion)
  const VSIG = 33.5;   // mm3 = sphere Ø4 mm
  const PG = m.pockets_grey_iron || m.pockets;
  const big = PG.filter((p) => p.shrink_mm3_no_graphite_credit >= VSIG);
  const small = PG.filter((p) => p.shrink_mm3_no_graphite_credit < VSIG && p.volume_in_casting_mm3 >= 8 * m.pitch_mm ** 3);
  const cons = m.pockets.filter((p) => p.volume_in_casting_mm3 >= 8 * m.pitch_mm ** 3);
  const dEq = (v) => (6 * v / Math.PI) ** (1 / 3);
  const rows = [
    ['Cavity fills completely', f.complete && m.cells.unreached_in_casting === 0, `${m.cells.unreached_in_casting} unfilled cells`],
    ['No misrun: metal arrives liquid everywhere', f.casting_cells_fs_over_0_3_at_fill / m.cells.casting < 0.001,
      `${(100 - 100 * f.casting_cells_mushy_at_fill / m.cells.casting).toFixed(2)} % of the casting fills above the liquidus; 1 % coldest ≥ ${f.casting_T_at_fill_p1_C} °C`
      + (f.casting_cells_mushy_at_fill ? `; ${(f.casting_cells_mushy_at_fill * m.pitch_mm ** 3).toFixed(0)} mm³ arrives just below the liquidus, at the chill face (normal chill skin)` : '')],
    ['Risers freeze after the casting', rmax > s.casting_t_solid_max_s, `risers ${rmax.toFixed(0)} s vs casting ${s.casting_t_solid_max_s.toFixed(0)} s`],
    ['No significant shrinkage (grey-iron criterion: void ≥ Ø4 mm)', big.length === 0,
      big.length ? big.map((p) => `Ø${dEq(p.shrink_mm3_no_graphite_credit).toFixed(1)} at (${p.at_mould.join(', ')})`).join('; ')
        : small.length ? `${small.length} micro-pocket${small.length === 1 ? '' : 's'}, largest worst-case void Ø${dEq(Math.max(...small.map((p) => p.shrink_mm3_no_graphite_credit))).toFixed(1)} mm` : 'none'],
  ];
  rows.push(['Conservative check (fs 0.7, no graphite credit)', null,
    cons.length ? `${cons.length} pockets, worst-case void ${m.shrink_total_mm3_no_graphite_credit.toFixed(0)} mm³ total; largest Ø${dEq(Math.max(...cons.map((p) => p.shrink_mm3_no_graphite_credit))).toFixed(1)} mm (eutectic liquid, normally self-fed in grey iron)` : 'none']);
  if (m.chill_cm3) rows.push(['Chill insert in the drag (hub / bearing boss)', true, `${m.chill_cm3} cm³ grey-iron / steel chill`]);
  $('#simInfo').innerHTML = `<h2>Simulation verdict</h2><table>${rows.map(([a, b, c]) => `<tr><td>${a}<div class="note">${c}</div></td>${ok(b)}</tr>`).join('')}</table>
    <div class="note">Pour ${m.T_pour_C} °C in ${m.t_pour_s} s · grid ${m.pitch_mm} mm (${(m.cells.metal / 1e3).toFixed(0)}k metal cells) · solver checked against Chvorinov (plate): within 3 %. In-house model, no CFD momentum. Details: notes/38.018.40-mold/SIMULATION.md</div>`;
}

// ---------------------------------------------------------------- after casting
document.querySelectorAll('[data-proc]').forEach((b) => b.onclick = async () => {
  document.querySelectorAll('[data-proc]').forEach((x) => x.classList.toggle('on', x === b));
  const st = b.dataset.proc;
  if (st !== 'mould') { $('#procNote').textContent = 'Loading…'; await afterReady; }
  if (SIM.on) { SIM.on = false; applySimVisibility(); }
  for (const p of pieces) {
    const r = p.item.role, n = p.item.name;
    let v;
    if (st === 'mould') v = r !== 'after';
    else if (st === 'shake') v = r === 'metal';
    else if (st === 'fettle') v = n === 'after_casting';
    else v = n === 'after_casting' || n === 'after_finished';
    setVisible(p, v);
    if (n === 'after_casting') {
      const ghost = st === 'machined';
      p.mesh.material.transparent = ghost; p.mesh.material.opacity = ghost ? 0.22 : 1; p.mesh.material.depthWrite = !ghost;
    }
  }
  if (st !== 'mould') { $('#secAxis').value = ''; updateCaps(); }
  frameBox = null;
  if (st !== 'mould') {
    frameBox = new THREE.Box3();
    for (const p of pieces) if (p.visible) { p.mesh.geometry.computeBoundingBox(); frameBox.union(p.mesh.geometry.boundingBox); }
  }
  partPlane.visible = st === 'mould' && $('#plane').classList.contains('on');
  setView('iso');
  $('#procNote').textContent = {
    mould: 'Closed mould with metal (as poured).',
    shake: 'Shake-out: sand mould and cores broken away. Casting with sprue, runners, filter, risers still attached (hot size).',
    fettle: 'Fettled: gating and risers cut off, ground. Casting has shrunk 1 % to nominal size; machining stock still on.',
    machined: 'Machined: finished part (solid) inside the as-cast outline (ghost). The difference is the machining stock.',
  }[st];
});

// ---------------------------------------------------------------- boot
index = await (await fetch('/mold/index.json')).json();
await load('body');
window.__ready = true;
window.__load = load;
