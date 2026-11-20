#!/usr/bin/env node
// Unity text .mesh assets (Unity-space vertices) -> GLB, e.g. the logger's axe Assets/3D/MC_Worker/AXE1.mesh.
//   node pipeline/assets/convert_unity_mesh.mjs            (updates data/models/index.json)
// Reads m_VertexData (_typelessdata hex, channel/stream layout), m_IndexBuffer (16/32 bit) and m_SubMeshes.
// The GLB keeps Unity's local space and UVs as they are (v up); the scene graph places it with meshMatrix
// C = diag(1,1,-1) (Unity -> three), instead of the FBX Ry(180°) used for FBX-derived GLBs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const UNITY = process.env.UNITY_ROOT || 'C:/prj/LumberCity_Tool';
const JOBS = [{ id: 'axe1', src: 'Assets/3D/MC_Worker/AXE1.mesh', cat: 'character', note: 'logger axe (Unity .mesh asset, AXE1 (1) MeshRenderer)', material: 'M_Character' }];

function parseMesh(txt) {
  const hex = (k) => (new RegExp(`${k}: ([0-9a-f]*)`).exec(txt) || [])[1] || '';
  const num = (k) => Number((new RegExp(`${k}: (-?[\\d.]+)`).exec(txt) || [])[1]);
  const name = (/m_Name: (.*)/.exec(txt) || [])[1].trim();
  const vc = num('m_VertexCount');
  const chans = [...txt.matchAll(/- stream: (\d+)\s+offset: (\d+)\s+format: (\d+)\s+dimension: (\d+)/g)].map((m) => ({ stream: +m[1], offset: +m[2], format: +m[3], dim: +m[4] }));
  const data = Buffer.from(hex('_typelessdata'), 'hex');
  const SIZE = { 0: 4, 1: 2, 2: 1, 3: 1, 4: 2, 5: 2, 6: 1, 7: 1, 8: 2, 9: 2, 10: 4, 11: 4 };
  const streams = new Map();
  for (const c of chans) if (c.dim) { const s = streams.get(c.stream) || 0; streams.set(c.stream, Math.max(s, c.offset + c.dim * SIZE[c.format])); }
  const starts = new Map(); let off = 0;
  for (const s of [...streams.keys()].sort()) { off = Math.ceil(off / 16) * 16; starts.set(s, off); off += streams.get(s) * vc; }
  const read = (ci) => {
    const c = chans[ci]; if (!c || !c.dim || c.format !== 0) return null;
    const stride = streams.get(c.stream), base = starts.get(c.stream);
    const out = new Float32Array(vc * c.dim);
    for (let v = 0; v < vc; v++) for (let d = 0; d < c.dim; d++) out[v * c.dim + d] = data.readFloatLE(base + v * stride + c.offset + d * 4);
    return out;
  };
  const ib = Buffer.from(hex('m_IndexBuffer'), 'hex');
  const fmt = num('m_IndexFormat');
  const idx = fmt === 1 ? new Uint32Array(ib.buffer.slice(ib.byteOffset, ib.byteOffset + ib.length)) : new Uint16Array(ib.buffer.slice(ib.byteOffset, ib.byteOffset + ib.length));
  return { name, vc, pos: read(0), nrm: read(1), uv: read(4), idx };
}

function glb(mesh) {
  const parts = [];
  const views = [], accessors = [];
  let len = 0;
  const add = (arr, target, type, comp, minmax) => {
    const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
    const pad = (4 - (len % 4)) % 4; if (pad) { parts.push(Buffer.alloc(pad)); len += pad; }
    views.push({ buffer: 0, byteOffset: len, byteLength: b.length, target });
    parts.push(b); len += b.length;
    const n = { SCALAR: 1, VEC2: 2, VEC3: 3 }[type];
    const a = { bufferView: views.length - 1, componentType: comp, count: arr.length / n, type };
    if (minmax) { a.min = [...Array(n)].map((_, i) => Math.min(...arr.filter((_, j) => j % n === i))); a.max = [...Array(n)].map((_, i) => Math.max(...arr.filter((_, j) => j % n === i))); }
    accessors.push(a);
    return accessors.length - 1;
  };
  const attributes = { POSITION: add(mesh.pos, 34962, 'VEC3', 5126, true) };
  if (mesh.nrm) attributes.NORMAL = add(mesh.nrm, 34962, 'VEC3', 5126);
  if (mesh.uv) attributes.TEXCOORD_0 = add(mesh.uv, 34962, 'VEC2', 5126);
  const indices = add(mesh.idx, 34963, 'SCALAR', mesh.idx instanceof Uint32Array ? 5125 : 5123);
  const json = { asset: { version: '2.0', generator: 'pipeline/assets/convert_unity_mesh.mjs' }, scene: 0, scenes: [{ nodes: [0] }],
    nodes: [{ name: mesh.name, mesh: 0, extras: { originalName: mesh.name, space: 'unity' } }],
    meshes: [{ name: mesh.name, primitives: [{ attributes, indices, material: 0 }] }], materials: [{ name: mesh.name }],
    buffers: [{ byteLength: len }], bufferViews: views, accessors };
  let js = Buffer.from(JSON.stringify(json)); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  let bin = Buffer.concat(parts); bin = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4)]);
  const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
  const ch = (b, t) => { const h = Buffer.alloc(8); h.writeUInt32LE(b.length, 0); h.writeUInt32LE(t, 4); return Buffer.concat([h, b]); };
  return Buffer.concat([head, ch(js, 0x4e4f534a), ch(bin, 0x004e4942)]);
}

const IDX = path.join(ROOT, 'data/models/index.json');
const index = JSON.parse(fs.readFileSync(IDX, 'utf8'));
for (const j of JOBS) {
  const abs = path.join(UNITY, j.src);
  const m = parseMesh(fs.readFileSync(abs, 'utf8'));
  const out = path.join(ROOT, 'data/models', j.id + '.glb');
  fs.writeFileSync(out, glb(m));
  const guid = /guid: (\w+)/.exec(fs.readFileSync(abs + '.meta', 'utf8'))[1];
  const tris = m.idx.length / 3;
  const e = { id: j.id, cat: j.cat, unity: j.src, guid, note: j.note, file: `data/models/${j.id}.glb`, bytes: fs.statSync(out).size, meshCount: 1, verts: m.vc, tris,
    unitScaleFactor: 100, appliedScale: 1, space: 'unity', clips: [] };
  index.models = index.models.filter((x) => x.id !== j.id).concat([e]);
  console.log(`${j.id}: ${m.name} ${m.vc} verts ${tris} tris -> ${path.relative(ROOT, out)} ${e.bytes} bytes`);
}
fs.writeFileSync(IDX, JSON.stringify(index, null, 1));
// default Unity material of the GLB (materials.json glbMaterialMap), = the scene renderer's material
const MJ = path.join(ROOT, 'data/materials.json');
const mj = JSON.parse(fs.readFileSync(MJ, 'utf8'));
for (const j of JOBS) if (j.material) mj.glbMaterialMap[j.id] = { '*': j.material };
fs.writeFileSync(MJ, JSON.stringify(mj, null, 1));
