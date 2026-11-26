#!/usr/bin/env node
// data/env.json v2 = the compact, runtime form of data/scene_graph.json (shipped inside the studio and every export).
//   node pipeline/scene/build_scene_graph.mjs && node pipeline/runtime/build_env.mjs
// Compact node: { i:id, n:name, p:parentIndex|-1, t:[pos] | [pos,quat] | [pos,quat,scale] (Unity local, rounded),
//   r:index into graph.renderers ('model|node'), x:[index into graph.materialNames | -1], e:{kind,id}, l:layer code
//   (graph.layers), a:0 (inactive self), d:1 (renderer disabled), s:1 (skinned), sp:{size,pivot,color,flip,order} (sprite) }
// The export packer collects `model` / `materials` keys from env; they are listed once in `models` / `materials`.
// Legacy keys `groups`/`unplaced` stay (empty) for old test fixtures.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const g = JSON.parse(fs.readFileSync(process.env.GRAPH ? path.resolve(ROOT, process.env.GRAPH) : path.join(ROOT, 'data/scene_graph.json'), 'utf8'));
const r = (v, k = 1e4) => Math.round(v * k) / k;
const idx = new Map(g.nodes.map((n, i) => [n.id, i]));
const usedKeys = new Set();
// shared tables: renderers point at 'model|node' (r) and materials (x) by index
const rTable = [], rIdx = new Map(), mTable = [], mIdx = new Map();
const ix = (tab, map, v) => { if (!map.has(v)) { map.set(v, tab.length); tab.push(v); } return map.get(v); };
const LAYER = { ground: 'g', road: 'r', trees: 't', buildings: 'b', gameplay: 'p', fx: 'f' };
// slot GameObjects (parents of log renderers) keep their Unity key: level storage.stackVisuals[].id refers to them
const slotParents = new Set(g.nodes.filter((n) => n.model === 'log_wood').map((n) => n.parentId));
const nodes = g.nodes.map((n) => {
  // t = [pos] | [pos, rot] | [pos, rot, scale]: identity rotation / unit scale are left out
  const rot = n.local.rot.map((v) => r(v, 1e5)), sc = n.local.scale.map((v) => r(v, 1e4));
  const ident = rot[0] === 0 && rot[1] === 0 && rot[2] === 0 && Math.abs(rot[3]) === 1, unit = sc.every((v) => v === 1);
  const t = [...n.local.pos.map((v) => r(v)), ...(ident && unit ? [] : rot), ...(unit ? [] : sc)];
  const o = { i: n.id, n: n.name, p: n.parentId ? idx.get(n.parentId) : -1, t };
  if (n.model) {
    o.r = ix(rTable, rIdx, `${n.model}|${n.node ?? ''}`);
    if (n.materials?.length) o.x = n.materials.map((m) => (m === null ? -1 : ix(mTable, mIdx, m)));
    if (n.meshMatrix) usedKeys.add(n.meshMatrix);
  }
  if (n.sprite) o.sp = n.sprite;
  if (slotParents.has(n.id) && n.unityKey && n.unityKey !== n.id) o.u = n.unityKey;
  if (n.entity) o.e = n.entity;
  if (n.layer !== 'props') o.l = LAYER[n.layer] || n.layer;
  if (n.active === false) o.a = 0;
  if (n.rendererEnabled === false) o.d = 1;
  if (n.skinned) o.s = 1;
  return o;
});
const meshMatrices = {};
for (const k of usedKeys) if (g.meshMatrices[k]) meshMatrices[k] = g.meshMatrices[k].map((v) => r(v, 1e6));
// models drawn at start or toggled by gameplay; hidden-only decor models (e.g. the inactive cutting workshop) stay out of
// exports (the nodes remain; their geometry is simply absent)
const models = [...new Set(g.nodes.filter((n) => !n.hidden || n.layer === 'gameplay').map((n) => n.model).filter((m) => m && !m.startsWith('builtin:') && m !== 'sprite'))].sort();
const materials = [...new Set(g.nodes.flatMap((n) => n.materials || []).filter((m) => m && !m.startsWith('fbx:')))].sort();
const env = {
  schema: 'lumbercity.env/2', generator: 'pipeline/runtime/build_env.mjs from data/scene_graph.json',
  space: 'unity local TRS per node (left-handed); meshMatrices are three-space column-major (geometry -> node frame)',
  graph: { schema: g.schema, compact: 2, renderers: rTable, materialNames: mTable, layers: Object.fromEntries(Object.entries(LAYER).map(([k, v]) => [v, k])), nodes, meshMatrices, environment: g.environment },
  models: models.map((model) => ({ model })), materials,
  groups: [], unplaced: [],
};
const out = process.env.OUT ? path.resolve(ROOT, process.env.OUT) : path.join(ROOT, 'data/env.json'); // map2: GRAPH=<scene_graph.json> OUT=<env.json>
fs.writeFileSync(out, JSON.stringify(env));
console.log(`env.json ${fs.statSync(out).size} bytes, ${nodes.length} nodes, ${Object.keys(meshMatrices).length} mesh matrices, ${models.length} models`);
