#!/usr/bin/env node
// SCENE-R7: rebuilds Layout_Level1 GLBs (lay_*) straight from the raw FBX geometry, in Node (no browser). The FBXLoader export of
// four pieces (lay_003, lay_005, lay_017, lay_028) had geometry that is not the Unity mesh (extents off by up to 1 m, vertex counts
// off; docs/RIVER_PARITY.md "Ground"). Same layout as the other lay GLBs: one node named after the FBX model (dots removed), one
// non-indexed TRIANGLES primitive with POSITION / NORMAL / TEXCOORD_0, raw FBX units (cm), xz centred and y at the bottom.
//   node pipeline/scene/river_layout_raw.mjs [lay_003 lay_005 ...]   (default: the four pieces above)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFbx, readFbxTree } from '../assets/fbx_parse.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const FBX = 'C:/prj/LumberCity_Tool/Assets/_Game/Art/Mesh/Lumber/Layout_Level1.fbx';
const DEFAULT = ['lay_003', 'lay_005', 'lay_017', 'lay_028'];
const str = (v) => String(v).split('\x00\x01')[0];

// Model name (dots removed, as the GLB node) -> raw geometry {pos, nrm, uv} per polygon vertex, triangulated (fan)
function rawGeometries() {
  const { top } = readFbxTree(FBX);
  const objs = top.find((n) => n.name === 'Objects');
  const geo = new Map();
  for (const g of objs.children) {
    if (g.name !== 'Geometry') continue;
    const get = (n) => g.children.find((c) => c.name === n);
    const V = get('Vertices').props[0], P = get('PolygonVertexIndex').props[0];
    const expanded = { pos: [], nrm: [], uv: [] };
    const nl = get('LayerElementNormal'), ul = get('LayerElementUV');
    const nrmArr = nl && nl.children.find((c) => c.name === 'Normals').props[0];
    const nrmIdx = nl && nl.children.find((c) => c.name === 'NormalsIndex')?.props[0];
    const uvArr = ul && ul.children.find((c) => c.name === 'UV').props[0];
    const uvIdx = ul && ul.children.find((c) => c.name === 'UVIndex')?.props[0];
    const poly = [];
    for (let k = 0; k < P.length; k++) {
      const raw = Number(P[k]); const end = raw < 0; const vi = end ? -raw - 1 : raw;
      poly.push(k);
      expanded.pos.push([V[vi * 3], V[vi * 3 + 1], V[vi * 3 + 2]]);
      expanded.nrm.push(nrmArr && nrmIdx ? [nrmArr[nrmIdx[k] * 3], nrmArr[nrmIdx[k] * 3 + 1], nrmArr[nrmIdx[k] * 3 + 2]] : [0, 1, 0]);
      expanded.uv.push(uvArr && uvIdx ? [uvArr[uvIdx[k] * 2], uvArr[uvIdx[k] * 2 + 1]] : [0, 0]);
      if (end) { // close the polygon: fan from its first vertex
        const s = poly[0], e = k, tris = [];
        for (let t = s + 1; t < e; t++) tris.push([s, t, t + 1]);
        expanded.tris = (expanded.tris || []).concat(tris);
        poly.length = 0;
      }
    }
    const name = str(g.props[1]);
    geo.set(name, expanded);
  }
  return { models: null, geo, top };
}

// The FBX model that owns a geometry: the Model whose geometry connection points at it (by the GLB node name)
function modelGeometry(nodeName) {
  const info = readFbx(FBX);
  const m = [...info.models.values()].find((x) => x.name.replace(/\./g, '') === nodeName && x.mesh);
  if (!m) throw new Error(`river_layout_raw: no FBX model with a mesh for node ${nodeName}`);
  return { modelName: m.name, geoName: str(m.mesh.name) };
}

// FBX Model Lcl Rotation Y (degrees) of a model by name (Properties70 'Lcl Rotation', values x, y, z)
function lclRotY(modelName) {
  const { top } = readFbxTree(FBX);
  const m = top.find((n) => n.name === 'Objects').children.find((c) => c.name === 'Model' && str(c.props[1]) === modelName);
  const e = m && m.children.find((c) => c.name === 'Properties70').children.find((c) => c.props[0] === 'Lcl Rotation');
  return e ? +e.props[5] : 0;
}
// R180 about Y: x and z negated (a proper rotation, the triangle winding is kept); normals likewise
function turnY180(prim) {
  for (const arr of [prim.pos, prim.nrm]) for (const v of arr) { v[0] = -v[0]; v[2] = -v[2]; }
}

function writeGlb(file, nodeName, prim, material) {
  const n = prim.tris.length * 3;
  const flat = []; for (const t of prim.tris) flat.push(...t);
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  // centre: xz at the box centre, y at the bottom (same as the lay GLBs of FBXLoader)
  const box = [...Array(3)].map(() => [Infinity, -Infinity]);
  for (const p of prim.pos) for (let k = 0; k < 3; k++) { box[k][0] = Math.min(box[k][0], p[k]); box[k][1] = Math.max(box[k][1], p[k]); }
  const off = [(box[0][0] + box[0][1]) / 2, box[1][0], (box[2][0] + box[2][1]) / 2];
  flat.forEach((vi, i) => {
    const p = prim.pos[vi], q = prim.nrm[vi], t = prim.uv[vi];
    const v = [p[0] - off[0], p[1] - off[1], p[2] - off[2]];
    for (let k = 0; k < 3; k++) { pos[i * 3 + k] = v[k]; nrm[i * 3 + k] = q[k]; mn[k] = Math.min(mn[k], v[k]); mx[k] = Math.max(mx[k], v[k]); }
    uv[i * 2] = t[0]; uv[i * 2 + 1] = t[1];
  });
  const bin = Buffer.concat([Buffer.from(pos.buffer), Buffer.from(nrm.buffer), Buffer.from(uv.buffer)]);
  const json = {
    asset: { version: '2.0', generator: 'pipeline/scene/river_layout_raw.mjs (SCENE-R7)' }, scene: 0, scenes: [{ nodes: [0] }],
    nodes: [{ name: nodeName, mesh: 0 }],
    meshes: [{ primitives: [{ mode: 4, attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, material: 0 }] }],
    materials: [material],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: pos.byteLength }, { buffer: 0, byteOffset: pos.byteLength, byteLength: nrm.byteLength }, { buffer: 0, byteOffset: pos.byteLength + nrm.byteLength, byteLength: uv.byteLength }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: n, type: 'VEC3', min: mn.map((v) => +v.toFixed(6)), max: mx.map((v) => +v.toFixed(6)) },
      { bufferView: 1, componentType: 5126, count: n, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count: n, type: 'VEC2' },
    ],
  };
  let js = Buffer.from(JSON.stringify(json), 'utf8'); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  let bb = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4, 0)]);
  json.buffers[0].byteLength = bin.length;
  const head = Buffer.alloc(12); head.write('glTF', 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + bb.length, 8);
  const jh = Buffer.alloc(8); jh.writeUInt32LE(js.length, 0); jh.write('JSON', 4);
  const bh = Buffer.alloc(8); bh.writeUInt32LE(bb.length, 0); bh.write('BIN\0', 4);
  fs.writeFileSync(file, Buffer.concat([head, jh, js, bh, bb]));
  return { tris: prim.tris.length, off, mn, mx };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ids = process.argv.slice(2).length ? process.argv.slice(2) : DEFAULT;
  const { geo } = rawGeometries();
  for (const id of ids) {
    const file = path.join(ROOT, 'data/models', id + '.glb');
    const old = fs.readFileSync(file);
    const oj = JSON.parse(old.toString('utf8', 20, 20 + old.readUInt32LE(12)));
    const node = oj.nodes[0].name; const material = oj.materials[0];
    const { modelName, geoName } = modelGeometry(node);
    const prim = geo.get(geoName);
    if (!prim) throw new Error(`river_layout_raw: geometry ${geoName} not found`);
    // ROAD-R7: the FBX model turns its mesh by Lcl Rotation Y -179.58 (Unity applies it, the raw geometry does not): lay_003/005/017
    // then sat 180 deg off (road strip and lane dashes drawn on the wrong side). Turn the geometry by 180 deg about Y (R180 = x,z negated).
    if (Math.abs(Math.abs(lclRotY(modelName)) - 180) < 1) turnY180(prim);
    const r = writeGlb(file, node, prim, material);
    console.log(id, node, '<-', modelName, geoName, 'tris', r.tris, 'min', r.mn.map((v) => v.toFixed(2)).join(','), 'max', r.mx.map((v) => v.toFixed(2)).join(','));
  }
}
export { rawGeometries, modelGeometry };
