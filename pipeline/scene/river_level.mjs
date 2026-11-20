// Lumber River template level from Assets/Scenes/Map1_River.unity (LEVEL-R5, CONTRACTS_V11 §1-§3).
// Inputs: data/scene_river.json (every GameObject, SCENE-R5), data/river_scene_map.json (footprints, labels, camera),
// GLB node boxes (pipeline/scene/glb_nodes.mjs on data/models). Output: buildRiverLevel() = defaultRiverLevel() with the
// scene-specified fields replaced; every template value the scene does not give is listed in level.build.kept.
//
// FRAME (lead decision, VIEW-R5 verified on m2):
//   sceneToLevel(world) : Unity world -> level frame (Asset_Map001 root removed, unrotated). The ONLY conversion.
//   Decor, sceneObjects and belt transforms stay in level-frame Unity terms (the view flips z through unityMatrix).
//   Sim-space (machines, zones, pads, trucks, belt paths, river, spawn, money) = simOf(): [x, -z] of the level frame.
//   Sim rotations = simYaw(): front = (sin r, cos r); a level yaw t becomes (180 - t), matching the unityMatrix yaw.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultRiverLevel, beltWorldPath, beltAxisOf, itemLook, ITEMS_DEFAULT } from '../../src/games/lumber_river/level.js';
import * as THREE from 'three';
import { glbNodes } from './glb_nodes.mjs';
import { sceneMatrix } from '../../src/runtime/river/scene_objects.js';
import { zoneFromVisual } from '../../src/games/lumber_river/zones.js';
import { defaultPaths } from '../../src/games/lumber_river/paths.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const readJson = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const r4 = (v) => Math.round(v * 1e4) / 1e4;
// glbNodes returns THREE.Vector3-like bounds (x,y,z or array)
const toA = (p) => (Array.isArray(p) ? p : [p.x, p.y, p.z]);
const norm360 = (d) => ((d % 360) + 360) % 360;

// ---- the frame (the only place that knows the root transform)
export const ROOT_POS = [-7, 0, 12];
// Unity Y of the yard floor (Asset_Map001/Plane, the machines' roots, the fence): the sim floor is y 0 (machines, pads, belts, worker).
// Subtracted so the decor sits on the sim floor: at +0.7 the yard plane buried pad tiles, belts and the worker's feet (measured, docs/RIVER_RUNTIME.md R5 round 4).
export const FLOOR_Y = 0.7;
export const ROOT_YAW = 34.42;
export const RIVER_ZONES_STAMP = 'Map1_River@2026-10-23';
export function sceneToLevel(w) {
  const a = (ROOT_YAW * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const dx = w[0] - ROOT_POS[0], dz = w[2] - ROOT_POS[2];
  return [r4(c * dx - s * dz), r4(w[1] - ROOT_POS[1] - FLOOR_Y), r4(s * dx + c * dz)];
}
export const levelYaw = (worldYawDeg) => norm360(worldYawDeg - ROOT_YAW);
// view.scene.gameplay (VIEW-R7): Pos_1 in the view frame (sim = [x, -z] of the level frame, y above the floor)
export function gameplayView(wp) {
  const L = sceneToLevel(wp.worldPos), pitch = (wp.worldEuler[0] * Math.PI) / 180, yaw = (levelYaw(wp.worldEuler[1]) * Math.PI) / 180;
  const sx = L[0], sy = L[1], sz = -L[2];
  const fx = Math.sin(yaw) * Math.cos(pitch), fz = -Math.cos(yaw) * Math.cos(pitch), t = sy / Math.sin(pitch);
  return { ground: [r4(sx + fx * t), r4(sz + fz * t)], axisX: [r4(Math.cos((ROOT_YAW * Math.PI) / 180)), r4(-Math.sin((ROOT_YAW * Math.PI) / 180))], unityX: wp.worldPos[0] };
}
// SCENE-R7: the Layout_Level1 and TreeM2 GLBs are re-centred (xz at the mesh box centre, y at its bottom), so the GLB origin is not the
// Unity pivot. The Unity world offset of the GLB origin from the pivot is R * (lossy * (cx, minY, cz)) (Unity meshBoundsLocal of the
// object's own mesh). Checked per piece against Renderer.bounds by pipeline/scene/river_bounds.mjs (docs/RIVER_PARITY.md "Ground").
let DUMP_OBJS = null;
export function dumpOf(o) { // Unity dump object of a scene object: same path, nearest world position (paths repeat for tree instances)
  DUMP_OBJS ??= JSON.parse(fs.readFileSync(path.join(ROOT, 'data/scene_river_unity_all.json'), 'utf8')).objects;
  let best = null, bd = Infinity;
  for (const c of DUMP_OBJS) if (c.path === o.path) {
    const d = Math.hypot(c.worldPosition[0] - o.world.pos[0], c.worldPosition[1] - o.world.pos[1], c.worldPosition[2] - o.world.pos[2]);
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}
// SCENE-R7: a GLB whose one mesh node keeps an xz translation (the exporter kept the FBX pivot: sawmill_layout 'Cube', slot_corners
// 'Plane005') is placed with its pivot moved back by R * S * t, so the mesh lands where Unity draws it (river_bounds.mjs). Level frame, xz only.
export function glbPivotCorrXZ(asset, node, rot, scale) {
  const file = path.join(ROOT, 'data/models', asset + '.glb');
  if (!fs.existsSync(file)) return [0, 0];
  const want = node ? node.replace(/\./g, '') : null;
  const hit = glbNodes(file).filter((x) => (want ? x.name.replace(/\./g, '') === want : true));
  if (hit.length !== 1) return [0, 0];
  const t = new THREE.Vector3().setFromMatrixPosition(hit[0].G);
  if (Math.hypot(t.x, t.z) < 0.01) return [0, 0];
  const v = t.applyMatrix4(sceneMatrix([0, 0, 0], rot, scale)); // R * S * t in three space; to Unity-level (z sign back)
  return [r4(v.x), r4(-v.z)];
}
// Level-frame pivot of a decor item: the Unity pivot + the GLB origin offset (meshOffsetW) + the xz GLB pivot correction; road lift on y
export function decorPosOf(o, asset, node, rot, scale, layer) { return decorPosFromDump(dumpOf(o), asset, node, rot, scale, layer); }
export function decorPosFromDump(u, asset, node, rot, scale, layer) { // u = Unity dump object (world position, mesh bounds)
  const off = node ? [0, 0, 0] : meshOffsetW(u); // a node of a whole GLB (LumberAds) keeps its own frame
  const p = sceneToLevel(u.worldPosition.map((v, k) => v + off[k]));
  const c = glbPivotCorrXZ(asset, node, rot, scale);
  return [r4(p[0] - c[0]), r4(p[1] + (layer === 'road' ? TUNE.roadLift : 0)), r4(p[2] - c[1])];
}
export function meshOffsetW(c) { // Unity world offset from the pivot to the GLB origin (zero for objects without a mesh)
  const mb = c && c.meshFilter && c.meshFilter.meshBoundsLocal;
  if (!mb) return [0, 0, 0];
  const v = new THREE.Vector3(mb.center[0], mb.center[1] - mb.size[1] / 2, mb.center[2]).multiply(new THREE.Vector3(...c.lossyScale));
  v.applyQuaternion(new THREE.Quaternion(...c.worldRotation));
  return [v.x, v.y, v.z];
}
export const simOf = (l) => [r4(l[0]), r4(-l[2])];
export const simYaw = (levelYawDeg) => norm360(180 - levelYawDeg);

const MACHINE_SCALE = 3;
export const RIVER_CAMERA = { visibleHeight: 100, landscapeHeight: 100 }; // VIEW-R7: Pos_1 is orthographic size 50 in both orientations (docs/RIVER_PARITY.md Camera) // view.camera.river (metres); TUNE.camera points here
// LEVEL-R5 economy tuning (lead: speed 10-12, pad prices are the scene labels). Template values, measured with the real bot:
// seeds 1-3 base first money 46.2 / 46.6 / 50.0 s, Level 2 535 / 433 / 492 s (docs/RIVER_SIM.md). Every value is a template change.
const TUNE = {
  workerSpeed: 12, carry: 32, price: 70, truckCapacity: 6, yieldPerLog: 2,
  workerHeight: 7.88, // m: the placed MC_Worker (scene instance, renderer bounds; docs/RIVER_PARITY.md "Worker"). Read by the level, not by the carry anchors (view.js scales them)
  tpu: { m0: 0.4, m1: 0.5, m2: 0.4 }, // time per unit (s): sawmill was 1.0, cutter 0.8, packer 0.6
  // Scene-to-level values the scene does not give (measured in the Preview, docs/RIVER_RUNTIME.md "R5 round 4"):
  roadLift: 0.01,   // road decor sits this far above the floor (1 cm: depth-buffer safe; Unity's road is 1.3 cm thick, bounds error stays < 2 cm)
  layoutUnit: 0.01, // lay_* decor scale: Unity reports 100, the GLB values are metres (scale 1)
  spawn: [47, 6],   // worker start, sim (x, z): east of machine 1's drop zone, west of the river band (x 55.5)
  camera: RIVER_CAMERA, // view.camera.river: portrait / landscape visible height (m) of the follow camera
};
const BELT_BASE = { speed: 1.5, spacing: 0.4, open: false, material: 'conveyor_glow', appear: { delay: 0.2, duration: 0.8, style: 'assemble' } };

// ---- Unity visuals (CONTRACTS_V12 §0-§1). Input: data/river_zones_unity.json (Unity's own dump). Every renderer / Image / TMP
// of a zone object's subtree is a part; its TRS is Unity LOCAL to the zone root (inverse(rootWorld) * partWorld, decomposed).
// The root is the object's local TRS under Asset_Map001 (the level frame) with the floor shift of sceneToLevel (y - FLOOR_Y).
const UNITY_JSON = 'data/river_zones_unity.json';
const FONT = 'MuseoSansRounded-1000';
// Unity mesh name -> [model, node] (data/models/index.json). Plane.005 is the Layout_Level0 plate (ASSET-R6: slot_corners).
const MESH_NODE = { 'Plane.002': ['slot_asset', 'Plane.002'], 'Plane.005': ['slot_corners', 'Plane.005'] };
// Object -> visual target (the Unity names are the Vietnamese labels of the scene; the mapping is by name, never by position)
export const RIVER_ZONE_MAP = [
  { unity: 'Vùng nạp máy 1', target: 'm0.input' }, { unity: 'Vùng nạp máy 2', target: 'm1.input' }, { unity: 'Vùng nạp máy 3', target: 'm2.input' },
  { unity: 'Vùng nhận thành phẩm 1', target: 'm0.output' }, { unity: 'Vùng nhận thành phẩm 2', target: 'm1.output' }, { unity: 'Vùng nhận thành phẩm 3', target: 'm2.output' },
  { unity: 'Ô nâng cấp máy cưa 1', target: 'pad.up_saw' }, { unity: 'Ô nâng cấp máy cưa 2', target: 'pad.up_cut' }, { unity: 'Ô nâng cấp máy cưa 3', target: 'pad.up_pack' },
  { unity: 'Ô nâng cấp máy cưa 3 (1)', target: 'pad.level2' }, { unity: 'Ô nhận tiền', target: 'money' },
];
// Pads with no Unity object (CONTRACTS_V12 §0, lead R6): a clone of the pad.up_saw visual at the pad's current sim position,
// same yaw, label kept (UPGRADE; HIRE for hire), number bound to cost. The sim positions are the template positions.
export const CLONED_PADS = { hire: [50, 20] }; // CONTRACTS_V13 §4: belt_truck and up_price are removed (no Unity object)
// A clone whose trigger rect overlaps another trigger is pushed off it along the axis of least overlap, plus CLEAR (lead R6).
export const CLEAR = 0.5;
const rectOf = (z) => ({ x0: z.center[0] - z.size[0] / 2, x1: z.center[0] + z.size[0] / 2, z0: z.center[1] - z.size[1] / 2, z1: z.center[1] + z.size[1] / 2 });
const overlaps = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;
function pushOff(c, key, VIS) {
  for (let it = 0; it < 20; it++) {
    const r = rectOf(zoneFromVisual(c));
    const hit = Object.entries(VIS).filter(([k]) => k !== key).map(([, v]) => zoneFromVisual(v)).filter(Boolean)
      .map(rectOf).find((o) => overlaps(r, o));
    if (!hit) break;
    const px = Math.min(r.x1, hit.x1) - Math.max(r.x0, hit.x0), pz = Math.min(r.z1, hit.z1) - Math.max(r.z0, hit.z0);
    const sim = [c.root.pos[0], -c.root.pos[2]]; // sim = [x, -z] of the level frame
    if (px <= pz) sim[0] += ((r.x0 + r.x1) >= (hit.x0 + hit.x1) ? 1 : -1) * (px + CLEAR);
    else sim[1] += ((r.z0 + r.z1) >= (hit.z0 + hit.z1) ? 1 : -1) * (pz + CLEAR);
    c.root.pos = [r5(sim[0]), c.root.pos[1], r5(-sim[1])];
  }
  return c.root.pos;
}
// FIX3-R7 (lead decision, user request): every pad is visible from the start, as in Map1_River. A locked pad shows its price and
// takes no money until its requirements are met (sim.js: a locked pad takes no payment); there is no lock overlay.
const SCHEME = { locked: 'show', done: 'hide' };
const r5 = (v) => Math.round(v * 1e5) / 1e5 + 0, r6 = (v) => Math.round(v * 1e6) / 1e6 + 0; // + 0: no -0 (JSON-stable)
const hexRGBA = (c, bytes = false) => '#' + c.slice(0, 4).map((v) => Math.round(bytes ? v : v * 255).toString(16).padStart(2, '0')).join('');
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
let UNITY = null;
const unityObj = (name) => {
  UNITY ??= JSON.parse(fs.readFileSync(path.join(ROOT, UNITY_JSON), 'utf8'));
  const o = UNITY.objects.find((x) => x.path === `Asset_Map001/${name}`);
  if (!o) throw new Error(`river_level: Unity object missing: ${name}`);
  return o;
};
const trsOf = (M) => {
  const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  M.decompose(p, q, s);
  return { pos: [r5(p.x), r5(p.y), r5(p.z)], rot: [r6(q.x), r6(q.y), r6(q.z), r6(q.w)], scale: [r6(s.x), r6(s.y), r6(s.z)] };
};
// VIEW-R6: no GLB node frame here. zone_mesh.js L(model, node) already holds the GLB frame (conv(F)^-1 · Ry180 · G); applying the
// node rotation again turned Plane.002 by 90 deg (docs/RIVER_RUNTIME.md Round 6).

// Visual of one Unity zone object (CONTRACTS_V12 §1). states: pads only.
export function unityVisual(name, { states = null, clonedFrom = null } = {}) {
  const obj = unityObj(name), root = obj.subtree[0];
  const Wroot = new THREE.Matrix4().fromArray(root.localToWorldMatrix), WrootInv = Wroot.clone().invert();
  const rootTRS = { pos: [r5(root.localPosition[0]), r5(root.localPosition[1] - FLOOR_Y), r5(root.localPosition[2])], rot: root.localRotation.map(r6), scale: root.localScale.map(r6) };
  const parts = [];
  for (const n of obj.subtree.slice(1)) {
    const rel = WrootInv.clone().multiply(new THREE.Matrix4().fromArray(n.localToWorldMatrix));
    const id = slug(n.path.slice(obj.path.length + 1)), base = { id, name: n.name, active: n.activeInHierarchy !== false };
    if (n.renderers && n.renderers.length) {
      const mesh = n.meshFilter.mesh, [model, node] = MESH_NODE[mesh] || [];
      // MACHINE-R11 (CONTRACTS_V17 §0): the pad items ("LogRaw (3)", "Money (2)", ...) are drawn on the pad slots, not by the zone visual
      if (!model && /^(LogRaw|LogDebarked|Plank|Cargo_Box|Money)( \(\d+\))?$/.test(n.name)) continue;
      if (!model) throw new Error(`river_level: unknown zone mesh ${mesh} in ${name}`);
      const M = rel.clone(); // VIEW-R6: the mesh frame is in zone_mesh.js L(model, node)
      parts.push({ ...base, kind: 'mesh', model, node, materials: n.renderers[0].materials.map((m) => m.name), ...trsOf(M) });
    } else if (n.images && n.images.length) {
      const im = n.images[0], rt = n.rectTransform;
      // VIEW-R6 (Unity Image, Simple, preserveAspect false): the sprite's full rect (sprite.rect) is stretched into the RectTransform, so the
      // trimmed texture (textureRect) covers rect * textureRect / sprite.rect. Size and pivot of that sub-rect; the pivot is the sprite pivot.
      const sp = im.sprite, sr = sp.rect, tr = sp.textureRect;
      parts.push({ ...base, kind: 'image', image: `data/textures/river_zone/${slug(sp.name)}.webp`,
        size: [r5(rt.rect.width * tr.width / sr.width), r5(rt.rect.height * tr.height / sr.height)],
        pivot: [r5((sp.pivot[0] - tr.x) / tr.width), r5((sp.pivot[1] - tr.y) / tr.height)], color: hexRGBA(im.color), ...trsOf(rel) });
    } else if (n.texts && n.texts.length) {
      const t = n.texts[0], rt = n.rectTransform;
      const bind = /^\d+$/.test(t.text) ? 'cost' : undefined; // the price: remaining at runtime
      parts.push({ ...base, kind: 'text', text: t.text, ...(bind ? { bind } : {}), font: FONT, fontSize: t.fontSize, color: hexRGBA(t.color),
        align: 'center', valign: 'middle', rect: [r5(rt.rect.width), r5(rt.rect.height)], style: 'normal',
        outline: { width: t.outlineWidth, color: hexRGBA(t.outlineColor, true) }, margin: t.margin.map(r5), ...trsOf(rel) }); // VIEW-R6: TMP margin (l, t, r, b) moves the text area
    }
  }
  return { source: `Map1_River#${obj.path}`, ...(clonedFrom ? { clonedFrom } : {}), root: rootTRS, parts, ...(states ? { states: { ...states } } : {}) };
}
// All visuals of the template (cached): 'm0.input' ... 'money', 'pad.hire' (clone of pad.up_saw, same yaw, at the hire position)
let VIS = null;
export function riverZoneVisuals() {
  if (VIS) return VIS;
  VIS = {};
  for (const { unity, target, clone } of RIVER_ZONE_MAP) {
    if (clone) continue;
    VIS[target] = unityVisual(unity, target.startsWith('pad.') ? { states: SCHEME } : {});
  }
  const costs = Object.fromEntries(defaultRiverLevel().pads.map((p) => [p.id, String(p.cost)])); // the number text shows the remaining (bind cost)
  for (const [id, sim] of Object.entries(CLONED_PADS)) {
    const c = JSON.parse(JSON.stringify(VIS['pad.up_saw']));
    c.source = 'Map1_River#Asset_Map001/Ô nâng cấp máy cưa 1';
    c.clonedFrom = c.source;
    c.root.pos = [sim[0], c.root.pos[1], -sim[1]]; // sim z = -level z
    pushOff(c, 'pad.' + id, VIS);
    for (const p of c.parts) if (p.kind === 'text' && p.bind === 'cost') p.text = costs[id];
    if (id === 'hire') for (const p of c.parts) if (p.kind === 'text' && p.text === 'UPGRADE') p.text = 'HIRE';
    VIS['pad.' + id] = c;
  }
  return VIS;
}

export function findObject(scene, p) {
  const o = scene.objects.find((x) => x.path === p);
  if (!o) throw new Error(`river_level: scene object missing: ${p}`);
  return o;
}

// One via point beside the straight a->b (sim-space) when a machine centre lies within `clear` m of it.
export function autoVia(a, b, obstacles, clear = 8, offset = 9) {
  const dx = b[0] - a[0], dz = b[1] - a[1], len2 = dx * dx + dz * dz || 1, len = Math.sqrt(len2);
  const nx = -dz / len, nz = dx / len;
  for (const o of obstacles) {
    const t = Math.max(0, Math.min(1, ((o[0] - a[0]) * dx + (o[1] - a[1]) * dz) / len2));
    const px = a[0] + dx * t, pz = a[1] + dz * t;
    if (Math.hypot(o[0] - px, o[1] - pz) < clear) {
      const sgn = (o[0] - px) * nx + (o[1] - pz) * nz >= 0 ? 1 : -1;
      return [[r4(o[0] + sgn * nx * offset), r4(o[1] + sgn * nz * offset)]];
    }
  }
  return [];
}

// MACHINE-R11 (CONTRACTS_V17 §0, §3, §4): the river base's machines. Pad stacks = the designer's pad slots (data/river_samples_r11.json,
// written by pipeline/scene/river_samples_r11.mjs; zone centres equal the pad centres, checked here), spin = the sawmill M1 parts of
// m0 only (Dao.008 saw disc, ConveyorRoll.006-008 rollers, about x), paths = the default route (paths.js defaultPaths).
export function riverR11Machines(base) {
  const S = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'river_samples_r11.json'), 'utf8'));
  const PAD = { 'm0.input': ['m0', 'input'], 'm0.output': ['m0', 'output'], 'm1.input': ['m1', 'input'], 'm1.output': ['m1', 'output'], 'm2.input': ['m2', 'input'], 'm2.output': ['m2', 'output'] };
  for (const [key, [id, role]] of Object.entries(PAD)) {
    const pad = S.pads[key], m = base.machines.find((x) => x.id === id), io = m[role];
    const c = io.zone.center;
    if (Math.abs(c[0] - pad.centerSim[0]) > 0.01 || Math.abs(c[1] - pad.centerSim[1]) > 0.01) throw new Error(`river r11: ${key} zone centre ${c} is not the pad centre ${pad.centerSim}`);
    io.stack = { slots: pad.slots.map((q) => q.slice()), q: pad.q.slice(), scale: pad.scale, layers: 3 }; // PADS-R12: 3 layers, gap = item height (pad_slots.js)
  }
  for (const m of base.machines) m.spin = m.id === 'm0' ? ['Dao008', 'ConveyorRoll006', 'ConveyorRoll007', 'ConveyorRoll008'].map((node) => ({ node, axis: 'x' })) : []; // GLB node names (Unity 'Dao.008' loses its dot)
  for (const m of base.machines) m.paths = defaultPaths(base, m.id);
  // E2E-R12: the after path ENDS at the start of the machine's Unity conveyor (the end near it, at the belt surface: the Plane's y), so the
  // derived belt (last point of the after path -> next transform point) runs along the Unity conveyor model. sim = [lx, y, -lz] of the level frame.
  for (const b of base.belts) {
    const c = base.build?.conveyors?.[b.sceneObject], m = base.machines.find((x) => x.id === b.from);
    if (!c || !m) continue;
    const [lx, ly, lz] = c.startLevel, pts = m.paths.after.points;
    pts[pts.length - 1].pos = [r4(lx), r4(ly), r4(-lz)];
  }
  // BELT-AXIS-R12: belt.axis = the centre line of the conveyor model (the Plane) at its surface height, DERIVED from the belt's sceneObject (level.js
  // beltAxisOf; normalizeRiverLevel refreshes it on every load). The after path ends at the axis start at the SAME height (the Plane's y: Unity 2.49 - the
  // yard floor 0.7 = 1.79), so beltRoute = [start, B, end] (A coincides with start and is dropped; an A farther than 0.3 m is kept). The view puts the
  // item's bottom on that height (no drop or climb where the flight lands on the belt).
  for (const b of base.belts) { const ax = beltAxisOf(base, b); if (ax) b.axis = ax; }
  return base;
}
export function buildRiverLevel(opts = {}) { const L = riverR11Machines(buildRiverLevelBase(opts)); riverItemsR11(L); return L; }

// ITEMS-R11 (CONTRACTS_V17 §2): the template's item looks. Kinds: log = LogRaw, plank = LogDebarked, cut = Plank, crate = Cargo_Box
// (ITEMS_DEFAULT, scales from the Map1_River samples). Machines take their kind's look on the machine (input = accepts, product =
// produces). truck_3 (Bot1 prefab, root scale 2): the Truck samples put 2 across x 3 along the truck (Cargo_Box local z spacing 2.36 m,
// x 2.26 m, metres = local x 2); the cargo stack is in the truck group's frame, where the body is 12.5 m long on z (view.js). E2E-R11: the
// grid was 3 across x (overhanging the 5.6 m bed) and 2 along z; now cols 3 along z (cargoSlotFn: cols -> z, rows -> x), rows 2 along x.
function riverItemsR11(base) {
  const clone = (x) => JSON.parse(JSON.stringify(x));
  base.items = clone(ITEMS_DEFAULT);
  for (const m of base.machines) {
    m.inputItem = itemLook(base, m.input.accepts, 'machine');
    m.workItem = clone(m.inputItem);
    m.product = itemLook(base, m.output.produces, 'machine');
    if (m.output.produces === 'crate') { m.product = { ...m.product, state: 'machine', scale: 1 }; m.output.stack.scale = itemLook(base, 'crate', 'pad').scale; } // R14: the crate's world scale is items.kinds.crate.scale (product holder 1, pad stack = pad)
  }
  base.trucks.looks.truck_3 = { pos: [0, 0, 0], rot: [0, 0, 0], scale: [2, 2, 2], cargo: {
    origin: [-1.13, 3.834, -2.356], spacing: [2.264, 2.17, 2.356], cols: 3, rows: 2, layers: 2 } }; // R14: no cargo.scale (the crates' truck scale = items.kinds.crate.scale.truck)
}


function buildRiverLevelBase({ sceneFile = 'data/scene_river.json', mapFile = 'data/river_scene_map.json', modelsDir = 'data/models' } = {}) {
  const scene = readJson(sceneFile);
  const map = readJson(mapFile);
  const L = defaultRiverLevel();
  const tpl = (id) => L.pads.find((p) => p.id === id);
  const mapBy = (arr, name) => {
    const e = arr.find((x) => x.unity === name);
    if (!e) throw new Error(`river_level: map entry missing: ${name}`);
    return e;
  };
  // centre from the scene root; yaw from the root; footprint (object-local) swapped for 90/270 deg
  const label = (entry) => entry.labelTexts.join(' ');
  const labelCost = (entry) => entry.cost;

  // ---- machines (role by chain order; lv1 variant = lowest level present in the scene)
  const MACH = [
    { id: 'm0', kind: 'sawmill', model: 'sawmill_m1_lv3', variant: 'lv3', root: 'Máy cưa 1', inZ: 'Vùng nạp máy 1', outZ: 'Vùng nhận thành phẩm 1', process: { time_per_unit: 1.0, yield: 1, batch: 1 }, accepts: 'log', produces: 'plank' },
    { id: 'm1', kind: 'cutter', model: 'cutting_m1_lv3', variant: 'lv3', root: 'Máy cưa 2', inZ: 'Vùng nạp máy 2', outZ: 'Vùng nhận thành phẩm 2', process: { time_per_unit: 0.8, yield: 2, batch: 1 }, accepts: 'plank', produces: 'cut' },
    { id: 'm2', kind: 'packer', model: 'machine_chipping_m2_lv3', variant: null, root: 'Máy cưa 3', inZ: 'Vùng nạp máy 3', outZ: 'Vùng nhận thành phẩm 3', process: { time_per_unit: 0.6, yield: 0.5, batch: 2 }, accepts: 'cut', produces: 'crate' },
  ];
  const machines = [];
  const sceneObjects = [];
  for (const M of MACH) {
    const root = findObject(scene, `Asset_Map001/${M.root}`);
    const mLv = sceneToLevel(root.world.pos), mYaw = levelYaw(root.world.eulerDeg[1]);
    // zones = the Plane.002 footprint of the Unity zone object (CONTRACTS_V12 §2); the visual is the Unity subtree
    const VI = riverZoneVisuals()[`${M.id}.input`], VO = riverZoneVisuals()[`${M.id}.output`];
    const zi = zoneFromVisual(VI), zo = zoneFromVisual(VO);
    const tplM = L.machines.find((m) => m.id === M.id);
    machines.push({
      id: M.id, kind: M.kind, model: M.model, ...(M.variant ? { variant: M.variant } : {}), pos: simOf(mLv), rot: simYaw(mYaw), scale: MACHINE_SCALE,
      input: { zone: zi, visual: VI, dropPoint: [...zi.center], accepts: M.accepts },
      output: { pos: [...zo.center], zone: zo, visual: VO, produces: M.produces },
      process: { ...tplM.process, time_per_unit: TUNE.tpu[M.id] },
      product: { ...tplM.product }, // CONTRACTS_V13 §5: the finished items look (default = the current procedural look of the kind)
    });
    // machine root as a scene anchor (level-frame Unity terms): the view check machine <-> scene transform
    sceneObjects.push({ id: `mach_${M.id}`, kind: 'machine', parent: M.id, name: root.name, asset: M.model, layer: 'machines',
      pos: mLv, rot: [root.world.eulerDeg[0], mYaw, root.world.eulerDeg[2]], scale: [MACHINE_SCALE, MACHINE_SCALE, MACHINE_SCALE],
      source: `Map1_River#${root.path}`, initiallyActive: true });
  }

  // ---- pads: scene upgrades (cost from the label), template pads without a scene object (kept values)
  const VIS = riverZoneVisuals();
  const padFromScene = (id, kind, entry) => {
    const visual = VIS[`pad.${id}`], zone = zoneFromVisual(visual);
    return { id, kind, pos: [...zone.center], zone, visual, cost: labelCost(entry), label: { vi: label(entry), en: label(entry) } };
  };
  const pL2 = mapBy(map.pads, 'Ô nâng cấp máy cưa 3 (1)');
  const pads = [];
  // hire: no Unity object. A clone of the up_saw visual at the current hire spot (sim 50, 20), same yaw (CONTRACTS_V12 §0)
  // clones (no Unity object): pad pos = zone centre, zone from the visual
  const padClone = (id) => { const zone = zoneFromVisual(VIS['pad.' + id]); return { pos: [...zone.center], zone, visual: VIS['pad.' + id] }; };
  pads.push({ ...tpl('hire'), ...padClone('hire') });
  pads.push({ ...padFromScene('up_saw', 'upgrade', mapBy(map.pads, 'Ô nâng cấp máy cưa 1')),
    payPerTick: tpl('up_saw').payPerTick, tickInterval: tpl('up_saw').tickInterval, requires: ['hire'],
    reveals: ['conv_saw_up_1', 'conv_saw_up_1_frame'], effect: { type: 'openBelt', params: { belt: 'belt_saw' } } });
  pads.push({ ...padFromScene('up_cut', 'upgrade', mapBy(map.pads, 'Ô nâng cấp máy cưa 2')),
    payPerTick: tpl('up_saw').payPerTick, tickInterval: tpl('up_saw').tickInterval, requires: ['up_saw'],
    reveals: ['conv_saw_up_2', 'conv_saw_up_2_frame'], effect: { type: 'openBelt', params: { belt: 'belt_cut' } } });
  pads.push({ ...padFromScene('up_pack', 'upgrade', mapBy(map.pads, 'Ô nâng cấp máy cưa 3')),
    payPerTick: tpl('up_pack').payPerTick, tickInterval: tpl('up_pack').tickInterval, requires: ['hire'],
    reveals: ['conv_saw_up_3', 'conv_saw_up_3_frame'], effect: { type: 'boostMachine', params: { machine: 'm2', timeFactor: 0.8 } } });
  pads.push({ ...padFromScene('level2', 'level2', pL2),
    payPerTick: tpl('level2').payPerTick, tickInterval: tpl('level2').tickInterval, requires: [...tpl('level2').requires],
    effect: { type: 'custom', params: {} } });
  for (const p of pads) if (p.id !== 'level2' && !p.kind) p.kind = 'upgrade';
  // keep template keys that the new pads do not set (effect, kind, requires of the template pad)
  for (const p of pads) {
    const t = tpl(p.id);
    if (t) for (const k of ['payPerTick', 'tickInterval', 'requires', 'effect', 'kind']) if (p[k] === undefined) p[k] = t[k];
  }

  // ---- money pile (Ô nhận tiền) and the truck line (5 Truck instances on one line)
  const moneyZone = zoneFromVisual(VIS.money), moneyS = [...moneyZone.center];
  const truckLv = scene.objects.filter((o) => o.path === 'Asset_Map001/Truck').map((o) => sceneToLevel(o.world.pos));
  const truckS = truckLv.map(simOf);
  // the loading spot is the truck nearest the money pile: the queue then lies on one side of it (the sim fills the queue along the line
  // from the entry, so a queue on both sides of the load zig-zags and never parks). Queue = the rest, nearest first.
  const outTruck = moneyS;
  const loadIdx = truckS.reduce((bi, p, i) => (Math.hypot(p[0] - outTruck[0], p[1] - outTruck[1]) < Math.hypot(truckS[bi][0] - outTruck[0], truckS[bi][1] - outTruck[1]) ? i : bi), 0);
  const loadS = truckS[loadIdx];
  const others = truckS.filter((_, i) => i !== loadIdx).sort((a, b) => Math.hypot(a[0] - loadS[0], a[1] - loadS[1]) - Math.hypot(b[0] - loadS[0], b[1] - loadS[1]));
  // smallest real gap along the line (load + queue, in queue order): the scene gaps are 15.7 to 16.3 m
  const lineOrder = [loadS, ...others];
  const spacing = Math.min(...lineOrder.slice(1).map((p, i) => Math.hypot(p[0] - lineOrder[i][0], p[1] - lineOrder[i][1])));
  const truckRot = simYaw(levelYaw(findObject(scene, 'Asset_Map001/Truck').world.eulerDeg[1]));
  const lineMin = Math.min(...truckS.map((p) => p[1])), lineMax = Math.max(...truckS.map((p) => p[1]));
  const trucks = {
    ...L.trucks,
    slots: [{ ...L.trucks.slots[0], id: 'slot1', pos: loadS, rot: truckRot, model: 'truck_3', capacity: TUNE.truckCapacity,
      loadZone: { shape: 'rect', center: loadS, size: [2.81, 6.25] } }], // BoxCollider 6.25 x 2.81, long side along the line
    moneyPile: { pos: moneyS, zone: moneyZone, visual: VIS.money, afterBelt: { pos: [-29, moneyS[1]], rot: 0 } }, // R18: after up_pack the packer belt (x -44.8..-36.9, z 6.8..32.7) reaches the pad; the pile moves 12 m east onto free ground // money = the pile + its pick-up zone (Ô nhận tiền)
    line: { ...L.trucks.line, count: truckS.length, spacing: Math.floor(spacing * 100) / 100, model: ['truck_3'] },
    route: {
      enter: [[loadS[0], lineMin - spacing]],
      queue: others,
      load: loadS, loadRot: truckRot,
      exit: [[loadS[0] - 8, loadS[1]], [loadS[0] - 8, loadS[1] + 40]],
      exitRot: norm360(truckRot + 180),
      smooth: false, // drawn as given: a Catmull-Rom exit bends back into the queue (the first leg must run straight away from the line)
    },
  };

  // ---- conveyors (SCENE-R7, CONTRACTS_V13 §3): the three scene conveyors are THE belts. Each one is a belt plane (plane_builtin,
  // the Unity Plane child, scaled as in Unity) plus its frame (conv_frame.glb, the Creativemodel.110 child). The plane is the
  // belt's sceneObject; its local ends (0, 0, +-5) are the item path. Upgrade k reveals conveyor k (its pad sits on its line).
  // Start/end: the end nearer the `from` machine's root is the start (evidence in docs/RIVER_PARITY.md "Conveyors").
  const CONV = [
    { id: 'conv_saw_up_1', name: 'Conveyor_ Máy cưa 1_ sau khi nâng cấp', from: 'm0', to: 'm1', openedBy: 'up_saw', belt: 'belt_saw' },
    { id: 'conv_saw_up_2', name: 'Conveyor_ Máy cưa 2_ sau khi nâng cấp', from: 'm1', to: 'm2', openedBy: 'up_cut', belt: 'belt_cut' },
    { id: 'conv_saw_up_3', name: 'Conveyor_ Máy cưa 3_ sau khi nâng cấp', from: 'm2', to: 'truck', openedBy: 'up_pack', belt: 'belt_pack' },
  ];
  const UNIT_LEN = 10; // Unity Plane (10 x 10 m); the lossy scale gives the belt length along the plane's local z
  const belts = [];
  const convInfo = {};
  const frameOffset = (name) => [-0.111298323, -0.897555233, 0]; // Creative_Mesh node: base centre in the mesh's Unity local space (dump meshBoundsLocal)
  for (const C of CONV) {
    const base = `Asset_Map001/${C.name}`;
    const frameO = findObject(scene, `${base}/Creativemodel.110`), planeO = findObject(scene, `${base}/Plane`);
    const S = frameO.world.scale, dOff = frameOffset(C.name);
    const Rf = new THREE.Quaternion(...frameO.world.quat);
    const offW = new THREE.Vector3(dOff[0] * S[0], dOff[1] * S[1], dOff[2] * S[2]).applyQuaternion(Rf);
    const framePosW = [frameO.world.pos[0] + offW.x, frameO.world.pos[1] + offW.y, frameO.world.pos[2] + offW.z];
    const framePos = sceneToLevel(framePosW);
    const frameRot = [0, levelYaw(frameO.world.eulerDeg[1]), 0];
    sceneObjects.push({ id: `${C.id}_frame`, kind: 'conveyor', parent: C.id, name: C.name, asset: 'conv_frame', layer: 'belts',
      pos: framePos, rot: frameRot, scale: S.slice(), source: `Map1_River#${frameO.path}`, initiallyActive: true, revealedBy: C.openedBy });
    // belt plane: centre, yaw and lossy scale as Unity
    const P = planeO.world, pos = sceneToLevel(P.pos), rot = [0, levelYaw(P.eulerDeg[1]), 0], scale = P.scale.slice();
    const yaw = (rot[1] * Math.PI) / 180, L = UNIT_LEN * scale[2];
    const dir = [Math.sin(yaw), 0, Math.cos(yaw)];
    const A = [pos[0] - (dir[0] * L) / 2, pos[1], pos[2] - (dir[2] * L) / 2], B = [pos[0] + (dir[0] * L) / 2, pos[1], pos[2] + (dir[2] * L) / 2];
    const rootLv = (name) => sceneToLevel(findObject(scene, `Asset_Map001/${name}`).world.pos); // machine roots, level frame (machines[].pos is sim)
    const fromLv = rootLv(MACH.find((M) => M.id === C.from).root);
    const dFA = Math.hypot(A[0] - fromLv[0], A[2] - fromLv[2]), dFB = Math.hypot(B[0] - fromLv[0], B[2] - fromLv[2]);
    const [startW, endW] = dFA <= dFB ? [A, B] : [B, A]; // level frame
    const toLocal = (p) => { const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (rot[1] * Math.PI) / 180, 0)); const v = new THREE.Vector3(p[0] - pos[0], p[1] - pos[1], p[2] - pos[2]).applyQuaternion(q.clone().invert()); return [v.x / scale[0], v.y / scale[1], v.z / scale[2]]; };
    const fl = toLocal(startW), tl = toLocal(endW);
    sceneObjects.push({ id: C.id, kind: 'belt', parent: C.belt, name: C.name, asset: 'plane_builtin', layer: 'belts', material: 'conveyor_glow',
      pos, rot, scale, source: `Map1_River#${planeO.path}`, initiallyActive: false, revealedBy: C.openedBy, frame: `${C.id}_frame` });
    const toLv = C.to === 'truck' ? null : rootLv(MACH.find((M) => M.id === C.to).root);
    // auto + sceneObject: level.js beltPath adds the lead-in legs and computes the path (validator river.belt.path)
    // BELT-R12: no stored belt points (path / via / fromPoint / toPoint / auto): the route is beltRoute (paths.js). sceneObject keeps the link to the
    // hidden Unity plane (the view no longer draws it).
    const belt = { id: C.belt, from: C.from, to: C.to, openedBy: C.openedBy, sceneObject: C.id, asset: 'plane_builtin',
      pos, rot, scale, ...BELT_BASE };
    belts.push(belt);
    convInfo[C.id] = { unity: base, startLevel: startW.map(r4), endLevel: endW.map(r4), lengthM: r4(L), dirLevel: dir.map(r4),
      gapEndToMachineRootM: toLv ? r4(Math.hypot(endW[0] - toLv[0], endW[2] - toLv[2])) : null, startFromMachineRootM: r4(Math.min(dFA, dFB)), frameOffsetLocal: dOff, frameScaleUnity: S };
  }

  // ---- environment -> decor (level-frame Unity terms). Ads: kept, inactive (LumberAds billboard uses a 365 m Level 0 mesh).
  const decor = [];
  // Layout_Level1 pieces (lay_*) report scale 100 in Unity; their GLBs hold the Unity mesh size x 100 (so the level scale is 1 / 100 x 100 = 1).
  // The ground heightfields (lay_* 'ground') are drawn at their Unity places (SCENE-R7, meshOffsetW). The river sheet (Sông) is not drawn.
  for (const o of scene.objects) {
    // VIEW-R7: LumberAds has no library piece for its node: it draws node 'Cube' of its whole GLB (sawmill_layout)
    const ad = o.layer === 'ads' && !!o.mesh && !o.mesh.modelId && !!o.mesh.wholeModelId;
    const modelId = o.mesh ? (o.mesh.modelId || (ad ? o.mesh.wholeModelId : null)) : null;
    if (!modelId) continue;
    if (!['ground', 'river', 'fence', 'scenery', 'ads', 'props', 'pads'].includes(o.layer)) continue;
    const isLay = /^lay_/.test(modelId);
    if (isLay && o.layer === 'river') continue; // Sông: the Studio river is kept (CONTRACTS_V13 §1)
    const layer = ['ads', 'props', 'pads'].includes(o.layer) ? 'scenery' : o.layer === 'scenery' && /^(lay_005|lay_017)$/.test(modelId) ? 'road' : o.layer; // LAYER_IDS (src/app/river/ops.js): props and pads are scenery
    const eu = o.world.eulerDeg;
    decor.push({ id: `dec_${String(decor.length + 1).padStart(3, '0')}`, name: o.name, asset: modelId, layer, ...(ad ? { node: o.mesh.node } : {}), ...(o.path === 'MC_Worker' ? { editorOnly: true } : {}), // R7: the size reference is drawn in the Studio Editor only (not Preview, not export)
      pos: decorPosOf(o, modelId, ad ? o.mesh.node : null, [eu[0], norm360(eu[1] - ROOT_YAW), eu[2]], o.world.scale.map((v) => (isLay ? r4(v * TUNE.layoutUnit) : v)), layer), rot: [eu[0], norm360(eu[1] - ROOT_YAW), eu[2]],
      scale: o.world.scale.map((v) => (isLay ? r4(v * TUNE.layoutUnit) : v)),
      source: `Map1_River#${o.path}`, active: o.active !== false });
  }

  // ---- river (Sông): mesh = 6-vertex quad 527.8 x 724.4 m, centred on its pivot (level (105, 31)). Visible water = the band
  //      east of the Layout road strip (lay_005/lay_017 span level x -61..55). Polygon: x 55.5..75, z -60..40 (level).
  const riverPolyS = [[55.5, 40], [75, 40], [75, -60], [55.5, -60]].map(([x, z]) => simOf([x, 0, z]));
  // worker start: between the first machine's drop zone (sim (41, 0)) and the river band (x 55.5), so the first machine,
  // the river and the logs are on one phone screen (TUNE.spawn; the scene has no worker or log spawn)
  const startS = [...TUNE.spawn];

  // ---- world bounds: all sim-space points + 8 m; yard without fence (the scene fence is decor only)
  const pts = [];
  for (const m of machines) pts.push(m.pos, m.input.zone.center, m.output.zone.center);
  for (const p of pads) pts.push(p.zone.center);
  pts.push(moneyS, ...truckS, startS, ...riverPolyS, ...trucks.route.enter, ...trucks.route.exit); // R8: the truck route ends lie inside the bounds (validator river.route.end_out_of_bounds)
  const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]), M = 8;
  const bounds = [Math.floor(Math.min(...xs) - M), Math.floor(Math.min(...zs) - M), Math.ceil(Math.max(...xs) + M), Math.ceil(Math.max(...zs) + M)];

  // ---- camera (Main Camera, Unity terms) and the scene's intro/outro sizes: view.scene (VIEW-R5 reads it)
  const cam = findObject(scene, 'Main Camera');
  const camInfo = map.camera;
  const view = { ...L.view, camera: { ...(L.view?.camera || {}), river: { ...TUNE.camera } }, scene: {
    mainCamera: { pos: sceneToLevel(cam.world.pos), rot: [cam.world.eulerDeg[0], levelYaw(cam.world.eulerDeg[1]), 0], orthographicSize: camInfo.main.cam['orthographic size'] },
    intro: { point: sceneToLevel(camInfo.waypoints[0].worldPos), orthographicSize: camInfo.main.intro.introOrthographicSize, fov: camInfo.main.intro.introFOV, time: camInfo.main.intro.introTime },
    outro: { point: sceneToLevel(camInfo.waypoints[2].worldPos), orthographicSize: camInfo.main.outro.outroOrthographicSize, time: camInfo.main.outro.moveDuration },
    dragLimits: { minX: camInfo.main.drag.minX, maxX: camInfo.main.drag.maxX, dragDistancePerScreen: camInfo.main.drag.dragDistancePerScreen },
    // VIEW-R7 (docs/RIVER_PARITY.md Camera): the gameplay pose Pos_1 as the view needs it. ground = sim (x, z) under the
    // view centre (ray from Pos_1 at its pitch and yaw to y 0); axisX = sim direction of Unity +x (the drag axis);
    // unityX = Pos_1 world x (the drag limits are world x).
    gameplay: gameplayView(camInfo.waypoints[1]),
  } };

  return {
    ...L,
    name: 'Lumber River',
    world: { ...L.world, bounds, river: { polygon: riverPolyS, flow: { dir: [0, 1], speed: 0.6 } }, spawnPoint: startS },
    // worker and bots: TUNE values (see the economy tuning in docs/RIVER_SIM.md)
    // CONTRACTS_V14 §2 (R8): the walkable yard = the whole scene yard (no fence in the scene; the bounds rectangle)
    worker: { ...L.worker, speed: TUNE.workerSpeed, carryCapacity: TUNE.carry, startPos: startS, height: TUNE.workerHeight,
      moveZone: { polygon: [[bounds[0], bounds[1]], [bounds[2], bounds[1]], [bounds[2], bounds[3]], [bounds[0], bounds[3]]] } },
    workers: { ...L.workers, speed: TUNE.workerSpeed, carry: TUNE.carry, height: TUNE.workerHeight },
    logs: { ...L.logs, chop: { ...L.logs.chop, yieldPerLog: TUNE.yieldPerLog } },
    yard: { shape: 'rect', center: [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2], size: [bounds[2] - bounds[0], bounds[3] - bounds[1]], rot: 0,
      fence: { edges: { left: false, right: false, top: false, bottom: false }, gates: [], height: 1 } },
    machines,
    trucks: { ...trucks, pricePerCrate: TUNE.price },
    pads,
    belts,
    sceneObjects,
    decor,
    view,
    build: {
      source: map.source,
      conveyors: convInfo, // SCENE-R7: start/end (level frame), length, frame offset per conveyor (docs/RIVER_PARITY.md)
      riverZones: RIVER_ZONES_STAMP, // CONTRACTS_V12 §5: the visuals and zones come from the Unity dump of this stamp
      frame: { rootPos: ROOT_POS, rootYaw: ROOT_YAW, sim: '[x, -z] of the level frame', simYaw: '180 - level yaw', decor: 'level frame Unity terms' },
      kept: [
        'worker speed 5, carry 12, logs count/respawn/pickup, chop, juice, audio, layers, money pickup radius, pricePerCrate 25, arrival 2/4 s',
        'machine process (time_per_unit, yield, batch) of m0/m1/m2 (R12: pads have no capacity)',
        'pads hire: cost, payPerTick, tickInterval, requires, effect (position: the sim spot of CLONED_PADS); the round-7 removed pads are not listed (CONTRACTS_V13 §4)',
        'pads up_saw/up_cut/level2/up_pack: cost (label), payPerTick/tickInterval, requires, effect (boostMachine m2 0.8)',
        'pad, zone and money positions: the Plane.002 footprint of the Unity object (visual), not the old footprint sizes',
        'level2 requires [up_saw, up_pack] and goal.budgetSec 600',
        'tutorial steps and their targets; belt_pack (m2 -> truck) opened by up_pack (scene conveyor conv_saw_up_3)',
      ],
    },
  };
}

// CLI: print a short summary (not used by the build)
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const L = buildRiverLevel();
  console.log(JSON.stringify({ bounds: L.world.bounds, machines: L.machines.map((m) => [m.id, m.pos, m.rot]), pads: L.pads.map((p) => [p.id, p.pos, p.cost]), belts: L.belts.map((b) => [b.id, b.fromPoint, b.toPoint, b.via]), decor: L.decor.length, sceneObjects: L.sceneObjects.length }, null, 1));
}
