#!/usr/bin/env node
// Map_3 decor (docs/MAP3.md "Decor"): extra trees, under-construction timber frames (work-site shells), log piles and debris
// on the empty sand south of the river (between the river and the roads/sawmills). ADDITIVE and map3-only: appends scene graph
// nodes (kind env, parentId null) to data/maps/map3/map3.json and adds the mesh matrix keys they need. Gameplay data
// (levelPatch, baseLevel, trees to chop) is not touched. Models: m3_asset_m3 trees, m3_assets_pack debris (existing keys),
// m3_bld_* frames (convert_models.mjs jobs), log_wood LogRaw (env.json key), sawmill_m1_building_break (env.json).
// Idempotent: previous '#m3decor' nodes are removed first, all placement is seeded / grid-searched (same output every run).
// Run AFTER build_map3.mjs / map3_flow.mjs (a graph rebuild drops these nodes): node pipeline/scene/map3_decor.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { glbNodes } from './glb_nodes.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FILE = path.join(ROOT, 'data/maps/map3/map3.json');
const ID_PREFIX = '#m3decor';
// Zone (Unity metres, x / z): sand between the river (z 3..13) and the roads / sawmills (z < -2 near x -62, sawmills z -29).
const ZONE = { x0: -86, x1: -66, z0: -40, z1: -4 };
const GROUND_Y = -0.8; // shortcut: sand height estimated from nearby ground props (-1.6..0), not measured; check in Studio, upgrade by sampling ground meshes
const SEED = 3303;
const TREE_COUNT = 12;
const BUILDING = { x: -76, z: -24, yaw: 90 }; // old half-ruined sawmill (footprint half extents from convert_info 8.9 x 6.7), yaw 90 puts the long side along z
const KEEP_SAWMILL = false; // shortcut: sawmill ruin kept (zone is full: with it removed only 1 frame fits, see docs/MAP3.md); set false to swap it for the frames
const FRAME_COUNT = 3;
const FRAME_MARGIN = 1.0; // clearance (m) around frames, logs and props
const LOG_PILES = 2, LOGS_PER_PILE = 3;
const PROP_COUNT = 4;
const MAT_BUILDING = ['M_Color 3']; // shortcut: FBX material names (Material.001, Slot.002, __DEFAULT) are not mapped to Unity names; the sawmill's name is reused
const FRAMES = [
  { model: 'm3_bld_debark_break', node: 'Building_Break_002', name: 'frame_debark' },
  { model: 'm3_bld_cutting_break', node: 'Building_Break_001', name: 'shell_cutting' },
  { model: 'm3_bld_wooden_break', node: 'Building_WoodenBox', name: 'partial_wooden' },
];
const PROPS = ['rock_2', 'rock_3', 'trash_2', 'trash_3']; // m3_assets_pack nodes already keyed in map3 (debris next to the frames)

const rd = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const rnd = (() => { let s = SEED >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const qYaw = (deg) => new THREE.Quaternion().setFromAxisAngle(Y_AXIS, (deg * Math.PI) / 180);
const q4 = (q) => [+q.x.toFixed(6), +q.y.toFixed(6), +q.z.toFixed(6), +q.w.toFixed(6)];
const r3 = (v) => v.map((x) => +x.toFixed(4));
const FLIP = new THREE.Matrix4().makeRotationY(Math.PI); // same convention as build_scene_graph.mjs meshMatrix(): L = FLIP * node global
const RX90 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2); // lying log (map2 LogRaw rot)

const b = rd('data/maps/map3/map3.json');
const env = rd('data/env.json');
b.sceneGraph.nodes = b.sceneGraph.nodes.filter((n) => !String(n.id).startsWith(ID_PREFIX)); // idempotent: drop our previous run
b.sceneGraph.meshMatrices = b.sceneGraph.meshMatrices || {};
const OWN_KEYS = new Set(FRAMES.map((f) => `${f.model}|${f.node}`)); // 2026-11-12: the Unity scene now uses other m3_bld_* models too (Chipping/Barrel/DeBarking): drop only our own keys
for (const k of Object.keys(b.sceneGraph.meshMatrices)) if (OWN_KEYS.has(k)) delete b.sceneGraph.meshMatrices[k]; // re-added below
const N = b.sceneGraph.nodes;

// --- obstacles: everything already placed on the map (not ground) plus the gameplay paths
const inBox = (x, z, m) => x > ZONE.x0 - m && x < ZONE.x1 + m && z > ZONE.z0 - m && z < ZONE.z1 + m;
const pts = []; // {x, z, r}
for (const n of N) {
  const p = n.world && n.world.pos;
  if (!p || n.layer === 'ground' || !inBox(p[0], p[2], 12)) continue;
  pts.push({ x: p[0], z: p[2], r: 3 });
}
for (const r of b.levelPatch.routes || []) for (const q of r.points) if (inBox(q.pos[0], q.pos[2], 12)) pts.push({ x: q.pos[0], z: q.pos[2], r: 4 });
for (const p of b.river.paths) for (const q of p) pts.push({ x: q[0], z: q[2], r: 6 });
for (const q of b.river.conveyor.points) pts.push({ x: q[0], z: q[2], r: 4 });
pts.push({ x: b.river.net.pos[0], z: b.river.net.pos[2], r: 6 }, { x: b.river.storagePos[0], z: b.river.storagePos[2], r: 6 });
for (const t of (Array.isArray(b.levelPatch.trees) ? b.levelPatch.trees : Object.values(b.levelPatch.trees.items))) pts.push({ x: t.pos[0], z: t.pos[2], r: 3 });

// old sawmill footprint (node-local, Unity yaw): |lx| <= 8.9 along local x, |lz| <= 6.7 along local z, plus clearance
const cy = Math.cos((BUILDING.yaw * Math.PI) / 180), sy = Math.sin((BUILDING.yaw * Math.PI) / 180);
const inBuilding = (x, z, m = 1.5) => {
  const dx = x - BUILDING.x, dz = z - BUILDING.z;
  const lx = dx * cy - dz * sy, lz = dx * sy + dz * cy; // world offset -> building local (Unity yaw about y)
  return Math.abs(lx) <= 8.9 + m && Math.abs(lz) <= 6.7 + m;
};
const clear = (x, z, minSpacing, placed) => {
  if (x < ZONE.x0 + 1.5 || x > ZONE.x1 - 1.5 || z < ZONE.z0 + 1.5 || z > ZONE.z1 - 1.5) return false;
  if (inBuilding(x, z)) return false;
  if (pts.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + 1.5)) return false;
  return placed.every((p) => Math.hypot(p.x - x, p.z - z) >= minSpacing);
};

// --- trees (seeded, deterministic; same loop as the first version so the existing trees keep their places)
const items = [];
const treeModels = [
  { model: 'm3_asset_m3', node: 'Tree_M3', meshMatrix: 'm3_asset_m3|Tree_M3', materials: ['M_Color 3_Tree_M3_2'], sMin: 0.9, sMax: 1.15 },
  { model: 'm3_asset_m3', node: 'Tree_M3.001', meshMatrix: 'm3_asset_m3|Tree_M3.001', materials: ['M_Color 3_Tree_M3'], sMin: 1.1, sMax: 1.3 },
];
let tries = 0;
const placedXZ = [];
while (items.filter((i) => i.kind === 'tree').length < TREE_COUNT && tries++ < 20000) {
  const x = ZONE.x0 + rnd() * (ZONE.x1 - ZONE.x0), z = ZONE.z0 + rnd() * (ZONE.z1 - ZONE.z0);
  if (!clear(x, z, 4.5, placedXZ)) continue;
  const tm = treeModels[items.length % 2];
  const s = tm.sMin + rnd() * (tm.sMax - tm.sMin);
  items.push({ kind: 'tree', ...tm, pos: [x, GROUND_Y, z], yaw: rnd() * 360, scale: s, layer: 'trees' });
  placedXZ.push({ x, z });
}
if (items.length !== TREE_COUNT) throw new Error(`only ${items.length}/${TREE_COUNT} trees fit in the zone`);

// --- occupancy for the new items (deterministic first-fit grid search)
const occ = []; // placed AABBs {minX,maxX,minZ,maxZ}
const circles = [...pts, ...placedXZ.map((p) => ({ x: p.x, z: p.z, r: 2.5 }))];
const hitCircle = (c, r, a) => Math.hypot(Math.max(a.minX, Math.min(c.x, a.maxX)) - c.x, Math.max(a.minZ, Math.min(c.z, a.maxZ)) - c.z) < r;
const overlap = (a, o, m) => a.minX < o.maxX + m && a.maxX > o.minX - m && a.minZ < o.maxZ + m && a.maxZ > o.minZ - m;
const fitsZone = (a) => a.minX >= ZONE.x0 + 0.5 && a.maxX <= ZONE.x1 - 0.5 && a.minZ >= ZONE.z0 + 0.5 && a.maxZ <= ZONE.z1 - 0.5;
const fits = (a, margin) => fitsZone(a) && circles.every((c) => !hitCircle(c, c.r + margin, a)) && occ.every((o) => !overlap(a, o, margin));
const GRID = [];
for (let z = ZONE.z0; z <= ZONE.z1; z += 0.5) for (let x = ZONE.x0; x <= ZONE.x1; x += 0.5) GRID.push({ x, z });

if (KEEP_SAWMILL) occ.push({ minX: BUILDING.x - 6.7, maxX: BUILDING.x + 6.7, minZ: BUILDING.z - 8.9, maxZ: BUILDING.z + 8.9 });

// extent of a GLB mesh node after the mesh matrix M, then the world rotation q; relative to the node origin
function relExtent(model, node, M, q) {
  const nd = glbNodes(path.join(ROOT, 'data/models', model + '.glb')).find((x) => x.name === node);
  if (!nd) throw new Error(`GLB node ${model}|${node} not found`);
  const { min, max } = nd.box;
  const ext = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity, minY: Infinity, maxY: -Infinity };
  for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
    const v = new THREE.Vector3(x, y, z).applyMatrix4(M).applyQuaternion(q);
    ext.minX = Math.min(ext.minX, v.x); ext.maxX = Math.max(ext.maxX, v.x);
    ext.minZ = Math.min(ext.minZ, v.z); ext.maxZ = Math.max(ext.maxZ, v.z);
    ext.minY = Math.min(ext.minY, v.y); ext.maxY = Math.max(ext.maxY, v.y);
  }
  return ext;
}
const place = (ext, pos) => ({ minX: pos.x + ext.minX, maxX: pos.x + ext.maxX, minZ: pos.z + ext.minZ, maxZ: pos.z + ext.maxZ });

// --- frames (under-construction timber frames / shells). M = FLIP * node global, as build_scene_graph.mjs writes it.
const frameNodes = [];
for (const f of FRAMES.slice(0, FRAME_COUNT)) {
  const nd = glbNodes(path.join(ROOT, 'data/models', f.model + '.glb')).find((x) => x.name === f.node);
  if (!nd) throw new Error(`GLB node ${f.model}|${f.node} not found`);
  const M = new THREE.Matrix4().multiplyMatrices(FLIP, nd.G);
  let found = null;
  for (const yaw of [0, 90]) {
    const ext = relExtent(f.model, f.node, M, qYaw(yaw));
    for (const p of GRID) {
      const a = place(ext, p);
      if (fits(a, FRAME_MARGIN)) { found = { yaw, pos: p, ext, a }; break; }
    }
    if (found) break;
  }
  if (!found) { console.log(`frame ${f.name}: no free spot in the zone (skipped)`); continue; }
  occ.push(found.a);
  frameNodes.push({ f, M, ...found });
}

// --- log piles (lying LogRaw, the Map_1/2 env mesh matrix). Each pile = one cluster footprint, logs side by side.
const logM = env.graph.meshMatrices['log_wood|LogRaw'];
if (!logM) throw new Error('log_wood|LogRaw mesh matrix not found in data/env.json');
const logMat = new THREE.Matrix4().fromArray(logM);
const logNodes = [];
for (let pile = 0; pile < LOG_PILES; pile++) {
  const yaw = pile % 2 ? 90 : 0;
  const q = qYaw(yaw).multiply(RX90);
  const ext = relExtent('log_wood', 'LogRaw', logMat, q);
  const step = 1.3, half = ((LOGS_PER_PILE - 1) / 2) * step;
  const dir = { x: Math.cos((yaw * Math.PI) / 180), z: -Math.sin((yaw * Math.PI) / 180) };
  const logR = Math.max(Math.abs(ext.maxX - ext.minX), Math.abs(ext.maxZ - ext.minZ)) / 2;
  const cl = (c) => ({ minX: c.x - half * Math.abs(dir.x) - logR, maxX: c.x + half * Math.abs(dir.x) + logR, minZ: c.z - half * Math.abs(dir.z) - logR, maxZ: c.z + half * Math.abs(dir.z) + logR });
  let c0 = null;
  for (const p of GRID) if (fits(cl(p), 1.0)) { c0 = p; break; }
  if (!c0) { console.log(`log pile ${pile}: no free spot (skipped)`); continue; }
  occ.push(cl(c0));
  for (let i = 0; i < LOGS_PER_PILE; i++) {
    const o = (i - (LOGS_PER_PILE - 1) / 2) * step;
    logNodes.push({ pos: { x: c0.x + o * dir.x, z: c0.z + o * dir.z }, yaw, q, ext });
  }
}

// --- debris props next to the frames (existing m3_assets_pack keys, no new matrix)
const propNodes = [];
for (const name of PROPS.slice(0, PROP_COUNT)) {
  const key = `m3_assets_pack|${name}`;
  if (!b.sceneGraph.meshMatrices[key]) continue;
  let spot = null;
  for (const p of GRID) { const a = { minX: p.x - 1.2, maxX: p.x + 1.2, minZ: p.z - 1.2, maxZ: p.z + 1.2 }; if (fits(a, 1.0)) { spot = p; break; } }
  if (!spot) continue;
  occ.push({ minX: spot.x - 1.2, maxX: spot.x + 1.2, minZ: spot.z - 1.2, maxZ: spot.z + 1.2 });
  propNodes.push({ name, key, pos: spot, yaw: Math.round(rnd() * 360) });
}

// --- nodes
const added = [];
const push = (it) => {
  const i = added.length + 1;
  const tr = { pos: r3(it.pos), rot: it.rot, scale: it.scale };
  added.push({
    id: `${ID_PREFIX}${String(i).padStart(3, '0')}`, name: `Decor_M3_${it.kind}_${String(i).padStart(2, '0')}`,
    parentId: null, kind: 'env', unityKey: null, model: it.model, node: it.node, meshMatrix: it.meshMatrix, materials: it.materials,
    world: tr, local: { ...tr }, active: true, layer: it.layer,
  });
};
for (const it of items) {
  push({ kind: it.kind, model: it.model, node: it.node, meshMatrix: it.meshMatrix, materials: it.materials, pos: it.pos, rot: q4(qYaw(it.yaw)), scale: [it.scale, it.scale, it.scale], layer: it.layer });
}
if (KEEP_SAWMILL) {
  const envIdx = env.graph.renderers.indexOf('sawmill_m1_building_break|polySurface1513.001');
  if (envIdx < 0) throw new Error('break building renderer not found in data/env.json');
  const brk = env.graph.meshMatrices['sawmill_m1_building_break|polySurface1513.001'];
  if (!brk) throw new Error('break building mesh matrix not found in data/env.json');
  b.sceneGraph.meshMatrices['sawmill_m1_building_break|polySurface1513.001'] = brk;
  push({ kind: 'building', model: 'sawmill_m1_building_break', node: 'polySurface1513.001', meshMatrix: 'sawmill_m1_building_break|polySurface1513.001', materials: ['M_Color 3'], pos: [BUILDING.x, GROUND_Y, BUILDING.z], rot: q4(qYaw(BUILDING.yaw)), scale: [1, 1, 1], layer: 'buildings' });
}
for (const fn of frameNodes) {
  const key = `${fn.f.model}|${fn.f.node}`;
  b.sceneGraph.meshMatrices[key] = fn.M.toArray().map((v) => Math.round(v * 1e6) / 1e6);
  push({ kind: 'frame', model: fn.f.model, node: fn.f.node, meshMatrix: key, materials: MAT_BUILDING, pos: [fn.pos.x, GROUND_Y - fn.ext.minY, fn.pos.z], rot: q4(qYaw(fn.yaw)), scale: [1, 1, 1], layer: 'buildings' });
}
if (logNodes.length && !('log_wood|LogRaw' in b.sceneGraph.meshMatrices)) b.sceneGraph.meshMatrices['log_wood|LogRaw'] = logM; // base map3 already has this key: never overwrite it
for (const l of logNodes) {
  push({ kind: 'log', model: 'log_wood', node: 'LogRaw', meshMatrix: 'log_wood|LogRaw', materials: ['M_Wood'], pos: [l.pos.x, GROUND_Y - l.ext.minY, l.pos.z], rot: q4(l.q), scale: [1, 1, 1], layer: 'props' });
}
for (const p of propNodes) {
  const src = N.find((n) => n.model === 'm3_assets_pack' && n.node === p.name);
  push({ kind: 'prop', model: 'm3_assets_pack', node: p.name, meshMatrix: p.key, materials: src ? src.materials : MAT_BUILDING, pos: [p.pos.x, GROUND_Y, p.pos.z], rot: q4(qYaw(p.yaw)), scale: [1, 1, 1], layer: 'props' });
}

// self-check: every new item stays in the zone, trees stay off each other
for (const n of added) {
  const [x, , z] = n.world.pos;
  if (x < ZONE.x0 || x > ZONE.x1 || z < ZONE.z0 || z > ZONE.z1) throw new Error(`${n.name} outside zone at ${x},${z}`);
}

b.sceneGraph.nodes.push(...added);
b.decor = {
  generator: 'pipeline/scene/map3_decor.mjs', zone: ZONE, seed: SEED, groundY: GROUND_Y, count: added.length, keptSawmill: KEEP_SAWMILL,
  items: added.map((n) => ({ id: n.id, name: n.name, model: n.model, node: n.node, pos: n.world.pos, yawDeg: +(2 * Math.atan2(n.world.rot[1], n.world.rot[3]) * 180 / Math.PI).toFixed(1), scale: n.world.scale[0] })),
};
fs.writeFileSync(FILE, JSON.stringify(b));
console.log(`map3 decor: ${added.length} nodes (${items.length} trees, ${frameNodes.length} frames, ${logNodes.length} logs, ${propNodes.length} props, sawmill ${KEEP_SAWMILL ? 1 : 0})`);
for (const n of added) console.log(n.id, n.name, n.model, n.node, JSON.stringify(n.world.pos), 'scale', n.world.scale[0]);
