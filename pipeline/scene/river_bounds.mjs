// SCENE-R7 bounds check: every decor item's Studio world AABB (the runtime chain: sceneMatrix(pos, rot, scale) x GLB node
// world x mesh box, then back to Unity world through the level frame) against the Unity Renderer.bounds of its source object
// (data/scene_river_unity_all.json). Mesh boxes are the GLB POSITION accessor min/max (same as Unity's mesh bounds).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { sceneMatrix } from '../../src/runtime/river/scene_objects.js';
import { buildRiverLevel, sceneToLevel, meshOffsetW, ROOT_POS, ROOT_YAW, FLOOR_Y } from './river_level.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const NORM = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
const normName = (n) => String(n || '').replace(/\./g, '');

// GLB -> [{ name, world: Matrix4 (node chain from the scene root), box: Box3 (mesh local) }] for every mesh node
export function glbMeshes(file) {
  const b = fs.readFileSync(file);
  const j = JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12)));
  const local = (nd) => (nd.matrix ? new THREE.Matrix4().fromArray(nd.matrix)
    : new THREE.Matrix4().compose(new THREE.Vector3(...(nd.translation || [0, 0, 0])), new THREE.Quaternion(...(nd.rotation || [0, 0, 0, 1])), new THREE.Vector3(...(nd.scale || [1, 1, 1]))));
  const boxOf = (mi) => {
    const box = new THREE.Box3();
    for (const p of j.meshes[mi].primitives) {
      const a = j.accessors[p.attributes.POSITION];
      if (!a || !a.min) continue;
      const k = a.normalized ? NORM[a.componentType] || 1 : 1;
      box.expandByPoint(new THREE.Vector3(...a.min.map((v) => (a.normalized ? Math.max(v / k, -1) : v))));
      box.expandByPoint(new THREE.Vector3(...a.max.map((v) => v / k)));
    }
    return box;
  };
  const out = [];
  const visit = (i, parentM) => {
    const nd = j.nodes[i];
    const m = new THREE.Matrix4().multiplyMatrices(parentM, local(nd));
    if (nd.mesh !== undefined) out.push({ name: nd.extras?.originalName ?? nd.name ?? '', world: m, box: boxOf(nd.mesh) });
    for (const c of nd.children || []) visit(c, m);
  };
  for (const r of j.scenes[j.scene ?? 0].nodes) visit(r, new THREE.Matrix4());
  return out;
}

// three-world point (decor group space) -> Unity world point (inverse of sceneToLevel; the three z is -Unity level z)
const inv = (() => {
  const a = (ROOT_YAW * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return (p) => { const lx = p.x, ly = p.y, lz = -p.z; const dx = c * lx + s * lz, dz = -s * lx + c * lz;
    return [dx + ROOT_POS[0], ly + ROOT_POS[1] + FLOOR_Y, dz + ROOT_POS[2]]; };
})();

// Studio Unity-world AABB of one decor item (all of its GLB mesh boxes, through the runtime matrix)
export function studioWorldBox(d, meshes) {
  const M = sceneMatrix(d.pos || [0, 0, 0], d.rot || [0, 0, 0], d.scale || [1, 1, 1]);
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  const v = new THREE.Vector3();
  for (const mesh of meshes) {
    const T = new THREE.Matrix4().multiplyMatrices(M, mesh.world);
    const bx = mesh.box;
    if (bx.isEmpty()) continue;
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? bx.max.x : bx.min.x, i & 2 ? bx.max.y : bx.min.y, i & 4 ? bx.max.z : bx.min.z).applyMatrix4(T);
      const u = inv(v);
      for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], u[k]); mx[k] = Math.max(mx[k], u[k]); }
    }
  }
  return { min: mn, max: mx };
}

// Unity Renderer.bounds (union of the object's renderers) from the dump
function unityBox(obj) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const r of obj.renderers || []) for (let k = 0; k < 3; k++) {
    mn[k] = Math.min(mn[k], r.boundsCenter[k] - r.boundsSize[k] / 2);
    mx[k] = Math.max(mx[k], r.boundsCenter[k] + r.boundsSize[k] / 2);
  }
  return { min: mn, max: mx };
}

// rows for every decor item with a Unity source that has renderers: { id, asset, layer, err: [x,y,z] (max of min/max error per axis), studio, unity }
export function decorBoundsRows(L = buildRiverLevel(), RT = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/scene_river_unity_all.json'), 'utf8'))) {
  const cache = new Map();
  const rows = [];
  for (const d of L.decor) {
    const p = d.source && d.source.replace('Map1_River#', '');
    // the Unity object of this item: same path, nearest centre (decor pos = sceneToLevel(pivot + meshOffsetW))
    let o = null, bd = Infinity;
    for (const c of RT.objects) if (p && c.path === p && c.renderers && c.renderers.length) {
      const lv = sceneToLevel(c.worldPosition.map((v, k) => v + meshOffsetW(c)[k]));
      const e = Math.hypot(lv[0] - d.pos[0], lv[1] - (d.pos[1] - (d.layer === 'road' ? 0.03 : 0)), lv[2] - d.pos[2]);
      if (e < bd) { bd = e; o = c; }
    }
    if (!o) { rows.push({ id: d.id, asset: d.asset, layer: d.layer, source: d.source, err: null, why: 'no Unity renderer' }); continue; }
    if (!cache.has(d.asset)) cache.set(d.asset, glbMeshes(path.join(ROOT, 'data/models', d.asset + '.glb')));
    let meshes = cache.get(d.asset);
    if (d.node) meshes = meshes.filter((m) => normName(m.name) === normName(d.node));
    const s = studioWorldBox(d, meshes), u = unityBox(o);
    const err = [0, 1, 2].map((k) => Math.max(Math.abs(s.min[k] - u.min[k]), Math.abs(s.max[k] - u.max[k])));
    rows.push({ id: d.id, asset: d.asset, layer: d.layer, source: d.source, active: d.active !== false, err, studio: s, unity: u, maxErr: Math.max(...err), matchDist: bd });
  }
  return rows;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const rows = decorBoundsRows();
  const withErr = rows.filter((r) => r.err);
  const worst = [...withErr].sort((a, b) => b.maxErr - a.maxErr).slice(0, 40);
  for (const r of worst) console.log(r.id, r.asset, r.layer, r.maxErr.toFixed(3), r.err.map((e) => e.toFixed(3)).join(' '), r.source.slice(-60));
  console.log(`rows ${rows.length}, with Unity renderer ${withErr.length}, >0.02 m: ${withErr.filter((r) => r.maxErr > 0.02).length}`);
}
