import * as THREE from 'three';
import { fetchPacked } from './pack.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';

const $ = (s) => document.querySelector(s);
const view = $('#view');

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.localClippingEnabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
view.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0f1216);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(-150, 200, 250); scene.add(sun);
scene.add(new THREE.HemisphereLight(0xdde6ff, 0x202020, 0.35));

const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 1, 5000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
const TARGET = new THREE.Vector3(-50, 5, 45);

const grid = new THREE.GridHelper(500, 50, 0x2a3540, 0x1b222a); grid.rotation.x = Math.PI / 2; grid.position.z = -0.6; scene.add(grid);
const axes = new THREE.AxesHelper(60); axes.visible = false; scene.add(axes);

// ---------- state ----------
const state = { mode: 'machined', data: {}, mesh: null, capMesh: null, edges: null, feats: [], mats: [], hover: null, measuring: false, measPts: [] };
const group = new THREE.Group(); scene.add(group);
const clipPlane = new THREE.Plane(new THREE.Vector3(1, 0, 0), 0);
const baseColor = new THREE.Color(0xb7bcc2);
const capMat = new THREE.MeshBasicMaterial({ color: 0xff6a3d, side: THREE.BackSide, clippingPlanes: [clipPlane] });
const edgeMat = new THREE.LineBasicMaterial({ color: 0x1a1f26, transparent: true, opacity: 0.55, clippingPlanes: [clipPlane] });
let clipping = false;

async function loadMode(mode) {
  if (!state.data[mode]) {
    const [meta, bin] = await Promise.all([fetch(`/model/${mode}.json`).then((r) => r.json()), fetchPacked(`/model/${mode}.bin.pk`)]);
    const n = meta.count * 3;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bin, 0, n), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(bin, n * 4, n), 3));
    const idx = new Map(meta.features.map((f, i) => [f.id, i]));
    meta.groups.forEach((gr) => g.addGroup(gr.start, gr.count, idx.get(gr.f)));
    g.computeBoundingBox(); g.computeBoundingSphere();
    state.data[mode] = { meta, geom: g, edges: new THREE.EdgesGeometry(g, 28) };
  }
  const { meta, geom, edges } = state.data[mode];
  state.mode = mode;
  group.clear();
  state.feats = meta.features;
  state.mats = meta.features.map((f) => new THREE.MeshStandardMaterial({
    color: baseColor, metalness: 0.6, roughness: 0.42, clippingPlanes: [clipPlane], clipIntersection: false,
    polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
  }));
  state.mesh = new THREE.Mesh(geom, state.mats);
  state.capMesh = new THREE.Mesh(geom, capMat);
  state.edges = new THREE.LineSegments(edges, edgeMat);
  state.edges.visible = $('#edges').classList.contains('on');
  state.capMesh.visible = clipping;
  group.add(state.mesh, state.capMesh, state.edges);
  applyClip();
  renderStats(meta); renderFeatures(meta);
  $('#m-machined').classList.toggle('on', mode === 'machined');
  $('#m-casting').classList.toggle('on', mode === 'casting');
  $('#modeNote').textContent = mode === 'machined'
    ? 'Finished part per drawing: all machined bores, drilled holes and faces at final size.'
    : 'As-cast blank: 1.5 mm machining stock on the gasket face, bearing-boss end, seal & bearing bores; drilled holes (Ø9, Ø11, Ø6, Ø4, Ø18 counterbore) left solid for drilling.';
}

function renderStats(meta) {
  const [mn, mx] = meta.bbox;
  const vol = meta.volume / 1000;
  $('#stats').innerHTML = [
    ['Envelope X', `${(mx[0] - mn[0]).toFixed(1)} mm`], ['Envelope Y', `${(mx[1] - mn[1]).toFixed(1)} mm`], ['Envelope Z', `${(mx[2] - mn[2]).toFixed(1)} mm`],
    ['Volume', `${vol.toFixed(1)} cm³`], ['Mass (LM-25, 2.68 g/cm³)', `${(vol * 2.68).toFixed(0)} g`], ['Triangles', (meta.count / 3).toLocaleString()],
  ].map(([a, b]) => `<span>${a}</span><span>${b}</span>`).join('');
}
function renderFeatures(meta) {
  const ul = $('#feats'); ul.innerHTML = '';
  meta.features.forEach((f, i) => {
    if (!state.mesh.geometry.groups.some((g) => g.materialIndex === i)) return;
    const li = document.createElement('li');
    li.innerHTML = `<span>${f.name}</span><span class="op ${f.op}">${f.op === 'cut' ? 'cut' : 'solid'}</span>`;
    li.onmouseenter = () => highlight(i, true); li.onmouseleave = () => highlight(null, true);
    li.onclick = () => focusFeature(i);
    li.dataset.i = i; ul.appendChild(li);
  });
}
function highlight(i, fromList = false) {
  if (state.hover === i) return;
  if (state.hover != null && state.mats[state.hover]) { state.mats[state.hover].color.copy(baseColor); state.mats[state.hover].emissive.setHex(0); }
  state.hover = i;
  if (i != null) { const f = state.feats[i]; state.mats[i].color.set(f.op === 'cut' ? 0xff8a5c : 0x5cc0ff); state.mats[i].emissive.set(f.op === 'cut' ? 0x3a1004 : 0x05243a); }
  document.querySelectorAll('#feats li').forEach((li) => li.classList.toggle('hl', +li.dataset.i === i));
  if (fromList && i == null) $('#tip').style.display = 'none';
}
function focusFeature(i) {
  const g = state.mesh.geometry; const box = new THREE.Box3(); const p = g.attributes.position; const v = new THREE.Vector3();
  g.groups.filter((gr) => gr.materialIndex === i).forEach((gr) => { for (let k = gr.start; k < gr.start + gr.count; k++) box.expandByPoint(v.fromBufferAttribute(p, k)); });
  if (box.isEmpty()) return;
  const c = box.getCenter(new THREE.Vector3()); const r = Math.max(box.getSize(new THREE.Vector3()).length(), 40);
  const dir = camera.position.clone().sub(controls.target).normalize();
  controls.target.copy(c); camera.position.copy(c).addScaledVector(dir, r * 1.6);
}

// ---------- views ----------
function setView(name) {
  const d = 420; const t = TARGET.clone(); controls.target.copy(t);
  const P = { iso: [-0.55, 0.45, 0.7], face: [0, 0, -1], rear: [0, 0, 1], top: [0, 1, 0.0001], side: [1, 0, 0] }[name];
  camera.up.set(0, name === 'top' ? 0 : 1, name === 'top' ? -1 : 0);
  camera.position.copy(t).add(new THREE.Vector3(...P).normalize().multiplyScalar(d));
  controls.update();
}
document.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => setView(b.dataset.view)));

// ---------- section ----------
function applyClip() {
  const ax = $('#secAxis').value; clipping = !!ax;
  const pos = +$('#secPos').value; $('#secVal').textContent = pos.toFixed(1);
  const flip = $('#secFlip').classList.contains('on') ? -1 : 1;
  const n = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], aa: [Math.cos(22.5 * Math.PI / 180), -Math.sin(22.5 * Math.PI / 180), 0] }[ax] || [0, 0, 0];
  if (!ax) { clipPlane.set(new THREE.Vector3(0, 0, 1), 1e6); }
  else { clipPlane.normal.set(...n).multiplyScalar(-flip); clipPlane.constant = pos * flip; }
  if (state.capMesh) state.capMesh.visible = clipping;
}
$('#secAxis').onchange = () => { const ax = $('#secAxis').value; $('#secPos').value = ax === 'z' ? 30 : 0; applyClip(); };
$('#secPos').oninput = applyClip;
$('#secFlip').onclick = (e) => { e.target.classList.toggle('on'); applyClip(); };

// ---------- toggles ----------
$('#wire').onclick = (e) => { e.target.classList.toggle('on'); state.mats.forEach((m) => (m.wireframe = e.target.classList.contains('on'))); };
$('#edges').onclick = (e) => { e.target.classList.toggle('on'); if (state.edges) state.edges.visible = e.target.classList.contains('on'); };
$('#axes').onclick = (e) => { e.target.classList.toggle('on'); axes.visible = e.target.classList.contains('on'); };
$('#m-machined').onclick = () => loadMode('machined');
$('#m-casting').onclick = () => loadMode('casting');
$('#drw').onclick = () => ($('#zoom').style.display = 'block');
$('#zoom').onclick = () => ($('#zoom').style.display = 'none');

// ---------- hover / measure ----------
const ray = new THREE.Raycaster(); const mouse = new THREE.Vector2();
let lastEv = null;
function pick(ev) {
  const r = renderer.domElement.getBoundingClientRect();
  mouse.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(mouse, camera);
  const hits = ray.intersectObject(state.mesh, false).filter((h) => !clipping || clipPlane.distanceToPoint(h.point) >= -1e-6);
  return hits[0];
}
const fmt = (v) => (Math.abs(v) < 0.005 ? 0 : v).toFixed(2);
function featureOfFace(fi) {
  const k = fi * 3; const gr = state.mesh.geometry.groups.find((g) => k >= g.start && k < g.start + g.count); return gr ? gr.materialIndex : null;
}
renderer.domElement.addEventListener('pointermove', (ev) => { lastEv = ev; });
function updateHover() {
  const ev = lastEv; if (!ev || !state.mesh) return; lastEv = null;
  const tip = $('#tip'); const h = pick(ev);
  if (!h) { highlight(null); tip.style.display = 'none'; return; }
  const i = featureOfFace(h.faceIndex); highlight(i);
  const f = state.feats[i]; const p = h.point;
  const r = Math.hypot(p.x, p.y); let a = (Math.atan2(-p.x, -p.y) * 180) / Math.PI; if (a < 0) a += 360;
  const n = h.face.normal;
  tip.innerHTML = `<b>${f.name}</b> <span class="note">(${f.op === 'cut' ? 'machined / cored cut' : 'solid'})</span><ul>${f.dims.map((d) => `<li>${d}</li>`).join('')}</ul>
    <div class="pt">Point X ${fmt(p.x)} · Y ${fmt(p.y)} · Z ${fmt(p.z)} mm<br>Radius from axis ${fmt(r)} mm · α ${a.toFixed(1)}°<br>Normal (${n.x.toFixed(2)}, ${n.y.toFixed(2)}, ${n.z.toFixed(2)})</div>`;
  tip.style.display = 'block';
  const W = tip.offsetWidth, H = tip.offsetHeight;
  tip.style.left = Math.min(ev.clientX + 16, innerWidth - W - 8) + 'px';
  tip.style.top = Math.min(ev.clientY + 16, innerHeight - H - 8) + 'px';
}
renderer.domElement.addEventListener('pointerleave', () => { highlight(null); $('#tip').style.display = 'none'; });

const measGroup = new THREE.Group(); scene.add(measGroup); const labels = [];
let downAt = null;
renderer.domElement.addEventListener('pointerdown', (e) => (downAt = [e.clientX, e.clientY]));
renderer.domElement.addEventListener('pointerup', (ev) => {
  if (!state.measuring || !downAt || Math.hypot(ev.clientX - downAt[0], ev.clientY - downAt[1]) > 4) return;
  const h = pick(ev); if (!h) return;
  if (state.measPts.length === 2) clearMeas(false);
  state.measPts.push(h.point.clone());
  const dot = new THREE.Mesh(new THREE.SphereGeometry(1.2, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffd24a, depthTest: false }));
  dot.position.copy(h.point); dot.renderOrder = 10; measGroup.add(dot);
  if (state.measPts.length === 2) {
    const [a, b] = state.measPts;
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), new THREE.LineBasicMaterial({ color: 0xffd24a, depthTest: false }));
    line.renderOrder = 10; measGroup.add(line);
    const d = b.clone().sub(a);
    const el = document.createElement('div'); el.className = 'lbl'; el.textContent = `${d.length().toFixed(2)} mm`; document.body.appendChild(el);
    labels.push({ el, pos: a.clone().add(b).multiplyScalar(0.5) });
    $('#meas').style.display = 'block';
    $('#meas').innerHTML = `Distance <b>${d.length().toFixed(2)} mm</b> &nbsp; ΔX ${fmt(d.x)} · ΔY ${fmt(d.y)} · ΔZ ${fmt(d.z)} &nbsp; | &nbsp; in-plane (XY) ${Math.hypot(d.x, d.y).toFixed(2)}`;
  } else { $('#meas').style.display = 'block'; $('#meas').textContent = `P1 = (${fmt(h.point.x)}, ${fmt(h.point.y)}, ${fmt(h.point.z)}) — click a second point`; }
});
function clearMeas(hide = true) { measGroup.clear(); labels.splice(0).forEach((l) => l.el.remove()); state.measPts = []; if (hide) $('#meas').style.display = 'none'; }
$('#measBtn').onclick = (e) => { state.measuring = !state.measuring; e.target.classList.toggle('on', state.measuring); renderer.domElement.style.cursor = state.measuring ? 'crosshair' : ''; };
$('#measClear').onclick = () => clearMeas();
addEventListener('keydown', (e) => { if (e.key === 'Escape') { state.measuring = false; $('#measBtn').classList.remove('on'); renderer.domElement.style.cursor = ''; clearMeas(); } });

// ---------- export ----------
function exportMesh(kind) {
  const s = 1 + (+$('#shrink').value || 0) / 100;
  const m = new THREE.Mesh(state.mesh.geometry.clone().scale(s, s, s), new THREE.MeshStandardMaterial());
  const name = `housing_17.332.01_${state.mode}_shrink${(+$('#shrink').value || 0).toFixed(1)}pct`;
  const blob = kind === 'stl'
    ? new Blob([new STLExporter().parse(m, { binary: true })], { type: 'model/stl' })
    : new Blob([new OBJExporter().parse(m)], { type: 'text/plain' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${name}.${kind}`; a.click();
}
$('#expSTL').onclick = () => exportMesh('stl');
$('#expOBJ').onclick = () => exportMesh('obj');

// ---------- loop ----------
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
const tmp = new THREE.Vector3();
renderer.setAnimationLoop(() => {
  controls.update(); updateHover(); grid.visible = camera.position.z > 0;
  for (const l of labels) { tmp.copy(l.pos).project(camera); l.el.style.left = ((tmp.x + 1) / 2) * innerWidth + 8 + 'px'; l.el.style.top = ((1 - tmp.y) / 2) * innerHeight - 8 + 'px'; }
  renderer.render(scene, camera);
});

setView('iso');
loadMode('machined').then(() => { $('#loading').remove(); window.__ready = true; });
window.__app = { setView, loadMode, state, camera, controls, applyClip };
