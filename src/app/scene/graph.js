// Scene model for the editor (SCENE): the Unity scene graph as the world draws it (data/env.json `graph`, the compact
// form of data/scene_graph.json) with ORIGINAL world transforms (Unity space), children, depth, layers, entities,
// and the "pick root" of every node (what a click in the viewport selects). Plus level.addedNodes.
import * as THREE from 'three';
import { decodeGraph, unityTRS, toUnityTRS } from '../../runtime/world.js';

export const LAYERS = ['ground', 'road', 'props', 'trees', 'buildings', 'gameplay', 'fx'];
export const LAYER_BIT = { ground: 1, road: 2, props: 3, trees: 4, buildings: 5, gameplay: 6, fx: 7 };
const SMALL_GROUP = 8; // a click climbs from the clicked renderer to the outermost parent with <= 8 children

// entity kind in the graph -> selection kind used by the studio (V1 viewport / validation refs)
export const SEL_KIND = { truckSpawn: 'spawn' };
export const GRAPH_KIND = { spawn: 'truckSpawn' };

let cached = null;
export function sceneModel(env) {
  if (cached && cached.env === env) return cached;
  const g = decodeGraph(env);
  const nodes = [];
  const byId = new Map();
  const mats = new Map();
  for (const d of g ? g.nodes : []) {
    const parent = d.parentId ? byId.get(d.parentId) : null;
    const local = unityTRS(d.local.pos, d.local.rot, d.local.scale);
    const wm = parent ? new THREE.Matrix4().multiplyMatrices(mats.get(parent.id), local) : local;
    mats.set(d.id, wm);
    const n = {
      id: d.id, name: d.name || '(?)', parentId: parent ? parent.id : null, layer: d.layer || 'props', entity: d.entity || null,
      model: d.model || null, active: d.active !== false, local: d.local, world: toUnityTRS(wm), children: [], depth: parent ? parent.depth + 1 : 0,
      index: nodes.length, pickRoot: null, entityRoot: null,
    };
    if (parent) parent.children.push(n);
    nodes.push(n);
    byId.set(n.id, n);
  }
  // entity ancestor + pick root
  for (const n of nodes) {
    const p = n.parentId ? byId.get(n.parentId) : null;
    n.entityRoot = n.entity ? n : (p ? p.entityRoot : null);
  }
  for (const n of nodes) {
    if (n.entityRoot) { n.pickRoot = n.entityRoot; continue; }
    let c = n;
    for (;;) {
      const p = c.parentId ? byId.get(c.parentId) : null;
      if (!p || p.depth < 2 || p.children.length > SMALL_GROUP) break;
      c = p;
    }
    n.pickRoot = c;
  }
  const roots = nodes.filter((n) => !n.parentId);
  const entities = nodes.filter((n) => n.entity);
  cached = { env, nodes, byId, roots, entities, environment: g?.environment || null };
  return cached;
}

export const isAdded = (level, id) => !!(level?.addedNodes || []).some((a) => a.id === id);
export const addedById = (level, id) => (level?.addedNodes || []).find((a) => a.id === id) || null;

// Node id behind a studio selection ({kind:'node', id} | {kind:<entity kind>, id} | {..., node})
export function nodeOfSel(model, sel) {
  if (!sel) return null;
  if (sel.node) return sel.node;
  if (sel.kind === 'node') return sel.id;
  if (sel.kind === 'route' || sel.kind === 'camera' || sel.kind === 'focus' || sel.kind === 'marker') return null; // marker: SAWMILL scene/markers.js
  const gk = GRAPH_KIND[sel.kind] || sel.kind;
  const e = model.entities.find((n) => n.entity.kind === gk && (n.entity.id === sel.id || n.id === sel.id))
    || model.entities.find((n) => n.entity.id === sel.id || n.id === sel.id);
  return e ? e.id : null;
}
export function selNodes(model, sel) {
  if (!sel) return [];
  if (Array.isArray(sel.nodes) && sel.nodes.length) return sel.nodes.slice();
  const id = nodeOfSel(model, sel);
  return id ? [id] : [];
}
// Selection object for a node id (entity nodes keep the V1 {kind, id} shape so V1 panels/tests understand them)
export function selFor(model, level, id, nodes) {
  const n = model.byId.get(id);
  const base = n && n.entity ? { kind: SEL_KIND[n.entity.kind] || n.entity.kind, id: n.entity.id, node: id } : { kind: 'node', id, node: id, added: isAdded(level, id) || undefined };
  if (nodes && nodes.length > 1) base.nodes = nodes.slice();
  return base;
}

// name of a node (graph or added)
export function nodeName(model, level, id) {
  const n = model.byId.get(id);
  if (n) return n.name;
  const a = addedById(level, id);
  return a ? (a.name || a.model) : id;
}

// path "A / B / C" for search results
export function nodePath(model, id) {
  const out = [];
  let n = model.byId.get(id);
  while (n) { out.unshift(n.name); n = n.parentId ? model.byId.get(n.parentId) : null; }
  return out.join(' / ');
}

// true when the node or one of its ancestors is locked / hidden in level.sceneOverrides
export function flagUp(model, level, id, flag) {
  const o = level?.sceneOverrides || {};
  let n = model.byId.get(id);
  if (!n) return !!o[id]?.[flag];
  while (n) { if (o[n.id]?.[flag]) return true; n = n.parentId ? model.byId.get(n.parentId) : null; }
  return false;
}

// Graph for shared moveNode/resetNode: original world transforms, with `cur` (id -> current Unity world TRS)
// replacing the nodes being moved (their parent may already be moved).
export function opsGraph(model, cur) {
  if (!cur || !Object.keys(cur).length) return { nodes: model.nodes };
  return { nodes: model.nodes.map((n) => (cur[n.id] ? { ...n, world: cur[n.id] } : n)) };
}
