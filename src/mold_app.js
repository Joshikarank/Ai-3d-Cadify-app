// Viewer for the printed-sand moulds of 38.018.40 (body + impeller).
// Data: public/mold/index.json + per-piece STLs, written by tools/mold/export_web.py.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';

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
const loader = new STLLoader();
let index = null;
let current = null;         // 'body' | 'impeller'
let pieces = [];            // {item, group, mesh, edges, cap, back, front, visible}
let root = new THREE.Group();
scene.add(root);
let bbox = new THREE.Box3();
let sandOpacity = 0.35;
let lift = 0;
let showEdges = true;

const ROLE_ORDER = { metal: 0, core: 1, filter: 2, sand: 3 };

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
  const items = [...index[part].items].sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role]);
  const geoms = await Promise.all(items.map((it) => loader.loadAsync('/mold/' + it.file)));
  bbox = new THREE.Box3();
  items.forEach((it, i) => {
    const g = geoms[i];
    g.computeBoundingBox();
    if (it.role === 'sand') bbox.union(g.boundingBox);
    pieces.push(makePiece(it, g, i));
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
function setView(v) {
  const c = bbox.getCenter(new THREE.Vector3());
  const r = bbox.getSize(new THREE.Vector3()).length() * 1.7;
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
    'Isolated hot spot at the hub/boss junction (M 3.23): cannot be top-fed. Simulate, or section the first article.',
    'Walls ≈ 3 mm at the eye wall, inlet chamber and bypass pipe. Check against drg 38.014.01B.',
    'Pipe-to-body junctions are left sharp (the OpenCascade fillet fails there).',
    'Cope lift: put ≥ 22 N (≈ 2.5 kg) of weight or a clamp on the cope.',
    'Material assumed EN-GJL-200. SG iron needs a re-run.',
  ],
  impeller: [
    'Vanes ≈ 2.0–2.8 mm: misrun risk. Pour at 1400–1440 °C, within ≈ 1.1 s.',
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
renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });

index = await (await fetch('/mold/index.json')).json();
await load('body');
window.__ready = true;
window.__load = load;
