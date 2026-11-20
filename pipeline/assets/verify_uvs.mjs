// Asserts every mesh primitive in data/models/*.glb keeps TEXCOORD_0 (and COLOR_0) where the source FBX mesh had UVs
// (vertex colors). Source flags come from convert_info.json (hasUV/hasColor per FBX mesh, measured before optimization).
// Usage (from pipeline/assets): node verify_uvs.mjs   -> exit 1 on any missing attribute.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MODELS = path.resolve(HERE, '../../data/models');
const info = JSON.parse(fs.readFileSync(path.join(HERE, 'convert_info.json'), 'utf8'));
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions([KHRMeshQuantization, EXTMeshoptCompression]).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

let fail = 0, prims = 0, withUv = 0, withColor = 0;
for (const [id, v] of Object.entries(info)) {
  if (v.mode === 'clips') continue;
  const file = path.join(MODELS, id + '.glb');
  if (!fs.existsSync(file)) continue;
  const src = new Map();
  for (const m of v.meshes) { const s = src.get(m.name) || { uv: false, color: false }; s.uv ||= m.hasUV; s.color ||= m.hasColor; src.set(m.name, s); }
  const doc = await io.read(file);
  const rows = [];
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    // three's GLTFExporter puts the mesh of an FBX mesh that has children on an unnamed child node: use the parent name.
    const name = node.getName() || node.getParentNode()?.getName() || '';
    const s = src.get(name);
    if (!s) { rows.push(`  ? node '${name}' not in convert_info`); fail++; continue; }
    for (const p of mesh.listPrimitives()) {
      prims++;
      const uv = !!p.getAttribute('TEXCOORD_0'), col = !!p.getAttribute('COLOR_0');
      if (uv) withUv++;
      if (col) withColor++;
      if (s.uv && !uv) { rows.push(`  MISSING TEXCOORD_0 ${name}`); fail++; }
      if (s.color && !col) { rows.push(`  MISSING COLOR_0 ${name}`); fail++; }
    }
  }
  console.log(`${id.padEnd(26)} ${rows.length ? 'FAIL' : 'ok'}`);
  if (rows.length) console.log(rows.join('\n'));
}
console.log(`primitives ${prims}, with TEXCOORD_0 ${withUv}, with COLOR_0 ${withColor}, failures ${fail}`);
process.exit(fail ? 1 : 0);
