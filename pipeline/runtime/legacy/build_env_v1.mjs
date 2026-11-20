// Builds data/env.json (CONTRACTS §4). Environment renderers (entity === null) are grouped by
// (model, GLB node, material) for instancing. A renderer whose sub-mesh cannot be named in the GLB
// is NOT drawn whole (the model holds many props); it goes to `unplaced` and the runtime draws a
// placeholder marker. Entity-owned renderers only get a `pieces` entry (runtime attaches them).
//   node pipeline/runtime/build_env.mjs
// Inputs: data/scene_renderers.json, data/scene.json (GameObject world rot/scale), data/models/index.json,
//         data/models/*.glb (mesh node names).
// Positions/rotations stay Unity-space (metres, euler degrees R=Ry*Rx*Rz); the runtime mirrors z.
// Instance scale = Unity scale * model appliedScale (unit fix), so the runtime uses it as-is.
// shortcut: sub-mesh matched by GameObject name (trailing " (n)" stripped) against GLB node names;
//   Unity .meta has no fileID->name table, so the rest stay unplaced. Upgrade: export fileID map from Unity.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { fbxPlacement } from './fbx_roots.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));

// GLB mesh node names (JSON chunk only).
function glbNodeNames(file) {
  const b = fs.readFileSync(file);
  if (b.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB: ' + file);
  const len = b.readUInt32LE(12);
  const j = JSON.parse(b.slice(20, 20 + len).toString('utf8'));
  return new Set((j.nodes || []).filter((n) => n.mesh !== undefined && n.name).map((n) => n.name));
}

const sceneRend = read('data/scene_renderers.json');
const scene = read('data/scene.json');
const index = read('data/models/index.json');

const modelByUnity = new Map(index.models.map((m) => [m.unity, m]));
const nodeCache = new Map();
const nodesOf = (m) => {
  if (!nodeCache.has(m.id)) nodeCache.set(m.id, glbNodeNames(path.join(ROOT, m.file)));
  return nodeCache.get(m.id);
};

// Renderers carry only pos; GameObjects give rot/scale. Match ctx|path and exact pos.
const goByPath = new Map();
for (const g of scene.gameObjects) {
  const k = g.ctx + '|' + g.path;
  if (!goByPath.has(k)) goByPath.set(k, []);
  goByPath.get(k).push(g);
}
const near = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 1e-3;
function worldTRS(r) {
  const c = (goByPath.get(r.ctx + '|' + r.path) || []).filter((g) => near(g.pos, r.pos));
  return c.length ? { pos: r.pos, rot: c[0].rot, scale: c[0].scale } : null;
}

// Unity "Plane.005" is GLB "Plane005"; " (n)" is Unity's duplicate suffix.
const baseName = (n) => (n || '').replace(/ \(\d+\)$/, '').replace(/\.(?=\d)/g, '');
const r4 = (arr) => arr.map((v) => +v.toFixed(4));

const groups = new Map();
const unplaced = [];
const pieces = {};
const skippedModel = new Map();
let noTrs = 0, envCount = 0, entityUnnamed = 0, droppedLogs = 0;
for (const r of sceneRend.renderers) {
  const m = modelByUnity.get(r.mesh.path);
  if (!m) { skippedModel.set(r.mesh.path, (skippedModel.get(r.mesh.path) || 0) + 1); continue; }
  const trs = worldTRS(r);
  if (!trs) { noTrs++; continue; }
  const cand = baseName(r.subMesh && r.subMesh.fallbackName);
  const node = nodesOf(m).has(cand) ? cand : null;
  if (r.entity === null && r.name === 'LogRaw') { droppedLogs++; continue; }
  if (r.entity !== null) {
    if (!node) entityUnnamed++;
    pieces[r.id] = { model: m.id, node, local: r.entityLocal };
    continue;
  }
  const scale = r4(trs.scale.map((v) => v * (m.appliedScale ?? 1)));
  if (!node) {
    unplaced.push({ id: r.id, name: r.name, model: m.id, pos: r4(trs.pos), rot: r4(trs.rot), scale });
    continue;
  }
  const mat = (r.materials[0] && r.materials[0].name) || '';
  const key = `${m.id}|${node}|${mat}`;
  if (!groups.has(key)) groups.set(key, { model: m.id, node, mat, instances: [] });
  groups.get(key).instances.push([...r4(trs.pos), ...r4(trs.rot), ...scale]);
  envCount++;
}

// FBX model instances (machines, storage pads, buildings, layout ground, forklift/logger/truck bodies).
// Their world transform is resolved from the Unity YAML in fbx_roots.mjs; the runtime draws every mesh node
// of the model GLB under it. Entity-owned bodies (forklift, logger, truck) are stored relative to the entity.
const level = read('data/level_studio_default.json');
const P = fbxPlacement(process.env.UNITY_ROOT || 'C:/prj/LumberCity_Tool', 'Assets/Scenes/Map1_Long.unity');
const pack10 = (m) => { const t = P.trs(m); return [...t.pos, ...t.quat, ...t.scale].map((v) => +v.toFixed(4)); };
const truckRoot = [...P.N.values()].find((n) => n.classId === 1 && n.ctx === '/207696879' && n.body.m_Name === 'Bot1'
  && !P.goAncestors(n.key).slice(1).length);
const entityGos = new Map([
  ...level.forklifts.map((f) => [f.id, { kind: 'forklift', id: f.id }]),
  [level.logger.id, { kind: 'logger', id: level.logger.id }],
  ...(truckRoot ? [[truckRoot.key, { kind: 'truck', id: 'Bot1' }]] : []),
]);
const fbxGaps = [];
// Source storage (Asset_Slot) hangs under an FBX-internal node of a nested prefab FBX that cannot be resolved.
// ASSUMPTION: its pad centre sits midway between loggerDeliveryPoint and forkliftServicePoint, the long (z) axis
// along that line. Applied to the instance root and to its stack slots.
const unresolvedFix = new Map();
{
  const src = level.storage.find((s) => s.name === level.logSource.sourceStorage);
  const key = src && src.id.split('#')[0];
  const inst = key && P.instances.find((i) => i.key === key);
  if (inst && inst.unresolved) {
    const a = level.logSource.loggerDeliveryPoint, b = level.logSource.forkliftServicePoint;
    const mid = new THREE.Vector3((a[0] + b[0]) / 2, 0, (a[2] + b[2]) / 2);
    const yaw = Math.atan2(b[0] - a[0], b[2] - a[2]); // Unity yaw: +z forward, +x right
    // local pad centre = centre of its stack slots (parent space)
    const slots = sceneRend.renderers.filter((r) => r.name === 'LogRaw' && P.ownerInstance(r.id) === key);
    const c = new THREE.Vector3();
    for (const r of slots) c.add(new THREE.Vector3().setFromMatrixPosition(P.goWorld(r.id).m));
    if (slots.length) c.multiplyScalar(1 / slots.length);
    const lift = 0.05 - new THREE.Vector3().setFromMatrixPosition(inst.m).y; // pad on the ground
    const fix = new THREE.Matrix4().makeTranslation(mid.x, lift, mid.z)
      .multiply(new THREE.Matrix4().makeRotationY(yaw))
      .multiply(new THREE.Matrix4().makeTranslation(-c.x, 0, -c.z));
    unresolvedFix.set(key, fix);
    fbxGaps.push(`${key} (${inst.name}, source storage): FBX-internal parent unresolved; placed between loggerDeliveryPoint and forkliftServicePoint (ASSUMPTION).`);
  }
}
const fixed = (key, m) => (unresolvedFix.has(key) ? new THREE.Matrix4().multiplyMatrices(unresolvedFix.get(key), m) : m);
const fbxList = [];
for (const inst of P.instances) {
  const m = modelByUnity.get(inst.source);
  if (!m) { fbxGaps.push(`${inst.key} ${inst.name}: no converted model for ${inst.source}.`); continue; }
  const ent = inst.ancestors.map((g) => entityGos.get(g)).find(Boolean) || null;
  if (inst.unresolved && !unresolvedFix.has(inst.key)) { fbxGaps.push(`${inst.key} ${inst.name}: parent unresolved, not drawn.`); continue; }
  const e = { key: inst.key, name: inst.name, model: m.id, active: inst.active, world: pack10(fixed(inst.key, inst.m)) };
  if (ent) {
    const gw = P.goWorld(ent.kind === 'truck' ? truckRoot.key : ent.id);
    e.entity = ent;
    e.local = pack10(new THREE.Matrix4().copy(gw.m).invert().multiply(inst.m));
  }
  fbxList.push(e);
}
// Stack slots (log positions) per FBX instance: storage pads (Input/Output/Asset_Slot), world space.
// Logs carried by the logger (CarriLog) relative to the logger root.
const slotNum = (p) => { const m = /Wood(?: \((\d+)\))?\/LogRaw$/.exec(p); return m ? +(m[1] || 0) : 0; };
const stacks = {};
const carry = { logger: [] };
const lg = P.goWorld(level.logger.id);
for (const r of sceneRend.renderers.filter((x) => x.name === 'LogRaw')) {
  const w = P.goWorld(r.id);
  if (!w) continue;
  if (r.path.startsWith('CarriLog/')) {
    carry.logger.push([slotNum(r.path), pack10(new THREE.Matrix4().copy(lg.m).invert().multiply(w.m))]);
    continue;
  }
  const owner = P.ownerInstance(r.id);
  if (!owner || !r.path.startsWith('WoodPos/')) continue;
  (stacks[owner] ||= []).push([slotNum(r.path), pack10(fixed(owner, w.m))]);
}
// fill order: bottom layer first (y), then slot number
const layer = (p) => Math.round(p[1][1] * 4);
for (const k of Object.keys(stacks)) stacks[k] = stacks[k].sort((a, b) => layer(a) - layer(b) || a[0] - b[0]).map((x) => x[1]);
carry.logger = carry.logger.sort((a, b) => a[0] - b[0]).map((x) => x[1]);

const groupList = [...groups.values()].sort((a, b) => b.instances.length - a.instances.length);
const gaps = [
  `${sceneRend.fbxInternalCount || 0} FBX-internal renderers have no transform and are not placed (SCENE.md gap 1).`,
  `${unplaced.length} env renderers have no named GLB sub-mesh; listed in unplaced, drawn as placeholder markers.`,
  `${entityUnnamed} entity-owned renderers have no named GLB sub-mesh; runtime draws a placeholder for them.`,
  ...[...skippedModel].map(([p, c]) => `${c} renderers use ${p}: no converted model, not placed.`),
  ...(noTrs ? [`${noTrs} renderers had no GameObject match and were skipped.`] : []),
];

gaps.push(...fbxGaps);
const env = {
  schema: 'lumbercity.env/1',
  generator: 'pipeline/runtime/build_env.mjs',
  space: 'unity (metres, euler degrees R=Ry*Rx*Rz); runtime mirrors z (three.z = -unity.z)',
  // groups[i].instances: [px,py,pz, rx,ry,rz, sx,sy,sz]
  groups: groupList,
  unplaced,
  // pieces[rendererId] = {model, node, local}: entity-owned renderers; local = entityLocal (relative to entity root)
  pieces,
  counts: { fbx: fbxList.length, droppedLogs, stacks: Object.keys(stacks).length, envInstances: envCount, groups: groupList.length, unplaced: unplaced.length, pieces: Object.keys(pieces).length, entityUnnamed },
  fbx: fbxList,
  stacks,
  carry,
  gaps,
};
fs.writeFileSync(path.join(ROOT, 'data/env.json'), JSON.stringify(env));
console.log(JSON.stringify(env.counts));
