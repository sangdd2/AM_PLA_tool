#!/usr/bin/env node
// ASSET-R6 (CONTRACTS_V12 §6): assets the river zone visuals (`visual.parts`) need. Node only, no browser, idempotent:
//   node pipeline/assets/river_zone_assets.mjs            (UNITY_ROOT env, default C:/prj/LumberCity_Tool)
// 1. data/models/slot_corners.glb: the Plane.005 node of sawmill_layout (Layout_Level0.fbx) alone. Geometry is written as
//    float (the values three reads after KHR_mesh_quantization denormalisation), the node keeps the GLB world matrix G of
//    sawmill_layout|Plane.005, so the same meshMatrix (L) places it.
// 2. data/zone_mesh_matrices.json: env-style meshMatrix L = conv(F)^-1 · Ry(180) · G (three, column-major) for every
//    model|node that a river zone visual names (data/river_zones_unity.json). Same formula as
//    pipeline/scene/build_scene_graph.mjs meshMatrix(); where data/env.json already has the key, the two are compared.
// 3. data/textures/river_zone/*.webp: data/_ref_unity_river/sprites/*.png, lossless WebP, alpha kept; data/textures/index.json.
// 4. data/models/index.json (slot_corners entry), data/materials.json (glbMaterialMap.slot_corners, material "Material").
// Writes only data/ files of this list. Re-run after pipeline/assets/scan_materials.mjs (it rewrites materials.json).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { Document, NodeIO } from '@gltf-transform/core';
import sharp from 'sharp';
import { fbxModel } from '../scene/fbx_model.mjs';
import { glbNodes } from '../scene/glb_nodes.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const UNITY = process.env.UNITY_ROOT || 'C:/prj/LumberCity_Tool';
const SCENE_CACHE = path.resolve(HERE, '../scene/.cache');
const rd = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const wr = (p, v) => fs.writeFileSync(path.join(ROOT, p), JSON.stringify(v, null, 1));
const round6 = (a) => a.map((v) => Math.round(v * 1e6) / 1e6);

// ---- 2. meshMatrix formula (build_scene_graph.mjs) ------------------------------------------------------------------
const C = new THREE.Matrix4().makeScale(1, 1, -1);
const FLIP = new THREE.Matrix4().makeRotationY(Math.PI);
const conv = (m) => new THREE.Matrix4().multiplyMatrices(C, m).multiply(C);
function fbxFrame(unityRel, meshName) { // Unity import frame of the mesh object (artifact transforms, root included)
  const M = fbxModel(UNITY, unityRel, SCENE_CACHE);
  let tId = null;
  for (const o of M.objects.values()) {
    if (o.classID !== 33 || M.meshName.get(o.mesh) !== meshName) continue;
    tId = M.objects.get(o.go)?.components.find((c) => M.objects.get(c)?.classID === 4) || null;
    break;
  }
  if (!tId) return null;
  const chain = [];
  for (let t = tId, d = 0; t && t !== '0' && d < 100; d++) { const o = M.objects.get(t); if (!o) break; chain.unshift(o); t = o.father; }
  const m = new THREE.Matrix4();
  for (const o of chain) m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(...o.pos), new THREE.Quaternion(...o.rot), new THREE.Vector3(...o.scale)));
  return m;
}
/** L for one GLB named node (null when the frame or the node is missing). */
function meshMatrixOf(unityRel, glbFile, nodeName, frameName = nodeName) {
  const g = glbNodes(glbFile).find((x) => x.name === nodeName);
  const F = fbxFrame(unityRel, frameName);
  if (!g || !F) return null;
  return conv(F).invert().multiply(FLIP).multiply(g.G).toArray();
}

// Zone mesh (Unity FBX file and mesh name) -> model id. Layout_Level0 Plane.005 is the slot_corners GLB (same geometry).
const UNITY_TO_MODEL = {
  'Assets/_Game/Art/Mesh/Lumber/Machine_Sawmill_M1.fbx': 'sawmill_m1_machine',
  'Assets/_Game/Art/Mesh/Lumber/Machine_CuttingWorkshop_M1.fbx': 'cutting_machine',
  'Assets/_Game/Art/Mesh/Lumber/Machine_Chipping_M2_lv3.fbx': 'machine_chipping_m2_lv3',
  'Assets/3D/Asset_Slot.fbx': 'slot_asset',
  'Assets/_Game/Art/Mesh/Lumber/Layout_Level0.fbx': 'slot_corners',
  'Assets/3D/Vehicle_Truck_3.fbx': 'truck_3',
};

function zoneMeshes() {
  const zj = rd('data/river_zones_unity.json');
  const seen = new Map();
  const walk = (n) => {
    if (n.meshFilter && n.meshFilter.meshAsset) seen.set(n.meshFilter.meshAsset + '|' + n.meshFilter.mesh, n.meshFilter);
    for (const c of n.subtree || []) walk(c);
  };
  for (const o of zj.objects) walk(o);
  return [...seen.values()];
}

// ---- 1. slot_corners.glb -------------------------------------------------------------------------------------------
async function loadGlb(file) {
  await MeshoptDecoder.ready;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const buf = fs.readFileSync(file);
  return loader.parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '');
}

async function buildSlotCorners() {
  const src = path.join(ROOT, 'data/models/sawmill_layout.glb');
  const gltf = await loadGlb(src);
  gltf.scene.updateMatrixWorld(true);
  let mesh = null;
  gltf.scene.traverse((o) => { if (!mesh && o.isMesh && o.userData.originalName === 'Plane.005') mesh = o; });
  if (!mesh) throw new Error('sawmill_layout: no Plane.005 mesh');
  const G = mesh.matrixWorld.clone(); // what meshParts() sees as the named node's world matrix (the GLB node transform)
  const g = mesh.geometry;
  const nv = g.attributes.position.count;
  const dq = (name) => {
    const a = g.attributes[name];
    if (!a) return null;
    const out = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let j = 0; j < a.itemSize; j++) out[i * a.itemSize + j] = a.getComponent(i, j);
    return { out, size: a.itemSize };
  };
  const pos = dq('position'), nor = dq('normal'), uv = dq('uv');
  const index = g.index ? Array.from(g.index.array) : null;
  const io = new NodeIO();
  const doc = new Document();
  const b = doc.createBuffer();
  const acc = (arr, type) => doc.createAccessor().setType(type).setArray(arr).setBuffer(b);
  const prim = doc.createPrimitive()
    .setAttribute('POSITION', acc(pos.out, 'VEC3'));
  if (nor) prim.setAttribute('NORMAL', acc(nor.out, 'VEC3'));
  if (uv) prim.setAttribute('TEXCOORD_0', acc(uv.out, 'VEC2'));
  if (index) prim.setIndices(acc(index.length > 65535 ? new Uint32Array(index) : new Uint16Array(index), 'SCALAR'));
  const srcMat = mesh.material;
  const material = doc.createMaterial(srcMat.name || 'color3')
    .setBaseColorFactor([srcMat.color.r, srcMat.color.g, srcMat.color.b, srcMat.opacity ?? 1]).setMetallicFactor(0).setRoughnessFactor(1);
  prim.setMaterial(material).setMode(4);
  const node = doc.createNode('Plane005').setMesh(doc.createMesh('Plane005').addPrimitive(prim)).setMatrix(G.toArray())
    .setExtras({ originalName: 'Plane.005' });
  doc.createScene('slot_corners').addChild(node);
  const bytes = await io.writeBinary(doc);
  const file = path.join(ROOT, 'data/models/slot_corners.glb');
  fs.writeFileSync(file, Buffer.from(bytes));
  // bounds of the node in GLB model space (G applied), for the index
  const box = new THREE.Box3();
  for (let i = 0; i < nv; i++) box.expandByPoint(new THREE.Vector3(pos.out[i * 3], pos.out[i * 3 + 1], pos.out[i * 3 + 2]).applyMatrix4(G));
  return { file, bytes: bytes.byteLength, tris: index ? index.length / 3 : nv / 3, verts: nv, G, box, nodeName: 'Plane.005' };
}

function writeSlotCornersIndex(info) {
  const ix = rd('data/models/index.json');
  const src = ix.models.find((m) => m.id === 'sawmill_layout');
  const entry = {
    id: 'slot_corners', cat: 'slot', unity: src.unity, guid: src.guid,
    note: 'Plane.005 (Layout_Level0.fbx, M_Color 3) alone: the slot corners of river zone visuals. Same geometry and node world matrix as sawmill_layout|Plane.005 (ASSET-R6)',
    file: 'data/models/slot_corners.glb', bytes: info.bytes, meshCount: 1, verts: info.verts, tris: Math.round(info.tris),
    bounds: { min: info.box.min.toArray().map((v) => +v.toFixed(4)), max: info.box.max.toArray().map((v) => +v.toFixed(4)),
      size: info.box.getSize(new THREE.Vector3()).toArray().map((v) => +v.toFixed(4)) },
    unitScaleFactor: 100, appliedScale: 1, clips: [],
  };
  ix.models = ix.models.filter((m) => m.id !== 'slot_corners').concat([entry]);
  wr('data/models/index.json', ix);
}

function writeMaterials() {
  const mj = rd('data/materials.json');
  mj.glbMaterialMap.slot_corners = { color3: 'M_Color 3', '*': 'M_Color 3' };
  // Unity "Material" of Machine_Chipping_M2_lv3.fbx (embedded FBX material, shader Standard, palette texture): the
  // Unity dump gives shader, colour and texture; gloss is not in the dump (FBX Phong Shininess 25) -> smoothness 0 (ASSUMPTION).
  const entry = {
    name: 'Material', riverOnly: true, /* FINAL-R6: sawmill packs skip it (pack.js) */ unity: 'Assets/_Game/Art/Mesh/Lumber/Machine_Chipping_M2_lv3.fbx (embedded Material)', shader: 'builtin:46',
    shaderClass: 'lit', renderMode: 'opaque', color: '#ffffff', alpha: 1,
    texture: { unity: 'Assets/Texture/T_color_palettes_3.tga', tiling: [1, 1], offset: [0, 0], file: 'data/textures/t_color_palettes_3.webp' },
    usedBy: { renderers: 8, instances: 8, meshes: ['_Game/Art/Mesh/Lumber/Machine_Chipping_M2_lv3.fbx'] },
    shading: { shader: 'builtin:46', color: '#ffffff', map: true, kind: 'standard', metallic: 0, smoothness: 0 },
  };
  if (!mj.materials.some((m) => m.name === 'Material')) mj.materials.push(entry);
  fs.writeFileSync(path.join(ROOT, 'data/materials.json'), JSON.stringify(mj, null, 1));
}

// ---- 3. sprites ----------------------------------------------------------------------------------------------------
async function buildSprites() {
  const zj = rd('data/river_zones_unity.json');
  const dir = path.join(ROOT, 'data/textures/river_zone');
  fs.mkdirSync(dir, { recursive: true });
  const idx = rd('data/textures/index.json').filter((t) => !t.file.startsWith('data/textures/river_zone/'));
  const added = [];
  for (const s of zj.sprites) {
    const src = path.join(ROOT, 'data/_ref_unity_river', s.file);
    const base = s.name.toLowerCase().replace(/\s+/g, '_');
    const rel = `data/textures/river_zone/${base}.webp`;
    const out = await sharp(src).webp({ lossless: true }).toFile(path.join(ROOT, rel));
    const meta = await sharp(src).metadata();
    added.push({ unity: s.textureAssetPath, file: rel, srcBytes: fs.statSync(src).size, srcSize: [s.textureSize[0], s.textureSize[1]],
      width: out.width, height: out.height, bytes: out.size, alpha: !!meta.hasAlpha });
  }
  wr('data/textures/index.json', [...idx, ...added]);
  return added;
}

// ---- main ----------------------------------------------------------------------------------------------------------
const info = await buildSlotCorners();
writeSlotCornersIndex(info);
writeMaterials();
const sprites = await buildSprites();

// matrix table (computed for every zone mesh, env value where env.json has the key)
const env = rd('data/env.json');
const table = {};
const report = [];
for (const m of zoneMeshes()) {
  const model = UNITY_TO_MODEL[m.meshAsset];
  if (!model) { report.push({ key: m.mesh, error: 'no model for ' + m.meshAsset }); continue; }
  const file = path.join(ROOT, 'data/models', model + '.glb');
  const unityRel = m.meshAsset;
  const key = `${model}|${m.mesh}`;
  let L = null;
  try { L = meshMatrixOf(unityRel, file, m.mesh); } catch (e) { report.push({ key, error: String(e.message || e) }); continue; }
  if (!L) { report.push({ key, error: 'no node or frame' }); continue; }
  const rounded = round6(L);
  table[key] = rounded;
  const envKey = key === 'slot_corners|Plane.005' ? 'sawmill_layout|Plane.005' : key;
  const e = env.graph.meshMatrices[envKey];
  report.push({ key, envKey, inEnv: !!e, maxDiffToEnv: e ? Math.max(...rounded.map((v, i) => Math.abs(v - e[i]))) : null });
}
// the Plane.005 of slot_corners is the sawmill matrix by construction (same geometry, same node matrix)
table['slot_corners|Plane.005'] = table['slot_corners|Plane.005'] || env.graph.meshMatrices['sawmill_layout|Plane.005'];
wr('data/zone_mesh_matrices.json', Object.fromEntries(Object.entries(table).sort()));

console.log(`slot_corners.glb ${info.bytes} B, ${info.verts} verts, ${Math.round(info.tris)} tris, size ${info.box.getSize(new THREE.Vector3()).toArray().map((v) => v.toFixed(3)).join(' x ')} m`);
console.log(`sprites: ${sprites.map((s) => `${path.basename(s.file)} ${s.bytes} B`).join(', ')}`);
console.log(`zone_mesh_matrices.json: ${Object.keys(table).length} keys`);
for (const r of report) console.log(JSON.stringify(r));
