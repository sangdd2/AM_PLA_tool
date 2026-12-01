// Post-process for data/models/*.glb (re-runnable, in place). Run after convert_models.mjs.
// dedup + weld + (optional) meshopt simplify + quantize + prune. No textures are present (they ship separately).
// prune keepAttributes:true is required: by default prune drops TEXCOORD_n that no material texture references,
// and the GLB materials have no textures (they are applied at runtime by name), so UV0 was being stripped (R3).
// Simplify ratio = fraction of triangles kept; only far-view props/machines are decimated.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO, PropertyType } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { dedup, prune, weld, simplify, quantize, meshopt } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.resolve(HERE, '../../data/models');
const RATIO = JSON.parse(process.env.RATIO || '{}'); // ThoMoc: per-model triangle ratio, see docs/ASSETS.md
// ThoMoc keep-list: GLB mesh nodes the Map4 scene graph draws (pipeline/scene/scene_graph_report.json usedNodes, graph pass 1).
// Meshes of other FBX nodes are dropped (a whole-FBX export carries every prop of the pack). Models absent from usedNodes stay whole.
const REPORT = process.env.USED_REPORT ? path.resolve(process.env.USED_REPORT) : path.resolve(HERE, '../scene/scene_graph_report.json'); // map2: USED_REPORT=data/maps/map2/scene_graph_report.json
const USED = fs.existsSync(REPORT) ? JSON.parse(fs.readFileSync(REPORT, 'utf8')).usedNodes || {} : {};
const KEEP_WHOLE = new Set(['worker', 'plane_01', 'plane_02', 'plane_05', 'plane_05b']); // spawned / rigged: keep every part

// Runtime needs three's MeshoptDecoder (GLTFLoader.setMeshoptDecoder) and KHR_mesh_quantization.
await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions([KHRMeshQuantization, EXTMeshoptCompression]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const rows = [];
const ONLY = process.argv.slice(2); // optional ids: optimize only these (river additions)
for (const f of fs.readdirSync(DIR).filter((n) => n.endsWith('.glb') && (!ONLY.length || ONLY.includes(n.slice(0, -4)))).sort()) {
  const id = f.slice(0, -4);
  const p = path.join(DIR, f);
  const before = fs.statSync(p).size;
  const doc = await io.read(p);
  const keep = USED[id] && !KEEP_WHOLE.has(id) ? new Set(USED[id]) : null;
  let dropped = 0;
  if (keep) { // same naming rule as pipeline/scene/glb_nodes.mjs: a mesh belongs to its nearest named ancestor-or-self
    const visit = (nd, owner) => {
      const nm = nd.getExtras()?.originalName ?? nd.getName() ?? '';
      const own = nm ? nm : owner;
      if (nd.getMesh() && !keep.has(own)) { nd.setMesh(null); dropped++; }
      for (const c of nd.listChildren()) visit(c, own);
    };
    for (const sc of doc.getRoot().listScenes()) for (const n of sc.listChildren()) visit(n, null);
  }
  await doc.transform(
    // materials are not deduplicated: their FBX names (Conveyor, Slot.*, Wood*) pick the Unity material at runtime.
    dedup({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.MESH, PropertyType.TEXTURE, PropertyType.SKIN] }),
    weld(),
    ...(RATIO[id] ? [simplify({ simplifier: MeshoptSimplifier, ratio: RATIO[id], error: 0.001, lockBorder: true })] : []),
    quantize(),
    prune({ keepAttributes: true }),
    meshopt({ encoder: MeshoptEncoder, level: 'high' }),
  );
  await io.write(p, doc);
  const after = fs.statSync(p).size;
  rows.push(`${id.padEnd(26)} ${before} -> ${after}${keep ? `  (dropped ${dropped} unused mesh nodes)` : ''}`);
}
console.log(rows.join('\n'));
