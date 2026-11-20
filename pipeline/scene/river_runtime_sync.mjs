#!/usr/bin/env node
// SCENE-R7: makes data/scene_river.json follow the Unity RUNTIME hierarchy (data/scene_river_unity_all.json, written by
// Assets/Editor/RiverRef.cs in the scratch copy). The YAML extraction (river_extract.mjs) does not apply m_RemovedGameObjects
// and kept objects Unity does not have, so this pass is the authority for: which objects exist (removed ones are dropped),
// active state, and world TRS (taken from the runtime). Objects are matched by Unity path; duplicated paths (Truck x5,
// Tree_M2_x) are matched by nearest world position. New runtime objects get a layer and, for known meshes, a model id.
//   node pipeline/scene/river_runtime_sync.mjs
// Writes data/scene_river.json and pipeline/scene/river_runtime_sync.json (report: dropped / added / changed counts).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const SCENE = path.join(ROOT, 'data/scene_river.json');
const RUNTIME = path.join(ROOT, 'data/scene_river_unity_all.json');
const REPORT = path.join(HERE, 'river_runtime_sync.json');

// Runtime-only meshes (CONTRACTS_V13 §3): the conveyor frame and the belt plane, and the worker rig (= data/models/logger.glb).
const NEW_MESH = {
  'Creativemodel.110': { modelId: 'conv_frame', node: 'Creativemodel.110', fbxPath: 'Assets/Creative/Creative_Mesh.fbx' },
  Plane: { modelId: 'plane_builtin', node: 'Plane', fbxPath: null, builtin: true },
  MC_Worker1_2k3_R: { modelId: 'logger', node: 'MC_Worker1_2k3_R', fbxPath: 'Assets/3D/MC_Worker/MC_Worker.fbx' },
  'Plane.005': { modelId: 'slot_corners', node: 'Plane.005', fbxPath: 'Assets/_Game/Art/Mesh/Lumber/Layout_Level0.fbx' },
};

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const layerOf = (p) => {
  if (p === 'MC_Worker' || p.startsWith('MC_Worker/')) return 'props';
  if (/^Asset_Map001\/Conveyor_ /.test(p)) return 'belts';
  if (/^Asset_Map001\/Ô gửi đồ lên Xe tải/.test(p)) return 'pads';
  if (/^Asset_Map001\/(Máy cưa|Vùng|Ô |Truck$)/.test(p)) return 'zones';
  return 'other';
};

function main() {
  const oldScene = JSON.parse(fs.readFileSync(SCENE, 'utf8'));
  const rt = JSON.parse(fs.readFileSync(RUNTIME, 'utf8'));
  const oldBy = new Map();
  for (const o of oldScene.objects) (oldBy.get(o.path) || oldBy.set(o.path, []).get(o.path)).push(o);
  const meshModel = new Map(); // meshName|fbxPath -> mesh record of the YAML extraction (model id, node)
  for (const o of oldScene.objects) if (o.mesh && o.mesh.modelId && o.mesh.meshName) meshModel.set(`${o.mesh.meshName}|${o.mesh.fbxPath}`, o.mesh);
  const used = new Set();
  const out = [];
  const report = { matched: 0, changedActive: 0, changedTRS: 0, added: [], dropped: [], runtimeCount: rt.objects.length, sceneCountBefore: oldScene.objects.length };

  rt.objects.forEach((r, idx) => {
    const cands = (oldBy.get(r.path) || []).filter((o) => !used.has(o));
    let best = null, bd = Infinity;
    for (const o of cands) { const d = dist(o.world.pos, r.worldPosition); if (d < bd) { bd = d; best = o; } }
    const parentMesh = r.meshFilter ? r.meshFilter.mesh : null;
    const meshAsset = r.renderers && r.renderers.length ? r.renderers[0].meshAsset : null;
    const materials = r.renderers && r.renderers.length ? r.renderers[0].materials.map((m) => m.name) : [];
    const materialPaths = r.renderers && r.renderers.length ? r.renderers[0].materials.map((m) => m.assetPath) : [];
    const world = {
      pos: r.worldPosition.map((v) => +v.toFixed(6)),
      eulerDeg: r.worldEulerAngles.map((v) => +v.toFixed(6)),
      quat: r.worldRotation.map((v) => +v.toFixed(6)),
      scale: r.lossyScale.map((v) => +v.toFixed(6)),
    };
    let o;
    if (best) {
      used.add(best);
      report.matched++;
      o = { ...best, world, active: r.activeInHierarchy, selfActive: r.activeSelf };
      if (!o.mesh && r.meshFilter && r.renderers && r.renderers.length) { const k = meshModel.get(`${r.meshFilter.mesh}|${r.renderers[0].meshAsset}`); if (k) o.mesh = { ...k, kind: k.kind, fbxPath: k.fbxPath }; } // runtime copy of a known mesh (inactive duplicates had none)
      if (best.active !== r.activeInHierarchy) report.changedActive++;
      if (dist(best.world.pos, r.worldPosition) > 1e-3 || Math.abs(best.world.scale[0] - r.lossyScale[0]) > 1e-3) report.changedTRS++;
    } else {
      const known = parentMesh && meshAsset ? meshModel.get(`${parentMesh}|${meshAsset}`) : null;
      const m = known ? { modelId: known.modelId, node: known.node, fbxPath: known.fbxPath, builtin: known.kind === 'builtin' } : parentMesh && meshAsset ? NEW_MESH[parentMesh] : null;
      o = {
        id: `rt#${idx}`, name: r.name, path: r.path, parentId: null, parentPath: r.parentPath, instanceChain: null,
        active: r.activeInHierarchy, selfActive: r.activeSelf, layerIndex: 0, world,
        mesh: m ? { kind: m.builtin ? 'builtin' : 'fbx', guid: null, fbxPath: m.fbxPath, fileID: null, meshName: parentMesh,
          modelId: m.modelId, wholeModelId: null, node: m.node, missing: null } : null,
        materials, materialPaths, components: r.components.filter((c) => c !== 'Transform').map((type) => ({ type })),
        hasCollider: r.components.includes('BoxCollider') || r.components.includes('MeshCollider'), layer: layerOf(r.path),
        source: 'runtime',
      };
      report.added.push(r.path);
    }
    if (o.mesh && r.path.startsWith('MC_Worker/') && o.mesh.modelId) o.mesh = { ...o.mesh, modelId: null, partOf: 'MC_Worker' }; // rig parts: one model for the whole rig
    out.push(o);
  });
  for (const o of oldScene.objects) if (!used.has(o)) report.dropped.push(`${o.path}${o.active ? '' : ' (was inactive)'}`);
  // a root that exists in runtime keeps its old layer; the runtime-only root of the rig is the logger model
  const worker = out.find((o) => o.path === 'MC_Worker');
  if (worker && worker.mesh == null) worker.mesh = { kind: 'fbx', guid: null, fbxPath: 'Assets/3D/MC_Worker/MC_Worker.fbx', fileID: null, meshName: 'MC_Worker1_2k3_R', modelId: 'logger', wholeModelId: 'logger', node: null, missing: null };

  const counts = {};
  for (const o of out) counts[o.layer] = (counts[o.layer] || 0) + 1;
  const scene = { ...oldScene, generator: 'pipeline/scene/river_runtime_sync.mjs (SCENE-R7; runtime hierarchy of Map1_River, 2026-10-24)',
    note: oldScene.note + ' SCENE-R7: objects and active/world TRS follow the Unity runtime dump (removed Unity objects dropped, new runtime objects added).',
    counts: { gameObjects: out.length, active: out.filter((o) => o.active).length, byLayer: counts }, objects: out };
  fs.writeFileSync(SCENE, JSON.stringify(scene));
  fs.writeFileSync(REPORT, JSON.stringify({ ...report, dropped: report.dropped, added: report.added }, null, 1));
  console.log(`river_runtime_sync: runtime ${rt.objects.length}, matched ${report.matched}, added ${report.added.length}, dropped ${report.dropped.length}, changed active ${report.changedActive}, changed TRS ${report.changedTRS}`);
}
main();
