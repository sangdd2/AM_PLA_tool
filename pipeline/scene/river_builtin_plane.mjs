#!/usr/bin/env node
// Unity built-in "Plane" (fileID 10209, referenced by Asset_Map001/Plane of Map1_River): a 10 x 10 m quad in XZ at y = 0,
// normal +Y, pivot at base centre (as every river model). Writes data/models/plane_builtin.glb (plain GLB, no browser),
// appends it to data/models/index.json and data/river_library.json (append only) and sets its palette entry to the Unity
// material Grey 2 (materials.json). Run once: node pipeline/scene/river_builtin_plane.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const ID = 'plane_builtin';
const H = 5;
const pos = new Float32Array([-H, 0, -H, H, 0, -H, H, 0, H, -H, 0, H]);
const nrm = new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]);
const idx = new Uint16Array([0, 2, 1, 0, 3, 2]);
const color = [0x8e / 255, 0x8e / 255, 0x8e / 255, 1]; // Grey 2 (materials.json)

const pad4 = (b, fill = 0) => { const r = (4 - (b.length % 4)) % 4; return r ? Buffer.concat([b, Buffer.alloc(r, fill)]) : b; };
const bin = pad4(Buffer.concat([Buffer.from(pos.buffer), Buffer.from(nrm.buffer), Buffer.from(idx.buffer)]));
const gltf = {
  asset: { version: '2.0', generator: 'pipeline/scene/river_builtin_plane.mjs' },
  scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'Plane', mesh: 0 }],
  meshes: [{ name: 'Plane', primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }],
  materials: [{ name: 'Grey 2', pbrMetallicRoughness: { baseColorFactor: color, metallicFactor: 0, roughnessFactor: 1 } }],
  accessors: [
    { bufferView: 0, componentType: 5126, count: 4, type: 'VEC3', min: [-H, 0, -H], max: [H, 0, H] },
    { bufferView: 1, componentType: 5126, count: 4, type: 'VEC3' },
    { bufferView: 2, componentType: 5123, count: 6, type: 'SCALAR' },
  ],
  bufferViews: [
    { buffer: 0, byteOffset: 0, byteLength: pos.byteLength },
    { buffer: 0, byteOffset: pos.byteLength, byteLength: nrm.byteLength },
    { buffer: 0, byteOffset: pos.byteLength + nrm.byteLength, byteLength: idx.byteLength },
  ],
  buffers: [{ byteLength: bin.length }],
};
let json = Buffer.from(JSON.stringify(gltf), 'utf8');
json = pad4(json, 0x20);
const head = Buffer.alloc(12);
head.write('glTF', 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8);
const jh = Buffer.alloc(8); jh.writeUInt32LE(json.length, 0); jh.write('JSON', 4);
const bh = Buffer.alloc(8); bh.writeUInt32LE(bin.length, 0); bh.write('BIN\0', 4);
const glb = Buffer.concat([head, jh, json, bh, bin]);
fs.writeFileSync(path.join(ROOT, 'data/models', ID + '.glb'), glb);

const index = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/models/index.json'), 'utf8'));
const entry = { id: ID, cat: 'ground', unity: 'Assets/Builtin Resources/Plane (fileID 10209) (fileID 10209)', source: 'Assets/Builtin Resources/Plane (fileID 10209)#Plane', note: 'Unity built-in Plane (10 x 10 m), material Grey 2; generated, not from an FBX', file: `data/models/${ID}.glb`, bytes: glb.length, meshCount: 1, verts: 4, tris: 2, unitScaleFactor: 100, appliedScale: 1, space: 'unity', clips: [], bounds: { size: [2 * H, 0, 2 * H] }, uv0: false };
index.models = index.models.filter((x) => x.id !== ID).concat([entry]);
fs.writeFileSync(path.join(ROOT, 'data/models/index.json'), JSON.stringify(index, null, 1));

const lib = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/river_library.json'), 'utf8'));
if (!lib.find((x) => x.id === ID)) lib.push({ id: ID, name: { vi: 'Nền phẳng (Plane builtin)', en: 'Plane (built-in)' }, category: 'ground', model: ID, materials: ['Grey 2'], thumb: null, size: [2 * H, 0, 2 * H], source: 'Assets/Builtin Resources/Plane (fileID 10209)#Plane', offset: [0, 0, 0], bytes: glb.length });
fs.writeFileSync(path.join(ROOT, 'data/river_library.json'), JSON.stringify(lib, null, 2));

const mj = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/materials.json'), 'utf8'));
mj.glbMaterialMap[ID] = { '*': 'Grey 2' };
fs.writeFileSync(path.join(ROOT, 'data/materials.json'), JSON.stringify(mj, null, 1));
console.log(`wrote ${ID}.glb ${glb.length} bytes`);
