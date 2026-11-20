// ASSET-R3: truck GLB frame measurement (node only). Writes data/river_truck_models.json.
//   node pipeline/assets/truck_frame.mjs
// For each truck GLB: world-space vertices (node TRS applied, no FLIP), bbox, the cab (vertices above 70 % of the
// height) centroid, the front side (the cab side along the long axis) and the pivot (origin) vs bbox centre.
// yawOffset (deg) = 0 for all three: measured by the runtime tests (MODEL_FORWARD 0, docs/TRUCKS3.md §11.2: drawn front vs
// velocity <= 0.63 deg). The raw GLB cab side is printed as evidence only; the FLIP/scene-child chain is NOT re-derived here.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const STUDIO = path.resolve(HERE, '../..');
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions([KHRMeshQuantization, EXTMeshoptCompression]).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

const measure = async (file) => {
  const doc = await io.read(file);
  const pts = [];
  const walk = (n, parent) => {
    const w = multiply(parent, n.getMatrix());
    const m = n.getMesh();
    if (m) for (const p of m.listPrimitives()) {
      const pos = p.getAttribute('POSITION');
      for (let i = 0; i < pos.getCount(); i++) { const v = pos.getElement(i, []); pts.push(apply(w, v)); }
    }
    for (const c of n.listChildren()) walk(c, w);
  };
  for (const s of doc.getRoot().listScenes()) for (const n of s.listChildren()) walk(n, I());
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const v of pts) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], v[k]); mx[k] = Math.max(mx[k], v[k]); }
  const H = mx[1];
  const cab = pts.filter((v) => v[1] > 0.7 * H);
  const cabC = [0, 1, 2].map((k) => cab.reduce((a, v) => a + v[k], 0) / cab.length);
  const ctr = [0, 1, 2].map((k) => (mn[k] + mx[k]) / 2);
  const long = mx[0] - mn[0] > mx[2] - mn[2] ? 0 : 2; // long horizontal axis
  const frontSign = Math.sign(cabC[long] - ctr[long]);
  return {
    verts: pts.length,
    bboxMin: mn.map((v) => +v.toFixed(4)), bboxMax: mx.map((v) => +v.toFixed(4)),
    size: mx.map((v, k) => +(v - mn[k]).toFixed(4)),
    bboxCentreXZ: [ctr[0], ctr[2]].map((v) => +v.toFixed(4)),
    cabCentroid: cabC.map((v) => +v.toFixed(4)), cabVerts: cab.length,
    longAxis: long === 0 ? 'x' : 'z', cabSide: frontSign > 0 ? '+' : '-', frontAlong: (frontSign > 0 ? '+' : '-') + (long === 0 ? 'x' : 'z'),
    cabOffsetFromCentre: +(cabC[long] - ctr[long]).toFixed(4),
  };
};

// minimal 4x4 column-major helpers (glTF convention)
function I() { return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; }
function multiply(a, b) { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; }
function apply(m, v) { return [m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12], m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13], m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]]; }

const index = JSON.parse(fs.readFileSync(path.join(STUDIO, 'data/models/index.json'), 'utf8'));
// yawOffsetDeg is a measured runtime value (FIX-V3: truck_3 cab faces -x, offset 90); keep the value already in the file.
const prior = fs.existsSync(path.join(STUDIO, 'data/river_truck_models.json')) ? JSON.parse(fs.readFileSync(path.join(STUDIO, 'data/river_truck_models.json'), 'utf8')) : { models: {} };
const out = { schema: 'lumbercity.river_truck_models/1', frame: 'GLB node TRS applied, before the runtime FLIP (Ry 180) and before the scene child Ry(-90) of truck_3', yawConvention: 'rot 0 = model front along +z; yawOffset (deg) added to rot', models: {} };
for (const id of ['truck_1', 'truck_2', 'truck_3']) {
  const entry = index.models.find((m) => m.id === id);
  const r = await measure(path.join(STUDIO, entry.file));
  out.models[id] = { file: entry.file, ...r, yawOffsetDeg: prior.models?.[id]?.yawOffsetDeg ?? 0, pivotOffset: [0, 0], pivotNote: 'origin of the GLB (= Unity root, Bot prefab pivot); bbox centre at pivotCentreOffsetXZ',
    pivotCentreOffsetXZ: [+r.bboxCentreXZ[0].toFixed(4), +r.bboxCentreXZ[1].toFixed(4)] };
}
fs.writeFileSync(path.join(STUDIO, 'data/river_truck_models.json'), JSON.stringify(out, null, 1) + '\n');
console.log(JSON.stringify(out.models, (k, v) => (k === 'bboxMin' || k === 'bboxMax' ? v : v), 1));
