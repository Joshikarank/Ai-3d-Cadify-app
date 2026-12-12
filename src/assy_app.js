import * as THREE from 'three';
import { fetchPacked } from './pack.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const $ = (s) => document.querySelector(s);
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.localClippingEnabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
$('#view').appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0f1216);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const sun = new THREE.DirectionalLight(0xffffff, 1.3); sun.position.set(150, 220, 260); scene.add(sun);
scene.add(new THREE.HemisphereLight(0xdde6ff, 0x202020, 0.35));
const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 1, 6000);
const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true;
const TARGET = new THREE.Vector3(5, -2, 55);
const axes = new THREE.AxesHelper(70); axes.visible = false; scene.add(axes);

const COLORS = { B: 0x9aa6b2, Q: 0xc9a25a, S: 0x7fb37f, I: 0xc8706a, W: 0xa58ad6 };
const EXPLODE = { I: -55, W: -30, B: 0, S: 120, Q: 215 };
const ROTATES = { Q: 1, S: 1, I: 1, W: 0 };
const clipPlane = new THREE.Plane(new THREE.Vector3(1, 0, 0), 1e6);
const edgeMat = new THREE.LineBasicMaterial({ color: 0x14181e, transparent: true, opacity: 0.5, clippingPlanes: [clipPlane] });
const state = { parts: [], sel: null, hover: null, measuring: false, measPts: [], clipping: false, ghost: false, spin: true };  // shaft spins by default

async function load() {
  const idx = await fetch('/assy/index.json').then((r) => r.json());
  const bins = await Promise.all(idx.parts.map((meta) => fetchPacked(`/assy/${meta.key}.bin.pk`)));
  for (const [k, meta] of idx.parts.entries()) {
    const bin = bins[k];
    const n = meta.count * 3; const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bin, 0, n), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(bin, n * 4, n), 3));
    const fi = new Map(meta.features.map((f, i) => [f.id, i]));
    meta.groups.forEach((gr) => g.addGroup(gr.start, gr.count, fi.get(gr.f)));
    g.computeBoundingSphere();
    const base = new THREE.Color(COLORS[meta.key]);
    const mats = meta.features.map(() => new THREE.MeshStandardMaterial({
      color: base.clone(), metalness: 0.55, roughness: 0.45, clippingPlanes: [clipPlane], polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
    }));
    const mesh = new THREE.Mesh(g, mats); mesh.userData.key = meta.key;
    const cap = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: base.clone().multiplyScalar(0.55).lerp(new THREE.Color(0xff6a3d), 0.35), side: THREE.BackSide, clippingPlanes: [clipPlane] }));
    cap.visible = false;
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(g, 28), edgeMat);
    const obj = new THREE.Group(); obj.add(mesh, cap, edges); scene.add(obj);
    state.parts.push({ meta, mesh, cap, edges, obj, mats, base, visible: true });
  }
  renderBOM(); renderFeatures();
  const sel = $('#expWhich'); state.parts.forEach((p) => { const o = document.createElement('option'); o.value = p.meta.key; o.textContent = `${p.meta.info.item}. ${p.meta.name}`; sel.appendChild(o); });
}

function renderBOM() {
  const tb = $('#bom tbody'); tb.innerHTML = '';
  [...state.parts].sort((a, b) => a.meta.info.item - b.meta.info.item).forEach((p) => {
    const tr = document.createElement('tr'); const i = p.meta.info;
    tr.innerHTML = `<td>${i.item}</td><td><span class="sw" style="background:#${p.base.getHexString()}"></span>${p.meta.name}<div class="note">${i.ref} · ${i.material}</div></td><td>${i.drg}</td><td style="text-align:right">${(p.meta.volume / 1000).toFixed(1)}<div class="note">≈${((p.meta.volume / 1000) * i.density).toFixed(0)} g</div></td>`;
    tr.classList.toggle('off', !p.visible);
    tr.onclick = () => { p.visible = !p.visible; p.obj.visible = p.visible; state.sel = p.meta.key; renderBOM(); };
    tb.appendChild(tr);
  });
}
function renderFeatures() {
  const ul = $('#feats'); ul.innerHTML = '';
  for (const p of state.parts) {
    const h = document.createElement('li'); h.className = 'grp'; h.textContent = `${p.meta.info.item}. ${p.meta.name}`; ul.appendChild(h);
    p.meta.features.forEach((f, i) => {
      if (!p.mesh.geometry.groups.some((g) => g.materialIndex === i)) return;
      const li = document.createElement('li');
      li.innerHTML = `<span>${f.name}<span class="src">${f.src}</span></span><span class="op ${f.op}">${f.op === 'cut' ? 'cut' : 'solid'}</span>`;
      li.onmouseenter = () => highlight({ p, i }); li.onmouseleave = () => highlight(null);
      li.onclick = () => focusFeature(p, i); li.dataset.k = p.meta.key + i; ul.appendChild(li);
    });
  }
}
function highlight(h) {
  const same = (a, b) => (a && b ? a.p === b.p && a.i === b.i : a === b);
  if (same(state.hover, h)) return;
  if (state.hover) { const m = state.hover.p.mats[state.hover.i]; m.color.copy(state.hover.p.base); m.emissive.setHex(0); }
  state.hover = h;
  if (h) { const f = h.p.meta.features[h.i]; const m = h.p.mats[h.i]; m.color.set(f.op === 'cut' ? 0xff8a5c : 0x5cc0ff); m.emissive.set(f.op === 'cut' ? 0x3a1004 : 0x05243a); }
  document.querySelectorAll('#feats li').forEach((li) => li.classList.toggle('hl', !!h && li.dataset.k === h.p.meta.key + h.i));
}
function focusFeature(p, i) {
  const g = p.mesh.geometry; const box = new THREE.Box3(); const pos = g.attributes.position; const v = new THREE.Vector3();
  g.groups.filter((gr) => gr.materialIndex === i).forEach((gr) => { for (let k = gr.start; k < gr.start + gr.count; k++) box.expandByPoint(v.fromBufferAttribute(pos, k)); });
  if (box.isEmpty()) return; box.translate(p.obj.position);
  const c = box.getCenter(new THREE.Vector3()); const r = Math.max(box.getSize(new THREE.Vector3()).length(), 40);
  const dir = camera.position.clone().sub(controls.target).normalize(); controls.target.copy(c); camera.position.copy(c).addScaledVector(dir, r * 1.8);
}

// ---------- views ----------
function setView(name) {
  const d = 480; const t = TARGET.clone(); controls.target.copy(t);
  const P = { iso: [0.75, 0.45, 0.6], front: [0, 0, 1], rear: [0, 0, -1], right: [-1, 0, 0], left: [1, 0, 0], top: [0, 1, 0.0001] }[name];
  camera.up.set(0, name === 'top' ? 0 : 1, name === 'top' ? -1 : 0);
  camera.position.copy(t).add(new THREE.Vector3(...P).normalize().multiplyScalar(d)); controls.update();
}
document.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => setView(b.dataset.view)));

// ---------- explode / visibility ----------
function applyExplode() {
  const k = +$('#explode').value; $('#exVal').textContent = Math.round(k * 100) + '%';
  state.parts.forEach((p) => p.obj.position.set(0, 0, EXPLODE[p.meta.key] * k));
}
$('#explode').oninput = applyExplode;
$('#showAll').onclick = () => { state.parts.forEach((p) => { p.visible = true; p.obj.visible = true; }); renderBOM(); };
$('#isoPart').onclick = () => { if (!state.sel) return; state.parts.forEach((p) => { p.visible = p.meta.key === state.sel; p.obj.visible = p.visible; }); renderBOM(); };
$('#ghost').onclick = (e) => {
  state.ghost = !state.ghost; e.target.classList.toggle('on', state.ghost);
  const b = state.parts.find((p) => p.meta.key === 'B'); b.mats.forEach((m) => { m.transparent = state.ghost; m.opacity = state.ghost ? 0.22 : 1; m.depthWrite = !state.ghost; });
  b.edges.visible = !state.ghost && $('#edges').classList.contains('on');
};
$('#spin').onclick = (e) => { state.spin = !state.spin; e.target.classList.toggle('on', state.spin); if (!state.spin) state.parts.forEach((p) => (p.obj.rotation.z = 0)); };

// ---------- section ----------
function applyClip() {
  const ax = $('#secAxis').value; state.clipping = !!ax;
  const pos = +$('#secPos').value; $('#secVal').textContent = pos.toFixed(1);
  const flip = $('#secFlip').classList.contains('on') ? -1 : 1;
  if (!ax) clipPlane.set(new THREE.Vector3(0, 0, 1), 1e6);
  else { clipPlane.normal.set(...{ x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }[ax]).multiplyScalar(-flip); clipPlane.constant = pos * flip; }
  state.parts.forEach((p) => (p.cap.visible = state.clipping));
}
$('#secAxis').onchange = () => { const ax = $('#secAxis').value; $('#secPos').value = ax === 'z' ? 25 : 0; applyClip(); };
$('#secPos').oninput = applyClip;
$('#secFlip').onclick = (e) => { e.target.classList.toggle('on'); applyClip(); };
$('#edges').onclick = (e) => { e.target.classList.toggle('on'); state.parts.forEach((p) => (p.edges.visible = e.target.classList.contains('on') && !(state.ghost && p.meta.key === 'B'))); };
$('#axes').onclick = (e) => { e.target.classList.toggle('on'); axes.visible = e.target.classList.contains('on'); };
$('#drw').onclick = () => ($('#zoom').style.display = 'block');
$('#zoom').onclick = () => ($('#zoom').style.display = 'none');

// ---------- hover / measure ----------
const ray = new THREE.Raycaster(); const mouse = new THREE.Vector2(); let lastEv = null;
function pick(ev) {
  const r = renderer.domElement.getBoundingClientRect();
  mouse.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(mouse, camera);
  const meshes = state.parts.filter((p) => p.visible && !(state.ghost && p.meta.key === 'B')).map((p) => p.mesh);
  const hits = ray.intersectObjects(meshes, false).filter((h) => !state.clipping || clipPlane.distanceToPoint(h.point) >= -1e-6);
  if (!hits.length && state.ghost) { const b = state.parts.find((p) => p.meta.key === 'B'); if (b.visible) return ray.intersectObject(b.mesh, false).filter((h) => !state.clipping || clipPlane.distanceToPoint(h.point) >= -1e-6)[0]; }
  return hits[0];
}
const fmt = (v) => (Math.abs(v) < 0.005 ? 0 : v).toFixed(2);
renderer.domElement.addEventListener('pointermove', (ev) => { lastEv = ev; });
function updateHover() {
  const ev = lastEv; if (!ev || !state.parts.length) return; lastEv = null;
  const tip = $('#tip'); const h = pick(ev);
  if (!h) { highlight(null); tip.style.display = 'none'; return; }
  const p = state.parts.find((q) => q.mesh === h.object); const k = h.faceIndex * 3;
  const gr = p.mesh.geometry.groups.find((g) => k >= g.start && k < g.start + g.count); if (!gr) return;
  const i = gr.materialIndex; highlight({ p, i }); state.sel = p.meta.key;
  const f = p.meta.features[i];
  const lp = h.point.clone().sub(p.obj.position); // model coords (undo explode)
  const r = Math.hypot(lp.x, lp.y); let a = (Math.atan2(lp.y, lp.x) * 180) / Math.PI; if (a < 0) a += 360;
  const n = h.face.normal;
  tip.innerHTML = `<div class="note">${p.meta.info.item}. ${p.meta.name} · drg ${p.meta.info.drg}</div><b>${f.name}</b><span class="src">${f.src}</span> <span class="note">(${f.op === 'cut' ? 'bore / cut' : 'solid'})</span><ul>${f.dims.map((d) => `<li>${d}</li>`).join('')}</ul>
    <div class="pt">Point X ${fmt(lp.x)} · Y ${fmt(lp.y)} · Z ${fmt(lp.z)} mm<br>Radius from pump axis ${fmt(r)} mm (Ø${fmt(2 * r)}) · angle ${a.toFixed(1)}°<br>Normal (${n.x.toFixed(2)}, ${n.y.toFixed(2)}, ${n.z.toFixed(2)})</div>`;
  tip.style.display = 'block';
  const W = tip.offsetWidth, H = tip.offsetHeight;
  tip.style.left = Math.min(ev.clientX + 16, innerWidth - W - 8) + 'px'; tip.style.top = Math.min(ev.clientY + 16, innerHeight - H - 8) + 'px';
}
renderer.domElement.addEventListener('pointerleave', () => { highlight(null); $('#tip').style.display = 'none'; });

const measGroup = new THREE.Group(); scene.add(measGroup); const labels = []; let downAt = null;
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
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), new THREE.LineBasicMaterial({ color: 0xffd24a, depthTest: false })); line.renderOrder = 10; measGroup.add(line);
    const d = b.clone().sub(a);
    const el = document.createElement('div'); el.className = 'lbl'; el.textContent = `${d.length().toFixed(2)} mm`; document.body.appendChild(el);
    labels.push({ el, pos: a.clone().add(b).multiplyScalar(0.5) });
    $('#meas').style.display = 'block';
    $('#meas').innerHTML = `Distance <b>${d.length().toFixed(2)} mm</b> &nbsp; ΔX ${fmt(d.x)} · ΔY ${fmt(d.y)} · ΔZ ${fmt(d.z)} &nbsp;|&nbsp; across axis (XY) ${Math.hypot(d.x, d.y).toFixed(2)}`;
  } else { $('#meas').style.display = 'block'; $('#meas').textContent = `P1 = (${fmt(h.point.x)}, ${fmt(h.point.y)}, ${fmt(h.point.z)}) — click a second point`; }
});
function clearMeas(hide = true) { measGroup.clear(); labels.splice(0).forEach((l) => l.el.remove()); state.measPts = []; if (hide) $('#meas').style.display = 'none'; }
$('#measBtn').onclick = (e) => { state.measuring = !state.measuring; e.target.classList.toggle('on', state.measuring); renderer.domElement.style.cursor = state.measuring ? 'crosshair' : ''; };
$('#measClear').onclick = () => clearMeas();
addEventListener('keydown', (e) => { if (e.key === 'Escape') { state.measuring = false; $('#measBtn').classList.remove('on'); renderer.domElement.style.cursor = ''; clearMeas(); } });

// ---------- export ----------
function exportMesh(kind) {
  const which = $('#expWhich').value;
  const sel = which === 'visible' ? state.parts.filter((p) => p.visible) : state.parts.filter((p) => p.meta.key === which);
  if (!sel.length) return;
  const geoms = sel.map((p) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', p.mesh.geometry.attributes.position.clone()); g.setAttribute('normal', p.mesh.geometry.attributes.normal.clone()); g.translate(...p.obj.position.toArray()); return g; });
  const m = new THREE.Mesh(mergeGeometries(geoms), new THREE.MeshStandardMaterial());
  const name = which === 'visible' ? '38.018.40_assembly' : `38.018.40_item${sel[0].meta.info.item}_${sel[0].meta.name.replace(/[^A-Za-z0-9]+/g, '_')}`;
  const blob = kind === 'stl' ? new Blob([new STLExporter().parse(m, { binary: true })], { type: 'model/stl' }) : new Blob([new OBJExporter().parse(m)], { type: 'text/plain' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${name}.${kind}`; a.click();
}
$('#expSTL').onclick = () => exportMesh('stl');
$('#expOBJ').onclick = () => exportMesh('obj');

// ---------- loop ----------
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
const tmp = new THREE.Vector3(); let last = performance.now();
renderer.setAnimationLoop((t) => {
  const dt = (t - last) / 1000; last = t;
  if (state.spin) state.parts.forEach((p) => { if (ROTATES[p.meta.key]) p.obj.rotation.z -= dt * 2.5; });
  controls.update(); updateHover();
  for (const l of labels) { tmp.copy(l.pos).project(camera); l.el.style.left = ((tmp.x + 1) / 2) * innerWidth + 8 + 'px'; l.el.style.top = ((1 - tmp.y) / 2) * innerHeight - 8 + 'px'; }
  renderer.render(scene, camera);
});
setView('iso');
load().then(() => { $('#loading').remove(); applyClip(); window.__ready = true; });
window.__app = { setView, state, camera, controls, applyClip, applyExplode };
