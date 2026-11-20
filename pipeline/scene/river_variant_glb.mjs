#!/usr/bin/env node
// SCENE-R7: the machines of Map1_River exist in Unity ONLY as their lv3 variant (the lv1/lv2 children are removed by the
// scene's m_RemovedGameObjects; see docs/RIVER_PARITY.md). data/models/sawmill_m1_machine.glb and cutting_machine.glb hold all
// three variants of the FBX. This writes sawmill_m1_lv3.glb and cutting_m1_lv3.glb: the same GLB with the lv1/lv2 variant nodes
// detached from the scene root (their geometry stays in the buffer, unreferenced). Binary GLB only; no mesh is changed.
//   node pipeline/scene/river_variant_glb.mjs
// Appends index.json entries (append only) and materials.json glbMaterialMap entries copied from the source model.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const MODELS = path.join(ROOT, 'data/models');
const JOBS = [
  { src: 'sawmill_m1_machine', dst: 'sawmill_m1_lv3', keep: 'Machine_Sawmill_M1_lv3', note: 'Sawmill machine, variant lv3 only (the only variant in Map1_River at runtime, SCENE-R7)' },
  { src: 'cutting_machine', dst: 'cutting_m1_lv3', keep: 'Machine_CuttingWorkshop_M1_lv3', note: 'Cutting machine, variant lv3 only (the only variant in Map1_River at runtime, SCENE-R7)' },
];

function readGlb(file) {
  const b = fs.readFileSync(file);
  if (b.readUInt32LE(0) !== 0x46546c67) throw new Error(`${file}: not a GLB`);
  const jl = b.readUInt32LE(12);
  const json = JSON.parse(b.toString('utf8', 20, 20 + jl));
  const binStart = 20 + jl + 8;
  const bin = b.subarray(binStart, binStart + b.readUInt32LE(20 + jl));
  return { json, bin };
}

function writeGlb(file, json, bin) {
  let jb = Buffer.from(JSON.stringify(json), 'utf8');
  const jp = (4 - (jb.length % 4)) % 4;
  if (jp) jb = Buffer.concat([jb, Buffer.alloc(jp, 0x20)]);
  const bp = (4 - (bin.length % 4)) % 4;
  const bb = bp ? Buffer.concat([bin, Buffer.alloc(bp)]) : bin;
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + jb.length + 8 + bb.length, 8);
  head.writeUInt32LE(jb.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
  const bh = Buffer.alloc(8); bh.writeUInt32LE(bb.length, 0); bh.writeUInt32LE(0x004e4942, 4);
  fs.writeFileSync(file, Buffer.concat([head, jb, bh, bb]));
}

for (const job of JOBS) {
  const { json, bin } = readGlb(path.join(MODELS, job.src + '.glb'));
  const byName = new Map(json.nodes.map((n, i) => [n.name, i]));
  const keepRoot = byName.get(job.keep);
  if (keepRoot === undefined) throw new Error(`${job.src}: node ${job.keep} missing`);
  // variant roots = every node named Machine_*_lv1 / Machine_*_lv2 (children of the scene root)
  const drop = json.nodes.map((n, i) => (/_lv[12]$/.test(n.name || '') && i !== keepRoot ? i : -1)).filter((i) => i >= 0);
  for (const n of json.nodes) if (n.children) n.children = n.children.filter((c) => !drop.includes(c));
  for (const sc of json.scenes) sc.nodes = (sc.nodes || []).filter((i) => !drop.includes(i));
  json.asset = { ...json.asset, generator: `pipeline/scene/river_variant_glb.mjs (${job.dst} from ${job.src}, SCENE-R7)` };
  writeGlb(path.join(MODELS, job.dst + '.glb'), json, bin);
  const bytes = fs.statSync(path.join(MODELS, job.dst + '.glb')).size;
  const index = JSON.parse(fs.readFileSync(path.join(MODELS, 'index.json'), 'utf8'));
  const src = index.models.find((m) => m.id === job.src);
  if (!src) throw new Error(`index: ${job.src} missing`);
  const entry = { ...src, id: job.dst, note: job.note, file: `data/models/${job.dst}.glb`, bytes, detachedNodes: drop.map((i) => json.nodes[i].name) };
  index.models = index.models.filter((m) => m.id !== job.dst).concat([entry]);
  fs.writeFileSync(path.join(MODELS, 'index.json'), JSON.stringify(index, null, 1));
  const mj = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/materials.json'), 'utf8'));
  if (mj.glbMaterialMap[job.src]) mj.glbMaterialMap[job.dst] = { ...mj.glbMaterialMap[job.src] };
  fs.writeFileSync(path.join(ROOT, 'data/materials.json'), JSON.stringify(mj, null, 1));
  console.log(`${job.dst}: ${bytes} B, detached ${drop.length} nodes (${drop.map((i) => json.nodes[i].name).join(', ')})`);
}
