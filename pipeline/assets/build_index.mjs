// Writes data/models/index.json: Unity path + GUID -> shipped GLB, bounds, triangles, animation clips.
// Inputs: convert_info.json (from convert_models.mjs), optimized data/models/*.glb, Unity .meta GUIDs (read-only).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization, EXTTextureWebP } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { buildGuidIndex } from './guid_index.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.UNITY_ROOT || '/home/sangdd/Game/Tho Moc';
const MODELS = path.resolve(HERE, '../../data/models');
const info = JSON.parse(fs.readFileSync(path.join(HERE, 'convert_info.json'), 'utf8'));

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions([KHRMeshQuantization, EXTMeshoptCompression, EXTTextureWebP]).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

const guidOf = new Map();
for (const [guid, abs] of buildGuidIndex(ROOT)) guidOf.set(abs.slice(ROOT.length + 1), guid);

const models = [];
const clipOnly = [];
for (const [id, v] of Object.entries(info)) {
  const unity = 'Assets/' + v.src;
  const base = { id, cat: v.cat, unity, guid: guidOf.get(unity) ?? null, note: v.note };
  if (v.mode === 'clips') {
    clipOnly.push({ ...base, file: null, clips: v.animations });
    continue;
  }
  const file = path.join(MODELS, id + '.glb');
  const doc = await io.read(file);
  let tris = 0, verts = 0;
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
    const pos = p.getAttribute('POSITION');
    const idx = p.getIndices();
    verts += pos.getCount();
    tris += Math.floor((idx ? idx.getCount() : pos.getCount()) / 3);
  }
  models.push({
    ...base,
    file: `data/models/${id}.glb`,
    bytes: fs.statSync(file).size,
    meshCount: v.meshes.length,
    verts,
    tris,
    // Bounds are measured on the pre-optimization export (same space; quantization changes them by < 1 mm).
    bounds: v.bounds,
    unitScaleFactor: v.unitScaleFactor,
    appliedScale: v.appliedScale,
    clips: v.animations,
  });
}

// River anchors and variant node lists (river_anchors.json; positions in GLB meters, see docs/RIVER_ASSETS.md) are merged in.
const RIVER = fs.existsSync(path.join(HERE, "river_anchors.json")) && process.env.RIVER === "1" ? JSON.parse(fs.readFileSync(path.join(HERE, "river_anchors.json"), "utf8")) : { machines: {}, variantNodes: {} }; // ThoMoc: no river
for (const m of models) {
  const a = RIVER.machines[m.id];
  if (a) Object.assign(m, { anchors: a.anchors, anchorNotes: a.notes, variants: a.variants });
  if (RIVER.variantNodes[m.id]) m.variants = RIVER.variantNodes[m.id];
}
const out = { generated: new Date().toISOString(), units: 'meters, Y-up (glTF); FBX cm -> m via UnitScaleFactor/100', models, clipOnly };
fs.writeFileSync(path.join(MODELS, 'index.json'), JSON.stringify(out, null, 1));
console.log(`models ${models.length}, clip-only ${clipOnly.length}, total tris ${models.reduce((a, m) => a + m.tris, 0)}`);
