// Inspects a GLB (node-only, gltf-transform): per node name, world-space bounds (meters), tris, UV0, material names.
// Usage: node glb_inspect.mjs <file.glb> [more.glb ...]  -> JSON on stdout (one object per file).
import fs from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions([KHRMeshQuantization, EXTMeshoptCompression]).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const out = [];
for (const file of process.argv.slice(2)) {
  const doc = await io.read(file);
  const root = doc.getRoot();
  const nodes = [];
  const walk = (n, parentM, depth) => {
    const m = n.getMatrix(); // local
    const world = mul(parentM, m);
    const mesh = n.getMesh();
    let info = null;
    if (mesh) {
      const bmin = [Infinity, Infinity, Infinity], bmax = [-Infinity, -Infinity, -Infinity];
      let tris = 0, uv = true, mats = new Set(), prims = 0;
      for (const p of mesh.listPrimitives()) {
        prims++;
        const pos = p.getAttribute('POSITION');
        const idx = p.getIndices();
        tris += Math.floor((idx ? idx.getCount() : pos.getCount()) / 3);
        if (!p.getAttribute('TEXCOORD_0')) uv = false;
        mats.add(p.getMaterial()?.getName() || '(none)');
        for (let i = 0; i < pos.getCount(); i++) {
          const v = pos.getElement(i, []);
          const w = apply(world, v);
          for (let k = 0; k < 3; k++) { bmin[k] = Math.min(bmin[k], w[k]); bmax[k] = Math.max(bmax[k], w[k]); }
        }
      }
      info = { tris, prims, uv0: uv, mats: [...mats], min: bmin.map((v) => +v.toFixed(4)), max: bmax.map((v) => +v.toFixed(4)), size: bmax.map((v, k) => +(v - bmin[k]).toFixed(4)) };
    }
    nodes.push({ depth, name: n.getName(), ...(info || {}) });
    for (const c of n.listChildren()) walk(c, world, depth + 1);
  };
  const scenes = root.listScenes();
  for (const s of scenes) for (const n of s.listChildren()) walk(n, I(), 0);
  const all = nodes.filter((n) => n.tris);
  const bmin = [0, 1, 2].map((k) => Math.min(...all.map((n) => n.min[k])));
  const bmax = [0, 1, 2].map((k) => Math.max(...all.map((n) => n.max[k])));
  out.push({
    file, bytes: fs.statSync(file).size, tris: all.reduce((a, n) => a + n.tris, 0),
    bounds: { min: bmin, max: bmax, size: bmax.map((v, k) => +(v - bmin[k]).toFixed(4)) },
    materials: [...new Set(root.listMaterials().map((m) => m.getName()))],
    textures: root.listTextures().length, uv0All: all.every((n) => n.uv0), nodes,
  });
}
process.stdout.write(JSON.stringify(out.length === 1 ? out[0] : out, null, 1));

function I() { return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; }
function mul(a, b) { const r = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r2 = 0; r2 < 4; r2++) for (let k = 0; k < 4; k++) r[c * 4 + r2] += a[k * 4 + r2] * b[c * 4 + k]; return r; }
function apply(m, v) { return [m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12], m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13], m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]]; }
