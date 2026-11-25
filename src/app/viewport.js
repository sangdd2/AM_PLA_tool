// SCENE viewport (window.__vp): THREE renderer over the studio store. Imperative; the Preact SceneWorkspace drives it.
// - world = runtime createWorld({mode:'edit'}) (FIDELITY): every Unity node is an Object3D; level.sceneOverrides and
//   level.addedNodes are applied incrementally through world.setNodeTransform (full rebuild only when needed).
// - views: perspective orbit, top / front / side (orthographic), game camera (Unity Main Camera ortho pose through the
//   layout focus, portrait/landscape frame mask), look-through intro/outro/gameplay camera.
// - selection: click (4 px click/drag threshold), Shift+click toggle, Shift+drag rubber band; TransformControls gizmo
//   (move/rotate/scale, local/world, snap) on a pivot; every gizmo drag = ONE undo step (scene/edit.js setTransforms).
// - airport layout overlay (slots, gates, trunks of level.layout; src/games/airport/world.js), read-only here.
// - camera helpers (gameplay/intro/outro) with gizmo, ground footprint of the game frame, drag range, anchors, layers,
//   "outside the frame" highlight.
// Coordinates: level JSON is Unity (x, y, z); three.z = -unity.z (toV/fromV).
import * as THREE from 'three';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { createWorld } from '../runtime/index.js';
import { unityTRS, toUnityTRS, unityMatrix } from '../runtime/world.js';
import { M } from './store.js';
import { t } from './i18n.js';
import { sceneModel, LAYER_BIT, SEL_KIND, selFor, selNodes, flagUp, isAdded, nodeOfSel } from './scene/graph.js';
import {
  ctx, setTransforms, setCameraPose, eulerFromQuat,
} from './scene/edit.js';
import { ts, KEYS as K } from './scene/i18n.js';
import { rotatedBoxCorners, yawHalfExtents, dragYaw } from '../shared/camera_drag.js'; // oriented camera drag box (drag.rotated)
import { outroAnchor } from '../shared/outro.js'; // OUTROLOGIC: the outro camera helper sits on the resolved anchor
import { layoutOverlay } from '../games/airport/world.js'; // SHELL: airport layout overlay
import { airportCamera, gameplayCamera, applyCamera, setAirportFrustum } from '../games/airport/view.js'; // SHELL: 'Camera game' = the Preview's camera

const DEG = Math.PI / 180;
const BG = 0x0d1320;
export const FRAME_ASPECTS = { '9:16': 9 / 16, '9:19.5': 9 / 19.5, '16:9': 16 / 9 };
export const CLICK_PX = 4;
const ORTHO_VIEWS = new Set(['top', 'front', 'side', 'game', 'cam']);
const toV = (p) => new THREE.Vector3(p[0], p[1] || 0, -p[2]);
const fromV = (v) => [v.x, v.y, -v.z];
const r4 = (v) => Math.round(v * 1e4) / 1e4;
// MAP3 lane 2 (Logger 2 routes, Waypoints 2): a distinct warm palette, so they differ from lane 1's rainbow (info.lane === 2 from routeIndex)
const hexOf = (c) => (typeof c === 'string' ? new THREE.Color(c).getHex() : c);
export const DEFAULT_LAYERS = { ground: true, road: true, props: true, trees: true, buildings: true, gameplay: true, fx: true, routes: true, grid: false, anchors: true, cameras: true };

// Unity camera euler -> three quaternion (same as the runtime's gameplay camera)
const camQuat = (rot) => new THREE.Quaternion().setFromRotationMatrix(unityMatrix([0, 0, 0], rot || [0, 0, 0]));

// EDITOR-R: river levels have no view block; the Scene frame falls back to a neutral layout (sawmill levels unchanged)
const layoutOf = (o) => (M.level.view && M.level.view.layouts && M.level.view.layouts[o]) || { focus: [0, 0], orthoSize: 24 };
export class Viewport {
  constructor(host, { bank, env }) {
    this.host = host;
    this.bank = bank;
    this.env = env;
    ctx.env = env;
    this.model = sceneModel(env);
    this.target = new THREE.Vector3(0, 0, 0);
    this.yaw = 0;
    this.pitch = 55 * DEG;
    this.dist = 320;
    this.orthoHalf = 80;
    this.view = 'persp';
    this.camPose = 'gameplay';
    this.drag = null;
    this.scaled = [];
    this.labels = new Map();
    this.dirty = true;
    this.active = true;
    this.onCursor = null;
    this.pickables = [];
    this.raycaster = new THREE.Raycaster();
    this.ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.outside = { portrait: [], landscape: [] };
    this.stats = { builds: 0, lastBuildMs: 0, incremental: 0 };

    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(BG, 1);
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'vx-canvas';
    this.canvas.style.touchAction = 'none';
    this.canvas.tabIndex = 0;
    this.labelLayer = document.createElement('div');
    this.labelLayer.className = 'vx-labels';
    this.frameEl = document.createElement('div');
    this.frameEl.className = 'sc-gframe';
    this.frameEl.hidden = true;
    this.frameLbl = document.createElement('span');
    this.frameEl.appendChild(this.frameLbl);
    this.bandEl = document.createElement('div');
    this.bandEl.className = 'sc-band';
    this.bandEl.hidden = true;
    host.append(this.canvas, this.labelLayer, this.frameEl, this.bandEl);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(BG);
    this.persp = new THREE.PerspectiveCamera(40, 1, 0.5, 6000);
    this.ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 8000);
    this.gameCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.3, 4000);

    this.grid = new THREE.GridHelper(900, 180, 0x3a4868, 0x2a3550);
    this.grid.position.y = 0.06;
    this.grid.material.transparent = true;
    this.grid.material.opacity = 0.35;
    this.grid.material.depthWrite = false;
    this.lineMats = [];
    this.selBox = new THREE.Box3Helper(new THREE.Box3(), 0xffb41f);
    this.selBox.visible = false;
    this.selBox.renderOrder = 7;
    this.selBox.material.depthTest = false;
    this.extraBoxes = new THREE.Group();
    this.outsideBoxes = new THREE.Group();
    this.routeGroup = new THREE.Group();
    this.gizmoGroup = new THREE.Group();
    this.frameGroup = new THREE.Group();
    this.camGroup = new THREE.Group();
    this.anchorGroup = new THREE.Group();
    this.scene.add(this.grid, this.routeGroup, this.gizmoGroup, this.frameGroup, this.camGroup, this.anchorGroup, this.selBox, this.extraBoxes, this.outsideBoxes);

    // gizmo: registered BEFORE our pointer listeners so tc.dragging is known when ours run
    this.pivot = new THREE.Object3D();
    this.pivot.name = 'gizmo-pivot';
    this.scene.add(this.pivot);
    this.tc = new TransformControls(this.persp, this.canvas);
    this.tc.setSize(0.9);
    this.tcHelper = this.tc.getHelper();
    this.scene.add(this.tcHelper);
    this.tc.addEventListener('change', () => { this.dirty = true; });
    this.tc.addEventListener('mouseDown', () => this._gizmoStart());
    this.tc.addEventListener('objectChange', () => this._gizmoMove());
    this.tc.addEventListener('mouseUp', () => this._gizmoEnd());

    this._lastLevel = null;
    this._sig = '';
    this.world = null;
    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(host);
    this._unsub = M.subscribe(() => this.sync());
    this._bind();
    this.resize();
    this._alive = true;
    this.loop();
  }

  // ---------- setup ----------
  _bind() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => this._down(e));
    c.addEventListener('pointermove', (e) => this._move(e));
    c.addEventListener('pointerup', (e) => this._up(e));
    c.addEventListener('pointercancel', () => this._cancel());
    c.addEventListener('wheel', (e) => this._wheel(e), { passive: false });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('dblclick', (e) => { const [x, y] = this._local(e); const id = this.pickNode(x, y); if (id) this.focusNodes([id]); });
  }

  resize() {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.w = w;
    this.h = h;
    for (const m of this.lineMats) m.resolution.set(w, h);
    this.dirty = true;
  }

  loop() {
    const frame = () => {
      if (!this._alive) return;
      if (this.active && (this.dirty || performance.now() - (this.lastWaterFrame || 0) >= 100)) {
        this.lastWaterFrame = performance.now();
        if (this.waterlineDue && this.lastWaterFrame >= this.waterlineDue) {
          this.world?.refreshWaterline();
          this.waterlineDue = 0;
        }
        this.render();
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  setActive(on) { this.active = !!on; if (on) { this.resize(); this.dirty = true; } }

  dispose() {
    this._alive = false;
    this._unsub();
    this._ro.disconnect();
    this.tc.detach();
    this.tc.dispose();
    if (this.world) this.world.dispose();
    this.renderer.dispose();
    this.canvas.remove();
    this.labelLayer.remove();
    this.frameEl.remove();
    this.bandEl.remove();
  }

  // ---------- state helpers ----------
  get layers() { return { ...DEFAULT_LAYERS, ...(M.ui.scLayers || {}) }; }
  get gizmoMode() { return M.ui.scGizmo || 'translate'; }
  get camera() { return this.view === 'game' ? this.gameCam : ORTHO_VIEWS.has(this.view) ? this.ortho : this.persp; }
  cameraPose() { return { target: this.target.toArray(), yaw: this.yaw, pitch: this.pitch, dist: this.dist, orthoHalf: this.orthoHalf }; }
  setCameraPose(p) {
    if (!p || !Array.isArray(p.target)) return; this.target.fromArray(p.target); Object.assign(this, { yaw: p.yaw, pitch: p.pitch, dist: p.dist, orthoHalf: p.orthoHalf ?? this.orthoHalf }); this.dirty = true;
  }
  aspectName(o = M.orientation) { return o === 'landscape' ? '16:9' : (M.ui.aspect || '9:16'); }

  // ---------- camera ----------
  _updateCam() {
    const w = this.w || 1, h = this.h || 1;
    if (this.view === 'persp') {
      const cp = Math.cos(this.pitch);
      this.persp.aspect = w / h;
      this.persp.position.set(this.target.x + this.dist * cp * Math.sin(this.yaw), this.target.y + this.dist * Math.sin(this.pitch), this.target.z + this.dist * cp * Math.cos(this.yaw));
      this.persp.up.set(0, 1, 0);
      this.persp.lookAt(this.target);
      this.persp.updateProjectionMatrix();
      this.persp.updateMatrixWorld();
    } else if (this.view === 'game') { // SHELL: same camera as the Preview (src/games/airport/view.js), framed in the device box
      const fr = this.frameBox();
      applyCamera(this.gameCam, gameplayCamera(M.level, this.env));
      setAirportFrustum(this.gameCam, M.level, fr.w / fr.h, M.orientation);
      this.gameCam.setViewOffset(fr.w, fr.h, -fr.x, -fr.y, w, h);
      this.gameCam.updateProjectionMatrix();
      this.gameCam.updateMatrixWorld();
      this._frame = { ...fr, pose: { size: '–' } };
    } else {
      const o = this.ortho;
      let half = this.orthoHalf;
      if (this.view === 'game' || this.view === 'cam') {
        const pose = this.gamePose();
        o.position.copy(pose.pos);
        o.quaternion.copy(pose.q);
        const fr = this.frameBox();
        half = pose.size * (h / fr.h);
        this._frame = { ...fr, pose };
      } else {
        const dir = { top: [0, 1, 0], front: [0, 0, 1], side: [1, 0, 0] }[this.view];
        o.position.set(this.target.x + dir[0] * 3000, this.target.y + dir[1] * 3000, this.target.z + dir[2] * 3000);
        o.up.set(0, this.view === 'top' ? 0 : 1, this.view === 'top' ? -1 : 0);
        o.lookAt(this.target);
      }
      o.left = -half * w / h; o.right = half * w / h; o.top = half; o.bottom = -half;
      o.near = 0.1; o.far = 8000;
      o.updateProjectionMatrix();
      o.updateMatrixWorld();
    }
    this.tc.camera = this.camera;
  }

  // game camera pose: runtime rule (layout focus backed off along the gameplay camera forward) or a look-through pose
  gamePose(pose = this.view === 'cam' ? this.camPose : 'gameplay', o = M.orientation) {
    const lv = M.level;
    const cam = lv.view.camera || {};
    const g = cam.gameplay || { pos: [0, 100, -100], rot: [40, 0, 0], orthographicSize: 60 };
    const q = camQuat(g.rot);
    const lay = lv.view.layouts?.[o] || { focus: [g.pos[0], 0], orthoSize: g.orthographicSize || 60 };
    const start = cam.intro?.startPoint || lv.layout?.camera?.start?.pos;
    if (pose === 'intro' && start) {
      const size = lay.orthoSize * Math.tan((lv.layout?.camera?.intro?.introFOV || 11) * DEG / 2) / Math.tan((g.fov || 40) * DEG / 2);
      return { q, pos: toV(start), size: cam.intro?.orthographicSize || size, name: pose };
    }
    if (pose === 'outro') { const a = outroAnchor(M.level); return { q, pos: toV(a.point), size: a.orthographicSize || lay.orthoSize, name: pose }; } // OUTROLOGIC
    return { q, pos: toV(g.pos), size: lay.orthoSize, name: 'gameplay' };
  }

  // pixel rect of the game frame inside the canvas (aspect of the current orientation)
  frameBox() {
    const A = FRAME_ASPECTS[this.aspectName()] || 9 / 16;
    const m = 28;
    const w = this.w || 1, h = this.h || 1;
    let fh = Math.max(10, h - 2 * m), fw = fh * A;
    if (fw > w - 2 * m) { fw = Math.max(10, w - 2 * m); fh = fw / A; }
    return { x: (w - fw) / 2, y: (h - fh) / 2, w: fw, h: fh, aspect: A };
  }

  setView(v, pose) {
    const prev = this.view;
    if (pose) this.camPose = pose;
    if (v === prev && !pose) return;
    // keep roughly the same framing when switching between orbit and ortho views
    if (v !== 'persp' && prev === 'persp') this.orthoHalf = Math.max(10, this.dist * Math.tan(20 * DEG));
    if (v === 'persp' && ORTHO_VIEWS.has(prev) && prev !== 'game' && prev !== 'cam') this.dist = Math.max(30, this.orthoHalf / Math.tan(20 * DEG));
    this.view = v;
    M.setUi({ scView: v, scCamPose: this.camPose });
    this._sig = '';
    this.sync();
  }
  perspective() { this.pitch = 55 * DEG; this.yaw = 0; this.setView('persp'); this.dirty = true; }
  topDown() { this.setView('top'); this.dirty = true; }

  // fit a THREE.Box3 (three space)
  fitBox(box, pad = 1.15) {
    if (!box || box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3());
    const s = box.getSize(new THREE.Vector3());
    this.target.copy(c);
    if (this.view === 'persp') {
      const span = Math.max(12, s.x, s.z, s.y * 1.2);
      this.dist = Math.max(15, span * 0.7 * pad / Math.tan(20 * DEG));
    } else if (this.view !== 'game' && this.view !== 'cam') {
      const a = (this.w || 1) / (this.h || 1);
      const dims = { top: [s.x, s.z], front: [s.x, s.y], side: [s.z, s.y] }[this.view];
      this.orthoHalf = Math.max(6, pad * 0.5 * Math.max(dims[1], dims[0] / a));
    }
    this.dirty = true;
  }

  // fit a list of unity points (or routes + trees when omitted) — V1 API
  fit(points) {
    const box = new THREE.Box3();
    if (points && points.length) points.forEach((p) => box.expandByPoint(toV(p.pos || p)));
    else {
      for (const n of this.model.nodes) if (n.model) box.expandByPoint(toV(n.world.pos));
    }
    if (box.isEmpty()) return;
    const s = box.getSize(new THREE.Vector3());
    if (s.x < 24) box.expandByVector(new THREE.Vector3((24 - s.x) / 2, 0, 0));
    if (s.z < 24) box.expandByVector(new THREE.Vector3(0, 0, (24 - s.z) / 2));
    box.min.y = 0; box.max.y = 0;
    this.fitBox(box, this.view === 'persp' ? 1 : 1.4);
  }

  nodeBox(ids) {
    const box = new THREE.Box3();
    for (const id of ids) {
      const o = this.world?.getNodeObject(id);
      if (!o) continue;
      o.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(o);
      if (b.isEmpty()) b.setFromCenterAndSize(new THREE.Vector3().setFromMatrixPosition(o.matrixWorld), new THREE.Vector3(2, 2, 2));
      box.union(b);
    }
    return box;
  }
  focusNodes(ids) {
    if (this.view === 'game' || this.view === 'cam') this.setView('persp');
    const box = this.nodeBox(ids);
    if (box.isEmpty()) return;
    const s = box.getSize(new THREE.Vector3());
    if (Math.max(s.x, s.y, s.z) < 8) box.expandByScalar(4);
    this.fitBox(box, 1.6);
  }
  focusSelection() {
    const sel = M.sel;
    if (sel && sel.kind === 'camera') { const p = this._camHelperPos(sel.id); if (p) this.fitBox(new THREE.Box3().setFromCenterAndSize(p, new THREE.Vector3(60, 60, 60))); return; }
    const ids = selNodes(this.model, sel);
    if (ids.length) this.focusNodes(ids); else this.fitScene();
  }
  fitScene() {
    if (this.view === 'game' || this.view === 'cam') this.setView('persp');
    const box = new THREE.Box3();
    const lo = M.level.layout || {};
    for (const p of [...(lo.slots || []), ...(lo.gates || [])].map((x) => x.pos).filter(Array.isArray)) box.expandByPoint(toV(p)); // SHELL: the airport
    if (box.isEmpty()) for (const n of this.model.nodes) if (n.layer === 'gameplay' && n.model) box.expandByPoint(toV(n.world.pos));
    if (box.isEmpty()) return this.fit();
    box.min.y = 0; box.max.y = 10;
    this.fitBox(box.expandByScalar(15), 1.1);
  }

  // validation jump (V1 API)
  focusEntity(kind, id) {
    const nid = nodeOfSel(this.model, { kind, id });
    if (nid) return this.focusNodes([nid]);
    const lo = M.level.layout || {};
    const e = [...(lo.slots || []), ...(lo.gates || [])].find((x, i) => x.id === id || `${kind}${i}` === id);
    if (e && Array.isArray(e.pos)) this.fit([[e.pos[0] - 12, 0, e.pos[2] - 12], [e.pos[0] + 12, 0, e.pos[2] + 12]]);
  }
  focusRoute() {}

  groundAt(x, y) {
    this._updateCam();
    this.raycaster.setFromCamera(this._ndc(x, y), this.camera);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.ground, hit)) return null;
    return fromV(hit);
  }
  _ndc(x, y) { return new THREE.Vector2((x / this.w) * 2 - 1, -(y / this.h) * 2 + 1); }
  project(p) {
    this._updateCam();
    const v = toV(p).project(this.camera);
    return [(v.x + 1) / 2 * this.w, (1 - v.y) / 2 * this.h];
  }
  projectV(v) { const q = v.clone().project(this.camera); return [(q.x + 1) / 2 * this.w, (1 - q.y) / 2 * this.h, q.z]; }

  // MAP tab: another map's env (scene graph). The world is dropped; the next sync() builds it from the current level.
  setEnv(env) {
    if (env === this.env) return;
    this.env = env;
    ctx.env = env;
    this.model = sceneModel(env);
    if (this.world) { this.scene.remove(this.world.root); this.world.dispose(); this.world = null; this.pickables = []; this._pickCache = null; }
    this._lastLevel = null;
  }

  // ---------- world <- level ----------
  _applyLevel(level) {
    const t0 = performance.now();
    if (!this.world) {
      this.world = createWorld({ scene: this.scene, level, bank: this.bank, mode: 'edit', env: this.env });
      if (!this.world.root.parent) this.scene.add(this.world.root);
      this._afterBuild(level);
      this.stats.builds++;
      this.stats.lastBuildMs = Math.round(performance.now() - t0);
      return;
    }
    const prev = this._lastLevel;
    const addKey = (l) => JSON.stringify((l.addedNodes || []).map((a) => [a.id, a.model, a.parentId]));
    if (addKey(prev) !== addKey(level)) return this._rebuild(level, t0);
    const po = prev.sceneOverrides || {}, no = level.sceneOverrides || {};
    const changed = [...new Set([...Object.keys(po), ...Object.keys(no)])].filter((k) => JSON.stringify(po[k]) !== JSON.stringify(no[k]));
    const addedChanged = (level.addedNodes || []).filter((a, i) => JSON.stringify(a) !== JSON.stringify(prev.addedNodes[i]));
    if (!changed.length && !addedChanged.length) {
      return;
    }
    const byIdx = (a, b) => (this.model.byId.get(a)?.index ?? 1e9) - (this.model.byId.get(b)?.index ?? 1e9);
    for (const id of changed.sort(byIdx)) {
      const n = this.model.byId.get(id);
      if (!n) continue;
      this.world.setNodeTransform(id, { pos: n.local.pos, rot: n.local.rot, scale: n.local.scale, hidden: !!no[id]?.hidden }, { space: 'local' });
    }
    for (const id of Object.keys(no).sort(byIdx)) {
      const o = no[id];
      if (this.model.byId.has(id) && (o.pos || o.rot || o.scale)) this.world.setNodeTransform(id, { pos: o.pos, rot: o.rot, scale: o.scale });
    }
    for (const a of addedChanged) this.world.setNodeTransform(a.id, { pos: a.pos, rot: a.rot || [0, 0, 0, 1], scale: a.scale || [1, 1, 1], hidden: !!a.hidden }, { space: 'local' });
    this.waterlineDue = performance.now() + 180;
    this.stats.incremental++;
  }
  _rebuild(level, t0 = performance.now()) {
    this.world.setLevel(level);
    this._afterBuild(level);
    this.stats.builds++;
    this.stats.lastBuildMs = Math.round(performance.now() - t0);
  }
  _afterBuild(level) {
    this.pickables = this.world.pickables();
    this.world.root.traverse((o) => {
      if (o.isLight) { o.layers.enableAll(); return; }
      if (!o.isMesh) return;
      let p = o, layer = null;
      while (p && !layer) { layer = p.userData?.layer || (p.userData?.added ? 'props' : null); p = p.parent; }
      o.layers.set(LAYER_BIT[layer || 'props'] || LAYER_BIT.props);
      if (o.userData.marker) o.userData.anchorMarker = true;
    });
    for (const a of level.addedNodes || []) if (a.hidden) this.world.setNodeTransform(a.id, { hidden: true }, { space: 'local' });
    this._pickCache = null;
  }

  // ---------- sync from store ----------
  sync() {
    const level = M.level;
    if (!level) return;
    const levelChanged = level !== this._lastLevel;
    if (levelChanged) {
      this._applyLevel(level);
      this._lastLevel = level;
    }
    const ui = M.ui;
    if (ui.scView && ui.scView !== this.view) { this.view = ui.scView; this.camPose = ui.scCamPose || this.camPose; }
    if (ui.scCamPose && ui.scCamPose !== this.camPose) this.camPose = ui.scCamPose;
    const sig = JSON.stringify([M.sel, M.tool, M.orientation, ui.frame, ui.aspect, ui.scLayers, ui.scGizmo, ui.scSpace, ui.scSnap, ui.scRouteHide, ui.scRouteColors,
      ui.scArrows, ui.scOutside, ui.tab, this.view, this.camPose, M.workspace, ctx.warnT]);
    if (levelChanged || sig !== this._sig) {
      this._sig = sig;
      this._applyLayers();
      this._rebuildRoutes();
      this._rebuildGizmos();
      this._rebuildFrame();
      this._rebuildCameras();
      this._rebuildAnchors();
      this._updateSelBox();
      this._attachGizmo();
      this._rebuildOutside();
    }
    this.dirty = true;
  }

  _applyLayers() {
    const L = this.layers;
    let mask = 1;
    for (const [k, bit] of Object.entries(LAYER_BIT)) if (L[k] !== false) mask |= 1 << bit;
    this.persp.layers.mask = mask;
    this.ortho.layers.mask = mask;
    this.raycaster.layers.mask = mask;
    this.grid.visible = !!(L.grid || M.ui.grid);
    this.routeGroup.visible = L.routes !== false;
    this.anchorGroup.visible = L.anchors !== false;
    if (this.world) this.world.root.traverse((o) => { if (o.userData.anchorMarker) o.visible = L.anchors !== false; });
  }

  // ---------- airport layout overlay (level.layout) ----------
  _rebuildRoutes() {
    for (const o of this.routeGroup.children) o.traverse(disposeObj);
    this.routeGroup.clear();
    if (this.layers.routes === false || this.view === 'game') return;
    const g = layoutOverlay(M.level.layout);
    g.traverse((o) => o.layers.enableAll());
    this.routeGroup.add(g);
  }

  // ---------- focus dot + selection label ----------
  _rebuildGizmos() {
    for (const o of this.gizmoGroup.children) disposeObj(o);
    this.gizmoGroup.clear();
    this.scaled = this.scaled.filter((o) => !o.userData.gizmo);
    this._dropLabels('entity');
    if (M.ui.frame && this.view !== 'game' && this.view !== 'cam') {
      const lay = layoutOf(M.orientation);
      const c = new THREE.Mesh(new THREE.CircleGeometry(1, 20), new THREE.MeshBasicMaterial({ color: 0x38e58f, side: THREE.DoubleSide, depthTest: false }));
      c.rotation.x = -Math.PI / 2;
      c.position.copy(toV([lay.focus[0], 0, lay.focus[1]])).setY(0.8);
      c.renderOrder = 6;
      c.userData.gizmo = true;
      this.gizmoGroup.add(c);
      this.scaled.push(c);
    }
    const ids = selNodes(this.model, M.sel);
    if (ids.length === 1 && this.world) {
      const o = this.world.getNodeObject(ids[0]);
      if (o) {
        const b = this.nodeBox(ids);
        const top = b.isEmpty() ? new THREE.Vector3().setFromMatrixPosition(o.matrixWorld) : new THREE.Vector3((b.min.x + b.max.x) / 2, b.max.y, (b.min.z + b.max.z) / 2);
        this._label('entity', fromV(top), o.name || ids[0], 'entity');
      }
    }
  }

  _updateSelBox() {
    this.selBox.visible = false;
    for (const b of this.extraBoxes.children) b.geometry.dispose();
    this.extraBoxes.clear();
    const ids = selNodes(this.model, M.sel);
    if (!ids.length || !this.world) return;
    const first = this.nodeBox([ids[0]]);
    if (!first.isEmpty()) {
      this.selBox.box.copy(first.expandByScalar(0.3));
      this.selBox.visible = true;
    }
    for (const id of ids.slice(1, 200)) {
      const b = this.nodeBox([id]);
      if (b.isEmpty()) continue;
      const h = new THREE.Box3Helper(b.expandByScalar(0.3), 0x46e6ff);
      h.material.depthTest = false;
      h.renderOrder = 7;
      this.extraBoxes.add(h);
    }
  }

  // ---------- game frame (ground footprint of the game camera) ----------
  frameRect(o = M.orientation) {
    const lay = layoutOf(o);
    const aspectName = this.aspectName(o);
    const A = FRAME_ASPECTS[aspectName] || 9 / 16;
    const cam = airportCamera(M.level, A, o);
    const rc = new THREE.Raycaster();
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => {
      rc.setFromCamera(new THREE.Vector2(x, y), cam);
      const hit = new THREE.Vector3();
      rc.ray.intersectPlane(this.ground, hit);
      return [hit.x, -hit.z];
    });
    const xs = corners.map((c) => c[0]), zs = corners.map((c) => c[1]);
    const width = Math.max(...xs) - Math.min(...xs), depth = Math.max(...zs) - Math.min(...zs);
    return { corners, center: [(Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...zs) + Math.min(...zs)) / 2], depth, width, ortho: cam.top, aspectName, cam };
  }

  _rebuildFrame() {
    for (const o of this.frameGroup.children) disposeObj(o);
    this.frameGroup.clear();
    this.lineMats = this.lineMats.filter((m) => !m.userData.frame);
    this._dropLabels('frame');
    const inCam = this.view === 'game' || this.view === 'cam';
    this.frameEl.hidden = !inCam;
    if (inCam) return;
    const camTab = M.ui.tab === 'camera' || (M.sel && M.sel.kind === 'camera');
    if (!M.ui.frame && !camTab) return;
    const f = this.frameRect();
    const pts = f.corners.map((c) => toV([c[0], 0, c[1]]).setY(0.9));
    const geo = new LineGeometry();
    geo.setPositions([...pts, pts[0]].flatMap((v) => [v.x, v.y, v.z]));
    const mat = new LineMaterial({ color: 0xffffff, linewidth: 3, depthTest: false, transparent: true });
    mat.userData.frame = true;
    mat.resolution.set(this.w || 1, this.h || 1);
    this.lineMats.push(mat);
    const line = new Line2(geo, mat);
    line.renderOrder = 6;
    this.frameGroup.add(line);
    const drag = M.level.view.camera && M.level.view.camera.drag;
    const camX = M.level.view.camera.gameplay.pos[0];
    const zs = f.corners.map((c) => c[1]);
    if (drag && Number.isFinite(drag.minX) && Number.isFinite(drag.maxX)) {
      const off = f.center[0] - camX;
      const x0 = drag.minX + off - f.width / 2, x1 = drag.maxX + off + f.width / 2;
      // minY/maxY (drag along world Z) bound the sweep in depth; unset keeps the frame's own depth extent
      const offZ = f.center[1] - M.level.view.camera.gameplay.pos[2];
      const hasY = Number.isFinite(drag.minY) && Number.isFinite(drag.maxY);
      const z0 = hasY ? drag.minY + offZ - f.depth / 2 : Math.min(...zs), z1 = hasY ? drag.maxY + offZ + f.depth / 2 : Math.max(...zs);
      const gpc = M.level.view.camera.gameplay;
      const box = drag.rotated === true // oriented box (drag.rotated): rotated by the camera yaw around the framed ground point
        ? rotatedBoxCorners(drag, dragYaw(drag, gpc.rot[1]), f.center[0], f.center[1], ...yawHalfExtents(f.corners, f.center, dragYaw(drag, gpc.rot[1])), gpc.pos[0], gpc.pos[2]) // frame/focus/pos z are all unity z (toV flips it): same frame as the runtime clamp
        : [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]];
      const rp = box.map((c) => toV([c[0], 0, c[1]]).setY(0.85));
      const rl = new THREE.Line(new THREE.BufferGeometry().setFromPoints(rp), new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 2, gapSize: 2, transparent: true, opacity: 0.85, depthTest: false }));
      rl.renderOrder = 6;
      rl.computeLineDistances();
      this.frameGroup.add(rl);
      this._label('frame:pan', [x1, 0, z1], t('view.panRange'), 'frame');
    }
    const ori = M.orientation === 'landscape' ? ts('view.landscape') : ts('view.portrait');
    this._label('frame', [f.center[0], 0, Math.min(...zs)], `${ori} ${f.aspectName} · ortho ${f.ortho}`, 'frame');
  }

  // ---------- camera helpers ----------
  _camHelperPos(pose) {
    const c = M.level.view.camera || {};
    const p = pose === 'intro' ? (c.intro?.startPoint || M.level.layout?.camera?.start?.pos) : pose === 'outro' ? outroAnchor(M.level).point : c.gameplay?.pos;
    return p ? toV(p) : null;
  }
  _rebuildCameras() {
    for (const o of this.camGroup.children) o.traverse(disposeObj);
    this.camGroup.clear();
    this.scaled = this.scaled.filter((o) => !o.userData.cam);
    this._dropLabels('cam');
    const show = this.layers.cameras !== false && (M.ui.tab === 'camera' || (M.sel && M.sel.kind === 'camera') || M.ui.frame);
    if (!show || this.view === 'game' || this.view === 'cam') return;
    const c = M.level.view.camera || {};
    const q = camQuat(c.gameplay?.rot);
    const COLORS = { gameplay: 0x46e6ff, intro: 0x38e58f, outro: 0xff8ad8 };
    for (const pose of ['gameplay', 'intro', 'outro']) {
      const p = this._camHelperPos(pose);
      if (!p) continue;
      const on = M.sel && M.sel.kind === 'camera' && M.sel.id === pose;
      const g = new THREE.Group();
      g.position.copy(p);
      g.quaternion.copy(q);
      const mat = new THREE.MeshBasicMaterial({ color: on ? 0xffffff : COLORS[pose], depthTest: false, transparent: true, opacity: 0.95 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.2, 2), mat);
      const lens = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.4, 4, 1, true), mat);
      lens.rotation.x = Math.PI / 2;
      lens.position.z = -1.6;
      body.renderOrder = 8;
      lens.renderOrder = 8;
      body.userData.camPose = pose;
      lens.userData.camPose = pose;
      g.add(body, lens);
      g.userData.cam = true;
      g.userData.camPose = pose;
      this.camGroup.add(g);
      this.scaled.push(g);
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
      const t1 = fwd.y < -1e-3 ? -p.y / fwd.y : 200;
      const hit = p.clone().addScaledVector(fwd, t1);
      const ray = new THREE.Line(new THREE.BufferGeometry().setFromPoints([p, hit]), new THREE.LineDashedMaterial({ color: COLORS[pose], dashSize: 3, gapSize: 2, depthTest: false, transparent: true, opacity: 0.7 }));
      ray.computeLineDistances();
      ray.renderOrder = 6;
      this.camGroup.add(ray);
      this._label('cam:' + pose, fromV(p), ts('c.' + pose), 'cam');
    }
  }

  // ---------- anchors ----------
  _rebuildAnchors() {
    for (const o of this.anchorGroup.children) disposeObj(o);
    this.anchorGroup.clear();
    this.scaled = this.scaled.filter((o) => !o.userData.anchor);
    if (this.layers.anchors === false) return;
    const geo = new THREE.OctahedronGeometry(0.45);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffd54a, depthTest: false, transparent: true, opacity: 0.9 });
    for (const a of []) { // sawmill level anchors removed (airport anchors are the layout overlay)
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(toV(a.pos)).setY((a.pos[1] || 0) + 0.4);
      m.renderOrder = 4;
      m.userData.anchor = true;
      this.anchorGroup.add(m);
      this.scaled.push(m);
    }
  }

  // ---------- gameplay objects outside the game frame (portrait & landscape) ----------
  _rebuildOutside() {
    for (const b of this.outsideBoxes.children) b.geometry.dispose();
    this.outsideBoxes.clear();
    if (!this.world) return;
    const res = { portrait: [], landscape: [] };
    const KINDS = new Set(['slot', 'gate']);
    const ents = this.model.entities.filter((n) => KINDS.has(n.entity.kind));
    for (const o of ['portrait', 'landscape']) {
      const f = this.frameRect(o);
      const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(f.cam.projectionMatrix, f.cam.matrixWorldInverse));
      for (const n of ents) {
        const ob = this.world.getNodeObject(n.id);
        if (!ob || !this._visibleUp(ob)) continue;
        ob.updateMatrixWorld(true);
        const p = new THREE.Vector3().setFromMatrixPosition(ob.matrixWorld);
        if (!fr.containsPoint(p)) res[o].push(n.id);
      }
    }
    this.outside = res;
    if (!M.ui.scOutside) return;
    for (const id of res[M.orientation]) {
      const b = this.nodeBox([id]);
      if (b.isEmpty()) continue;
      const h = new THREE.Box3Helper(b.expandByScalar(0.5), 0xff5470);
      h.material.depthTest = false;
      h.renderOrder = 7;
      this.outsideBoxes.add(h);
    }
  }

  // ---------- gizmo ----------
  _gizmoTargets() {
    const sel = M.sel;
    if (!sel || M.workspace !== 'scene') return null;
    if (sel.kind === 'camera') return { camera: sel.id };
    const ids = selNodes(this.model, sel).filter((id) => this.world?.getNodeObject(id) && !flagUp(this.model, M.level, id, 'locked'));
    if (!ids.length) return null;
    const set = new Set(ids); // nodes whose ancestor is selected follow it
    const top = ids.filter((id) => {
      let n = this.model.byId.get(id);
      n = n && n.parentId ? this.model.byId.get(n.parentId) : null;
      while (n) { if (set.has(n.id)) return false; n = n.parentId ? this.model.byId.get(n.parentId) : null; }
      return true;
    });
    return { ids: top };
  }
  _attachGizmo() {
    if (this.tc.dragging) return;
    const tg = this._gizmoTargets();
    if (!tg || M.tool === 'move' || (tg.camera && (this.view === 'game' || this.view === 'cam'))) { this.tc.detach(); this._tg = null; return; }
    this._tg = tg;
    this.tc.showY = true;
    const mode = tg.camera ? (tg.camera === 'gameplay' && this.gizmoMode === 'rotate' ? 'rotate' : 'translate') : this.gizmoMode;
    this.tc.setMode(mode);
    this.tc.setSpace(tg.camera ? 'local' : (M.ui.scSpace || 'world'));
    const snap = M.ui.scSnap || {};
    this.tc.setTranslationSnap(snap.on ? Number(snap.grid) || 1 : null);
    this.tc.setRotationSnap(snap.on ? (Number(snap.angle) || 15) * DEG : null);
    this.tc.setScaleSnap(snap.on ? Number(snap.scale) || 0.1 : null);
    this.pivot.scale.set(1, 1, 1);
    if (tg.camera) {
      const p = this._camHelperPos(tg.camera);
      if (!p) { this.tc.detach(); return; }
      this.pivot.position.copy(p);
      this.pivot.quaternion.copy(camQuat(M.level.view.camera.gameplay.rot));
    } else if (tg.ids.length === 1) {
      const o = this.world.getNodeObject(tg.ids[0]);
      o.updateMatrixWorld(true);
      const pos = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
      o.matrixWorld.decompose(pos, q, s);
      this.pivot.position.copy(pos);
      this.pivot.quaternion.copy(q);
    } else {
      const c = new THREE.Vector3();
      for (const id of tg.ids) { const o = this.world.getNodeObject(id); o.updateMatrixWorld(true); c.add(new THREE.Vector3().setFromMatrixPosition(o.matrixWorld)); }
      this.pivot.position.copy(c.multiplyScalar(1 / tg.ids.length));
      this.pivot.quaternion.identity();
    }
    this.pivot.updateMatrixWorld(true);
    if (this.tc.object !== this.pivot) this.tc.attach(this.pivot);
    this.dirty = true;
  }
  _gizmoStart() {
    const tg = this._tg;
    if (!tg) return;
    this.pivot.updateMatrixWorld(true);
    this._g = { P0i: this.pivot.matrixWorld.clone().invert(), W: new Map(), mode: this.tc.mode, D: null };
    if (tg.ids) for (const id of tg.ids) { const o = this.world.getNodeObject(id); o.updateMatrixWorld(true); this._g.W.set(id, o.matrixWorld.clone()); }
  }
  _gizmoMove() {
    const g = this._g;
    if (!g) return;
    this.pivot.updateMatrixWorld(true);
    const D = new THREE.Matrix4().multiplyMatrices(this.pivot.matrixWorld, g.P0i);
    g.D = D;
    for (const [id, W] of g.W) this.world.setNodeTransform(id, toUnityTRS(new THREE.Matrix4().multiplyMatrices(D, W)));
    if (this._tg?.camera) {
      const cg = this.camGroup.children.find((o) => o.userData.camPose === this._tg.camera);
      if (cg) { cg.position.copy(this.pivot.position); cg.quaternion.copy(this.pivot.quaternion); }
    }
    this._updateSelBox();
    this.dirty = true;
  }
  _gizmoEnd() {
    const g = this._g;
    this._g = null;
    if (!g || !g.D || isIdentity(g.D)) return;
    const tg = this._tg;
    if (tg.camera) {
      const p = fromV(this.pivot.position);
      const q = this.pivot.quaternion;
      const rot = eulerFromQuat([-q.x, -q.y, q.z, q.w]);
      setCameraPose(tg.camera, tg.camera === 'gameplay' ? { pos: g.mode === 'rotate' ? null : p, rot: g.mode === 'rotate' ? rot : null } : { pos: p });
      return;
    }
    this.applyMatrix(g.D, [...g.W.keys()], { translate: K.move, rotate: K.rotate, scale: K.scale }[g.mode] || K.move, g.W);
  }
  // applies a three-space matrix D (world) to nodes and commits ONE step; used by the gizmo and tests
  applyMatrix(D, ids, label = K.move, W0 = null) {
    const list = ids.map((id) => {
      let W = W0 && W0.get(id);
      if (!W) { const o = this.world.getNodeObject(id); o.updateMatrixWorld(true); W = o.matrixWorld.clone(); }
      return { id, ...toUnityTRS(new THREE.Matrix4().multiplyMatrices(D, W)), from: W0 ? toUnityTRS(W) : undefined };
    });
    return setTransforms(list, label);
  }

  // ---------- labels ----------
  _label(key, p, text, cls) {
    this.dirty = true; // a new or moved label is placed by the next frame (placeLabels runs in render)
    let el = this.labels.get(key);
    if (!el) {
      el = document.createElement('div');
      el.className = 'vx-lbl vx-lbl-' + cls;
      this.labelLayer.appendChild(el);
      this.labels.set(key, el);
    }
    el.textContent = text;
    el._p = p;
  }
  _dropLabels(cls) {
    for (const [k, el] of this.labels) if (el.classList.contains('vx-lbl-' + cls)) { el.remove(); this.labels.delete(k); }
  }

  // ---------- render ----------
  render() {
    this.dirty = false;
    this.world?.update(performance.now() * .001);
    this._updateCam();
    const cam = this.camera;
    // world units per marker unit: ~11.5 px on screen in every view
    const k = cam.isPerspectiveCamera ? this.dist * 0.012 : (cam.top - cam.bottom) / (this.h || 1) * 11.5;
    for (const o of this.scaled) {
      let s = o.userData.arrow ? k * 0.6 : k;
      if (cam.isPerspectiveCamera && o.userData.cam) s = Math.max(1, cam.position.distanceTo(o.position) * 0.014);
      o.scale.setScalar(s);
    }
    this.renderer.render(this.scene, cam);
    for (const [, el] of this.labels) {
      const [x, y, z] = this.projectV(toV(el._p));
      el.style.display = z > 1 ? 'none' : '';
      el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translateX(-50%)`;
    }
    if (!this.frameEl.hidden && this._frame) {
      const f = this._frame;
      Object.assign(this.frameEl.style, { left: f.x + 'px', top: f.y + 'px', width: f.w + 'px', height: f.h + 'px' });
      const ori = M.orientation === 'landscape' ? ts('view.landscape') : ts('view.portrait');
      const name = this.view === 'cam' ? ts('c.' + this.camPose) : ts(K.game);
      this.frameLbl.textContent = this.view === 'game' ? `${name} · ${ori} ${this.aspectName()}` : `${name} · ${ori} ${this.aspectName()} · ortho ${f.pose.size}`;
    }
  }

  // ---------- picking ----------
  _visibleUp(o) { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; }
  // node id under the cursor: pick root (entity root or small prefab group) unless exact; skips hidden, locked and
  // disabled layers; ground meshes need exact (Alt+click) so a click on empty terrain clears the selection
  pickNode(x, y, { exact = false } = {}) {
    if (!this.world) return null;
    this._updateCam();
    this.raycaster.setFromCamera(this._ndc(x, y), this.camera);
    const hits = this.raycaster.intersectObject(this.world.root, true);
    for (const h of hits) {
      if (!h.object.isMesh || !this._visibleUp(h.object)) continue;
      let id = null;
      for (let p = h.object; p && !id; p = p.parent) if (p.userData && p.userData.node && (this.model.byId.has(p.userData.node) || p.userData.added)) id = p.userData.node;
      if (!id) continue;
      const n = this.model.byId.get(id);
      if (n && !exact && n.layer === 'ground') continue;
      const pick = n ? (exact ? n : n.pickRoot) : null;
      const pid = pick ? pick.id : id;
      if (flagUp(this.model, M.level, pid, 'locked')) continue;
      return pid;
    }
    return null;
  }
  _pickEntity(x, y) {
    const id = this.pickNode(x, y);
    const n = id && this.model.byId.get(id);
    if (!n || !n.entity) return null;
    return { kind: SEL_KIND[n.entity.kind] || n.entity.kind, id: n.entity.id, name: n.name, node: n.id };
  }
  _pickCamera(x, y) {
    if (!this.camGroup.children.length) return null;
    this._updateCam();
    this.raycaster.setFromCamera(this._ndc(x, y), this.camera);
    const saved = this.raycaster.layers.mask;
    this.raycaster.layers.enableAll();
    const hits = this.raycaster.intersectObject(this.camGroup, true);
    this.raycaster.layers.mask = saved;
    for (const h of hits) if (h.object.userData.camPose) return h.object.userData.camPose;
    return null;
  }
  _pickFocus(x, y) {
    if (!M.ui.frame || this.view === 'game' || this.view === 'cam') return false;
    const lay = layoutOf(M.orientation);
    const [sx, sy] = this.project([lay.focus[0], 0, lay.focus[1]]);
    return Math.hypot(sx - x, sy - y) <= 16;
  }
  _local(e) { const r = this.canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }

  // pick roots whose bounds centre is inside a screen rectangle (rubber band)
  nodesInRect(x0, y0, x1, y1) {
    const ax = Math.min(x0, x1), bx = Math.max(x0, x1), ay = Math.min(y0, y1), by = Math.max(y0, y1);
    if (!this._pickCache) this._pickCache = [...new Set(this.model.nodes.filter((n) => n.model).map((n) => n.pickRoot.id))];
    const L = this.layers;
    const out = [];
    this._updateCam();
    for (const id of this._pickCache.concat((M.level.addedNodes || []).map((a) => a.id))) {
      const n = this.model.byId.get(id);
      if (n && (n.layer === 'ground' || L[n.layer] === false)) continue;
      const o = this.world.getNodeObject(id);
      if (!o || !this._visibleUp(o) || flagUp(this.model, M.level, id, 'locked')) continue;
      const b = new THREE.Box3().setFromObject(o);
      if (b.isEmpty()) continue;
      const [sx, sy, sz] = this.projectV(b.getCenter(new THREE.Vector3()));
      if (sz <= 1 && sx >= ax && sx <= bx && sy >= ay && sy <= by) out.push(id);
    }
    return out;
  }

  selectNode(id, { toggle = false } = {}) {
    if (!id) { if (!toggle) M.setSel(null); return; }
    const cur = selNodes(this.model, M.sel);
    let ids = [id];
    if (toggle) {
      ids = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
      if (!ids.length) { M.setSel(null); return; }
    }
    const primary = ids.includes(id) ? id : ids[0];
    M.setSel(selFor(this.model, M.level, primary, ids.length > 1 ? [primary, ...ids.filter((x) => x !== primary)] : null));
  }

  // ---------- pointer ----------
  _down(e) {
    const [x, y] = this._local(e);
    this.canvas.focus({ preventScroll: true });
    if (this.tc.dragging) { this.drag = { id: e.pointerId, gizmo: true }; return; }
    this.canvas.setPointerCapture(e.pointerId);
    const tool = M.tool;
    const orbit = e.button === 1 || e.button === 2 || (e.altKey && e.button === 0);
    const sel = M.sel;
    const d = { id: e.pointerId, x0: x, y0: y, x, y, moved: false, button: e.button, orbit, shift: e.shiftKey, alt: e.altKey, startGround: this.groundAt(x, y) };
    if (!orbit && e.button === 0) {
      d.hitFocus = this._pickFocus(x, y);
      if (tool === 'move' && !d.hitFocus) d.node = this.pickNode(x, y);
      d.band = tool === 'select' && e.shiftKey;
    }
    this.drag = d;
  }

  _move(e) {
    const [x, y] = this._local(e);
    if (this.onCursor) this.onCursor(this.groundAt(x, y));
    const d = this.drag;
    if (!d || d.id !== e.pointerId || d.gizmo) return;
    if (!d.moved && Math.hypot(x - d.x0, y - d.y0) <= CLICK_PX) return;
    d.moved = true;
    const dx = x - d.x, dy = y - d.y;
    d.x = x; d.y = y;
    if (d.orbit) {
      if (this.view === 'persp') {
        this.yaw -= dx * 0.006;
        this.pitch = Math.max(5 * DEG, Math.min(89 * DEG, this.pitch + dy * 0.005));
      } else this._panPx(dx, dy);
    } else if (d.band) {
      Object.assign(this.bandEl.style, { left: Math.min(d.x0, x) + 'px', top: Math.min(d.y0, y) + 'px', width: Math.abs(x - d.x0) + 'px', height: Math.abs(y - d.y0) + 'px' });
      this.bandEl.hidden = false;
    } else if (d.hitFocus) {
      const g = this.groundAt(x, y);
      if (g && d.startGround) this._moveGameplay(d, g[0] - d.startGround[0], g[2] - d.startGround[2]);
    } else if (this.view === 'game' || (this.view === 'cam' && this.camPose === 'gameplay')) {
      // Both points use the current camera so live edits cannot feed back into the drag.
      const start = this.groundAt(d.x0, d.y0), end = this.groundAt(x, y);
      if (start && end) this._moveGameplay(d, start[0] - end[0], start[2] - end[2]);
    } else if (d.node && M.tool === 'move') {
      // move tool: drag the object(s) on the ground plane (live preview), ONE undo step on release
      if (!d.W) {
        const inSel = selNodes(this.model, M.sel).includes(d.node);
        if (!inSel) this.selectNode(d.node);
        const ids = inSel ? (this._gizmoTargets()?.ids || [d.node]) : [d.node];
        d.W = new Map(ids.map((id) => { const o = this.world.getNodeObject(id); o.updateMatrixWorld(true); return [id, o.matrixWorld.clone()]; }));
      }
      const g = this.groundAt(x, y);
      if (g && d.startGround) {
        d.delta = new THREE.Matrix4().makeTranslation(g[0] - d.startGround[0], 0, -(g[2] - d.startGround[2]));
        for (const [id, W] of d.W) this.world.setNodeTransform(id, toUnityTRS(new THREE.Matrix4().multiplyMatrices(d.delta, W)));
        this._updateSelBox();
      }
    } else {
      this._pan(d, x, y, dx, dy);
    }
    this.dirty = true;
  }

  _moveGameplay(d, dx, dz) {
    if (!d.session) d.session = M.drag(ts('scene.camera'));
    d.session.update((l) => {
      const cam = l.view.camera;
      cam.gameplay.pos[0] += dx;
      cam.gameplay.pos[2] += dz;
      for (const layout of Object.values(l.view.layouts)) {
        layout.focus[0] += dx;
        layout.focus[1] += dz;
      }
      for (const [key, delta] of [['minX', dx], ['maxX', dx], ['minY', dz], ['maxY', dz]]) {
        if (Number.isFinite(cam.drag?.[key])) cam.drag[key] += delta;
      }
    });
  }

  _panPx(dx, dy) {
    if (this.view === 'game' || this.view === 'cam') return;
    const cam = this.camera;
    const k = (cam.top - cam.bottom) / (this.h || 1);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    this.target.addScaledVector(right, -dx * k).addScaledVector(up, dy * k);
    this.dirty = true;
  }
  _pan(d, x, y, dx, dy) {
    if (this.view === 'game' || this.view === 'cam') return;
    if (this.view !== 'persp' && this.view !== 'top') return this._panPx(dx, dy);
    if (!d.startGround) return;
    const g = this.groundAt(x, y);
    if (!g) return;
    this.target.x += d.startGround[0] - g[0];
    this.target.z += -(d.startGround[2] - g[2]);
    this.dirty = true;
  }

  _up(e) {
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return;
    this.drag = null;
    if (d.gizmo) return;
    if (d.session) { d.session.end(); return; }
    if (d.band) {
      this.bandEl.hidden = true;
      if (d.moved) {
        const ids = this.nodesInRect(d.x0, d.y0, d.x, d.y);
        const all = [...new Set([...selNodes(this.model, M.sel), ...ids])];
        if (all.length) M.setSel(selFor(this.model, M.level, all[0], all.length > 1 ? all : null)); else M.setSel(null);
        return;
      }
    }
    if (d.W) {
      if (d.delta) setTransforms([...d.W].map(([id, W]) => ({ id, pos: toUnityTRS(new THREE.Matrix4().multiplyMatrices(d.delta, W)).pos, from: toUnityTRS(W) })), K.move);
      return;
    }
    if (d.moved || d.orbit) return;
    const [x, y] = this._local(e);
    this._click(x, y, d);
  }

  _cancel() {
    const d = this.drag;
    this.drag = null;
    this.bandEl.hidden = true;
    if (d && d.session) d.session.cancel();
    if (d && d.W) this._rebuild(M.level);
  }

  _click(x, y, d) {
    if (d.hitFocus) return;
    const cam = this._pickCamera(x, y);
    if (cam) { M.setSel({ kind: 'camera', id: cam }); return; }
    const id = this.pickNode(x, y, { exact: d.alt });
    if (id) { this.selectNode(id, { toggle: d.shift }); return; }
    if (!d.shift) M.setSel(null);
  }

  _wheel(e) {
    e.preventDefault();
    if (this.view === 'game' || this.view === 'cam') return;
    const [x, y] = this._local(e);
    const f = Math.exp(Math.max(-240, Math.min(240, e.deltaY)) * (e.ctrlKey ? 0.0025 : 0.0015));
    if (this.view === 'persp') {
      const g = this.groundAt(x, y);
      const old = this.dist;
      this.dist = Math.max(8, Math.min(2500, this.dist * f));
      const k = 1 - this.dist / old;
      if (g) { this.target.x += (g[0] - this.target.x) * k; this.target.z += (-g[2] - this.target.z) * k; }
    } else {
      this._updateCam();
      const n = this._ndc(x, y);
      const before = new THREE.Vector3(n.x, n.y, 0).unproject(this.ortho);
      this.orthoHalf = Math.max(3, Math.min(1500, this.orthoHalf * f));
      this._updateCam();
      const after = new THREE.Vector3(n.x, n.y, 0).unproject(this.ortho);
      this.target.add(before.sub(after));
    }
    this.dirty = true;
  }

  // ground point (unity) at the centre of the view
  viewCenterGround() { return this.groundAt(this.w / 2, this.h / 2) || fromV(this.target); }

  // test/debug hooks
  nodeScreen(id) {
    const b = this.nodeBox([id]);
    if (b.isEmpty()) return null;
    this._updateCam();
    const [x, y] = this.projectV(b.getCenter(new THREE.Vector3()));
    return [x, y];
  }
  isAddedNode(id) { return isAdded(M.level, id); }
}

function isIdentity(m) { const e = m.elements, I = new THREE.Matrix4().elements; return e.every((v, i) => Math.abs(v - I[i]) < 1e-9); }

function disposeObj(o) {
  if (o.geometry) o.geometry.dispose();
  if (o.material) o.material.dispose();
}

export { fromV, toV, unityTRS };
