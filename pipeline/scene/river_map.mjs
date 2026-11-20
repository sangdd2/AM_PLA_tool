#!/usr/bin/env node
// data/river_scene_map.json: every gameplay object of Map1_River mapped to a Studio river function, with the evidence used.
//   node pipeline/scene/river_extract.mjs && node pipeline/scene/river_scene.mjs && node pipeline/scene/river_map.mjs
// Input: data/scene_river.json (river_scene.mjs), data/river_library.json, data/models/index.json, data/templates/lumber_river.project.json (only
//        to print the Studio ids it maps to, never read back into the scene).
// Frame: "level" = Asset_Map001-local coordinates: the scene object WorldCenter sits at the Asset_Map001 origin (-7,0,12) and the
//        root is rotated Y 34.42 deg. local = inverse(Ry(34.42)) * (world - origin). Studio x = local x, Studio z = local z
//        (Unity axes; Studio's runtime negates z for three.js, see data/scene.json handedness note). Unconfirmed: Studio level frame.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const scene = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/scene_river.json'), 'utf8'));
const library = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/river_library.json'), 'utf8'));
const models = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/models/index.json'), 'utf8')).models;
const modelById = new Map(models.map((m) => [m.id, m]));
const LIB_NAME = new Map(library.map((e) => [e.id, e.name?.vi || e.id]));

const r3 = (v) => Math.round(v * 1000) / 1000;
const ORIGIN = [-7, 0, 12];           // Asset_Map001 world position = WorldCenter
const ROOT_EULER_Y = 34.42;           // Asset_Map001 euler Y
const cosA = Math.cos((ROOT_EULER_Y * Math.PI) / 180), sinA = Math.sin((ROOT_EULER_Y * Math.PI) / 180);
const toLevel = ([x, y, z]) => {
  const dx = x - ORIGIN[0], dz = z - ORIGIN[2];
  return [r3(dx * cosA - dz * sinA), r3(y - ORIGIN[1]), r3(dx * sinA + dz * cosA)];
};
const dirToLevel = ([wx, wz]) => [wx * cosA - wz * sinA, wx * sinA + wz * cosA];

const byPath = new Map(scene.objects.map((o) => [o.path, o]));
const byId = new Map(scene.objects.map((o) => [o.id, o]));
// Gameplay roots: the prefab instance roots of the Vietnamese-named objects (id -> object). Names are matched on the object name.
const pick = (name) => scene.objects.filter((o) => o.name === name).sort((a, b) => a.path.split('/').length - b.path.split('/').length)[0];

const vietnamese = scene.objects.filter((o) => /[^\x00-\x7f]/.test(o.name)).filter((o) => /Vùng|Ô |Máy|Sông|Ô$/.test(o.name) || /^Ô /.test(o.name));
const rootOf = (o) => { // top-most ancestor that carries a Vietnamese name (a prefab instance root)
  let cur = o;
  for (let k = 0; k < 50 && cur.parentId && byId.get(cur.parentId); k++) {
    const p = byId.get(cur.parentId);
    if (/[^\x00-\x7f]/.test(p.name) && /Vùng|Ô |Máy|Sông/.test(p.name)) cur = p; else break;
  }
  return cur;
};

// One record per named gameplay root.
const roots = new Map();
for (const o of vietnamese) { const r = rootOf(o); if (!roots.has(r.id)) roots.set(r.id, r); }

const childrenOf = (id) => scene.objects.filter((o) => o.parentId === id);
const subtree = (id) => { const out = []; const stack = [id]; while (stack.length) { const c = stack.pop(); for (const k of childrenOf(c)) { out.push(k); stack.push(k.id); } } return out; };
const textsIn = (id) => subtree(id).filter((o) => o.components.some((c) => c.text !== undefined)).map((o) => ({ at: o.path.split('/').slice(-3).join('/'), text: o.components.find((c) => c.text !== undefined).text }));
const meshNodesIn = (id) => subtree(id).filter((o) => o.mesh).map((o) => o.mesh.node);

const zoneRecord = (r, kind) => {
  const sub = subtree(r.id);
  const plate = sub.find((o) => o.name === 'Plane.005 (1)' || o.name === 'Plane.005') ?? null;
  const plateScale = plate ? plate.world.scale[0] : null;
  const slot = sub.find((o) => o.mesh && o.mesh.node === 'Plane.002') ?? null;
  const slotModel = slot ? modelById.get(slot.mesh.wholeModelId || slot.mesh.modelId) : null;
  const size = slot && slotModel ? [r3(slotModel.bounds.size[0] * slot.world.scale[0]), r3(slotModel.bounds.size[2] * slot.world.scale[2])] : null;
  return { kind, unity: r.name, unityPath: r.path, sceneId: r.id, centerLevel: toLevel(r.world.pos), yawLevelDeg: r3((r.world.eulerDeg[1] - ROOT_EULER_Y + 360) % 360),
    worldPos: r.world.pos, worldEuler: r.world.eulerDeg, worldScale: r.world.scale,
    footprint: { shape: 'rect', sizeMetres: size, basis: 'Plane.002 mesh (slot_asset bounds x GameObject scale)', plateScale },
    active: r.active, children: sub.length };
};

const machineFromRoot = (r) => {
  const sub = subtree(r.id);
  const variants = sub.filter((o) => /^Machine_.*_lv\d$/.test(o.name)).map((o) => o.name);
  const lvActive = sub.filter((o) => /^Machine_.*_lv\d$/.test(o.name)).map((o) => ({ name: o.name, active: o.active }));
  const belts = sub.filter((o) => /^Conveyor(\.\d+)?$/.test(o.name));
  return { root: r, variants, lvActive, belts };
};

// ---- machines ----
const machineRoots = [...roots.values()].filter((r) => /^Máy cưa \d$/.test(r.name)).sort((a, b) => a.name.localeCompare(b.name));
const machines = machineRoots.map((r) => {
  const info = machineFromRoot(r);
  const subModel = subtree(r.id).find((o) => o.mesh)?.mesh?.wholeModelId ?? null;
  return { unity: r.name, sceneId: r.id, unityPath: r.path, centerLevel: toLevel(r.world.pos), worldPos: r.world.pos, worldEuler: r.world.eulerDeg, worldScale: r.world.scale,
    prefabSource: subtree(r.id).find((o) => o.mesh)?.mesh?.fbxPath ?? null, model: subModel, levelVariantsInScene: info.variants, levelVariantsActive: info.lvActive.every((x) => x.active),
    belts: info.belts.map((b) => b.id) };
});
const SAW = { 'Máy cưa 1': 'm0', 'Máy cưa 2': 'm1', 'Máy cưa 3': 'm2' };
for (const m of machines) m.studioId = SAW[m.unity] ?? null;

// ---- zones ----
const inputZones = [...roots.values()].filter((r) => /^Vùng nạp máy \d$/.test(r.name)).sort((a, b) => a.name.localeCompare(b.name)).map((r) => zoneRecord(r, 'input'));
const outputZones = [...roots.values()].filter((r) => /^Vùng nhận thành phẩm \d$/.test(r.name)).sort((a, b) => a.name.localeCompare(b.name)).map((r) => zoneRecord(r, 'output'));
const padRoots = [...roots.values()].filter((r) => /^Ô nâng cấp máy cưa \d( \(1\))?$/.test(r.name)).sort((a, b) => a.name.localeCompare(b.name));
const pads = padRoots.map((r) => {
  const texts = textsIn(r.id);
  const level2 = texts.some((t) => /LEVEL 2/.test(t.text));
  const cost = Number((texts.find((t) => /^\d+$/.test(t.text) && t.text !== '250') || texts.find((t) => t.text === '250') || { text: null }).text);
  const rec = zoneRecord(r, level2 ? 'level2' : 'upgrade');
  return { ...rec, labelTexts: texts.map((t) => t.text), cost: Number.isFinite(cost) ? cost : null, meshNodes: meshNodesIn(r.id) };
});
const moneyRoot = [...roots.values()].find((r) => r.name === 'Ô nhận tiền');
const money = moneyRoot ? zoneRecord(moneyRoot, 'money') : null;

// ---- trucks ----
const trucks = scene.objects.filter((o) => o.name === 'Truck' && o.components.some((c) => c.script === 'PATruckController')).map((o) => {
  const ctl = o.components.find((c) => c.script === 'PATruckController').fields;
  return { unityPath: o.path, sceneId: o.id, centerLevel: toLevel(o.world.pos), worldPos: o.world.pos, worldEuler: o.world.eulerDeg, truckId: ctl.truckId, requiredCargoCount: ctl.requiredCargoCount, collectAll: ctl.collectAll, reverseIntoServiceSlot: ctl.reverseIntoServiceSlot, serviceAlignmentSpeed: ctl.serviceAlignmentSpeed, moveSpeed: o.components.find((c) => c.script === 'PAWaypointMover')?.fields?.moveSpeed ?? null };
});
trucks.sort((a, b) => a.centerLevel[2] - b.centerLevel[2]);
const truckLine = trucks.length ? { count: trucks.length, levelPositions: trucks.map((t) => t.centerLevel), spacingM: r3(Math.hypot(trucks[1].centerLevel[0] - trucks[0].centerLevel[0], trucks[1].centerLevel[2] - trucks[0].centerLevel[2])) } : null;

// ---- camera / waypoints / light ----
const cam = pick('Main Camera');
const camCmp = cam.components.find((c) => c.type === 'Camera').fields;
const intro = cam.components.find((c) => c.script === 'PAIntroCamera').fields;
const outro = cam.components.find((c) => c.script === 'PAOutroCamera').fields;
const drag = cam.components.find((c) => c.script === 'PACameraDragController').fields;
const posByName = (n) => pick(n);
const waypointsScene = ['PosIntro', 'Pos_1', 'Pos_2'].map((n) => { const o = posByName(n); return { name: n, sceneId: o.id, worldPos: o.world.pos, worldEuler: o.world.eulerDeg }; });
const light = pick('Directional Light');

// ---- river / ground ----
const riverObj = [...roots.values()].find((r) => r.name === 'Sông') || scene.objects.find((o) => o.name === 'Sông');
const planeObj = pick('Plane');
const groundObjs = scene.objects.filter((o) => o.path === 'Asset_Map001/Plane');

// ---- belts: Conveyor segments of machine variants ----
// Belt segment = Conveyor GameObject (mesh node of the machine FBX). Its box along the long local axis (GLB node box, +-half) x
// GameObject world scale gives the two ends. Ends are projected to level coordinates; each end is matched to the nearest
// output zone (start) and nearest input zone (end). Belt present in several level variants (lvN) at the same transform = one belt.
const conveyorNodes = scene.objects.filter((o) => /^Conveyor(\.\d+)?$/.test(o.name) && o.mesh);
const { glbNodes } = await import('./glb_nodes.mjs');
const glbCache = new Map();
const nodeBox = (modelId, node) => {
  const m = modelById.get(modelId);
  if (!m || !m.file) return null;
  const f = path.join(ROOT, m.file);
  if (!glbCache.has(f)) glbCache.set(f, glbNodes(f));
  const n = glbCache.get(f).find((x) => x.name === node);
  return n ? n.box : null;
};
const rotVec = ([x, y, z, w], [px, py, pz]) => { const tx = 2 * (y * pz - z * py), ty = 2 * (z * px - x * pz), tz = 2 * (x * py - y * px); return [px + w * tx + (y * tz - z * ty), py + w * ty + (z * tx - x * tz), pz + w * tz + (x * ty - y * tx)]; };
const dist = (p, q) => Math.hypot(p[0] - q[0], p[2] - q[2]); // level vectors are [x, y, z]
const belts = [];
const seen = new Map();
for (const c of conveyorNodes) {
  const modelId = c.mesh.wholeModelId;
  const box = nodeBox(modelId, c.mesh.node);
  if (!box) continue;
  const size = [box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z];
  const axis = size[0] >= size[2] ? 'x' : 'z';
  const half = (axis === 'x' ? size[0] : size[2]) / 2 * c.world.scale[0];
  // long axis in Unity world (GameObject quaternion applied to the local axis)
  const q = c.world.quat;
  const v = axis === 'x' ? [1, 0, 0] : [0, 0, 1];
  const d = rotVec(q, v); // Unity quaternion rotation of the local long axis
  const centre = c.world.pos;
  const a = [centre[0] - d[0] * half, centre[1], centre[2] - d[2] * half];
  const b = [centre[0] + d[0] * half, centre[1], centre[2] + d[2] * half];
  const key = `${c.world.pos.join(',')}|${c.mesh.node}`;
  const machineRoot = byId.get(c.parentId) ? (() => { let cur = c; for (let k = 0; k < 30 && cur; k++) { if (/^Máy cưa \d$/.test(cur.name)) return cur; cur = byId.get(cur.parentId); } return null; })() : null;
  belts.push({ node: c.mesh.node, sceneId: c.id, unityPath: c.path, model: modelId, boxSize: size.map(r3), longAxis: axis, worldPos: c.world.pos, worldEuler: c.world.eulerDeg, worldScale: c.world.scale,
    startWorld: a.map(r3), endWorld: b.map(r3), startLevel: toLevel(a), endLevel: toLevel(b), machine: machineRoot?.name ?? null, levelVariant: (c.path.match(/Machine_\w+_(lv\d)/) || [])[1] ?? null, duplicateKey: key, active: c.active });
}
// dedupe identical belt segments across level variants
const uniq = new Map();
for (const b of belts) { const k = `${b.machine}|${b.startLevel.join(',')}|${b.endLevel.join(',')}`; if (!uniq.has(k)) uniq.set(k, { ...b, variantsInScene: [] }); uniq.get(k).variantsInScene.push(b.levelVariant); }
const beltList = [...uniq.values()].map((b, i) => {
    const nearestOut = outputZones.slice().sort((x, y) => dist(x.centerLevel, b.startLevel) - dist(y.centerLevel, b.startLevel))[0];
  const nearestIn = inputZones.slice().sort((x, y) => dist(x.centerLevel, b.endLevel) - dist(y.centerLevel, b.endLevel))[0];
  const nearestPad = pads.slice().sort((x, y) => dist(x.centerLevel, b.startLevel) - dist(y.centerLevel, b.startLevel))[0];
  return { id: `belt_scene_${i + 1}`, node: b.node, unityPath: b.unityPath, model: b.model, machine: b.machine, levelVariantsInScene: b.variantsInScene, activeAtStart: b.active,
    startLevel: b.startLevel, endLevel: b.endLevel, lengthM: r3(Math.hypot(b.endLevel[0] - b.startLevel[0], b.endLevel[2] - b.startLevel[2])),
    worldStart: b.startWorld, worldEnd: b.endWorld, worldEuler: b.worldEuler, worldScale: b.worldScale,
    startNearestOutputZone: nearestOut ? { unity: nearestOut.unity, distanceM: r3(dist(nearestOut.centerLevel, b.startLevel)) } : null,
    endNearestInputZone: nearestIn ? { unity: nearestIn.unity, distanceM: r3(dist(nearestIn.centerLevel, b.endLevel)) } : null,
    nearestPadToStart: nearestPad ? { unity: nearestPad.unity, distanceM: r3(dist(nearestPad.centerLevel, b.startLevel)) } : null,
    openedBy: null, openedByEvidence: 'none in scene: no script or animation references the belt; pads only exist as Slot visuals' };
});

// ---- environment ----
const envGroups = {};
for (const o of scene.objects) {
  if (!o.mesh || o.mesh.missing && !o.mesh.wholeModelId) continue;
  if (/Máy cưa|Vùng|Ô |Truck|Sông|Layout_Level1\/Sông/.test(o.path)) continue;
  const key = `${o.layer}|${o.mesh.modelId || o.mesh.wholeModelId || 'MISSING'}|${o.mesh.node}`;
  envGroups[key] = (envGroups[key] || 0) + 1;
}
const environment = Object.entries(envGroups).map(([k, n]) => { const [layer, model, node] = k.split('|'); return { layer, model, node, instances: n }; })
  .sort((a, b) => a.layer.localeCompare(b.layer) || a.model.localeCompare(b.model));

// ---- unmapped / uncertain ----
const mapped = new Set(['Máy cưa 1', 'Máy cưa 2', 'Máy cưa 3', 'Vùng nạp máy 1', 'Vùng nạp máy 2', 'Vùng nạp máy 3', 'Vùng nhận thành phẩm 1', 'Vùng nhận thành phẩm 2', 'Vùng nhận thành phẩm 3', 'Ô nâng cấp máy cưa 1', 'Ô nâng cấp máy cưa 2', 'Ô nâng cấp máy cưa 3', 'Ô nâng cấp máy cưa 3 (1)', 'Ô nhận tiền', 'Sông']);
const vnNames = [...new Set(scene.objects.filter((o) => /[^\x00-\x7f]/.test(o.name)).map((o) => o.name))].sort();
const unmapped = [];
for (const n of vnNames) {
  if (mapped.has(n)) continue;
  unmapped.push({ name: n, reason: 'Vietnamese name not used by the mapping; see category rules' });
}
const uncertain = [
  { name: 'Sông', status: 'partly', why: 'river mesh (Layout_Level1 child, Warter.mat); its mesh is not in the converted library (see missing), so no river polygon can be read. The FBX child scale is 100 in Unity import artifact' },
  { name: 'Ô nâng cấp máy cưa 3 (1)', status: 'name vs text disagree', why: 'name says upgrade 3 but its label reads LEVEL 2 / 2000: mapped as level2 goal pad by label, not by name' },
  { name: 'Máy cưa 2', status: 'role inferred', why: 'model is Machine_CuttingWorkshop_M1 (library "Máy cắt"); mapped to m1 (cutter) by chain order, not by an explicit field' },
  { name: 'Máy cưa 3', status: 'role inferred', why: 'model is Machine_Chipping_M2_lv3 (library "Máy băm M2 cấp 3"); mapped to m2 (packer) by chain order' },
  { name: 'Máy cưa 1', status: 'role inferred', why: 'model is Machine_Sawmill_M1 (library "Máy xẻ M1"); mapped to m0 (log->plank) by chain order; Studio m0 uses Machine_DebarkingYard_M1' },
  { name: 'Ô nhận tiền', status: 'name only', why: 'no label or script; mapped to money pile by its name (receive money)' },
  { name: 'Vùng nạp máy N / Vùng nhận thành phẩm N', status: 'index pairing only', why: 'no explicit link to machines in the scene; paired with Máy cưa N by the same index. Proximity disagrees: see zoneToMachineDistance' },
];

// zone to machine distance (diagnostic)
const zoneToMachine = [...inputZones, ...outputZones].map((z) => {
  const idx = Number(z.unity.match(/\d$/)[0]);
  const m = machines.find((mm) => mm.unity === `Máy cưa ${idx}`);
  const d = m ? r3(Math.hypot(z.centerLevel[0] - m.centerLevel[0], z.centerLevel[2] - m.centerLevel[2])) : null;
  const nearest = machines.slice().sort((a, b) => Math.hypot(z.centerLevel[0] - a.centerLevel[0], z.centerLevel[2] - a.centerLevel[2]) - Math.hypot(z.centerLevel[0] - b.centerLevel[0], z.centerLevel[2] - b.centerLevel[2]))[0];
  return { zone: z.unity, pairedBy: `Máy cưa ${idx}`, distanceToPairedM: d, nearestMachine: nearest.unity, distanceToNearestM: r3(Math.hypot(z.centerLevel[0] - nearest.centerLevel[0], z.centerLevel[2] - nearest.centerLevel[2])) };
});

// ---- Studio mapping table ----
// Studio pad ids for the three Unity upgrade pads: the template has upgrade pads for m0 (up_saw) and m2 (up_pack) only; m1 has none.
const TEMPLATE_PAD = { 1: 'up_saw', 2: 'up_cut (no template pad: new)', 3: 'up_pack' };
const table = [];
const add = (unity, studio, kind, evidence, confidence, extra = {}) => table.push({ unity, studio, kind, evidence, confidence, ...extra });

for (const m of machines) add(m.unity, { machine: m.studioId, model: m.model, levelPosition: m.centerLevel, worldPos: m.worldPos }, 'machine',
  [`${m.unityPath} prefab ${m.prefabSource}`, `variants in scene: ${m.levelVariantsInScene.join(', ')} (active=${m.levelVariantsActive})`, `library name ${LIB_NAME.get(m.model) ?? '?'}`, `${m.belts.length} Conveyor node(s) in variants`].join('; '),
  m.studioId ? (m.unity === 'Máy cưa 1' ? 'medium' : 'low') : 'none', { ambiguity: m.unity === 'Máy cưa 1' ? 'model is a sawmill, Studio m0 is debarking' : 'role inferred from model name and index' });
for (const z of inputZones) { const idx = Number(z.unity.match(/\d$/)[0]); add(z.unity, { machine: `m${idx - 1}`, zone: 'input', centerLevel: z.centerLevel, footprint: z.footprint, yawLevelDeg: z.yawLevelDeg }, 'input zone',
  `${z.unityPath} Slot prefab (nested Asset_Slot Plane.002); no collider; footprint from mesh; index pairing with Máy cưa ${idx}`, 'medium'); }
for (const z of outputZones) { const idx = Number(z.unity.match(/\d$/)[0]); add(z.unity, { machine: `m${idx - 1}`, zone: 'output', centerLevel: z.centerLevel, footprint: z.footprint, yawLevelDeg: z.yawLevelDeg }, 'output zone',
  `${z.unityPath} Slot prefab; index pairing with Máy cưa ${idx}`, 'medium'); }
for (const p of pads.filter((x) => x.kind === 'upgrade')) { const idx = Number(p.unity.match(/\d$/)[0]); add(p.unity, { pad: TEMPLATE_PAD[idx], machine: `m${idx - 1}`, centerLevel: p.centerLevel, triggerFootprint: p.footprint, label: p.labelTexts }, 'upgrade pad',
  `${p.unityPath}: TMP texts ${p.labelTexts.join(' / ')}; name = upgrade for Máy cưa ${idx}; no PA script on the pad; price 250 from label`, 'medium', { cost: 250, payPerTickInScene: null, requiresInScene: 'none (no script)', unlocks: `Máy cưa ${idx} upgrade (name)` }); }
const lv2 = pads.find((p) => p.kind === 'level2');
if (lv2) add(lv2.unity, { pad: 'level2', centerLevel: lv2.centerLevel, footprint: lv2.footprint, cost: 2000 }, 'goal pad (level 2)',
  `${lv2.unityPath}: TMP texts ${lv2.labelTexts.join(' / ')} (LEVEL 2, 2000); name suffix (1) only`, 'high', { cost: 2000, payPerTickInScene: null });
if (money) add(money.unity, { moneyPile: { centerLevel: money.centerLevel, footprint: money.footprint } }, 'money pickup zone', `${money.unityPath}: Slot prefab, no label; name "receive money"`, 'medium');
for (const w of waypointsScene) add(w.name, w.name === 'PosIntro' ? { camera: 'intro start' } : { camera: w.name === 'Pos_1' ? 'gameplay point' : 'outro point' }, 'camera waypoint',
  `PAIntroCamera.gameplayPoint=Pos_1, introStartPoint=PosIntro; PAOutroCamera.outroPoint=Pos_2 (Main Camera, serialized refs)`, 'high', { worldPos: w.worldPos, worldEuler: w.worldEuler });
add('Main Camera', { camera: { projection: Number(camCmp.orthographic) === 1 ? 'orthographic' : 'perspective', orthographicSize: Number(camCmp['orthographic size']), fovDeg: Number(camCmp['field of view']), introFovDeg: Number(intro.introFOV), outroFovDeg: Number(outro.outroFOV), introOrthoSize: Number(intro.introOrthographicSize), worldPos: cam.world.pos, worldEuler: cam.world.eulerDeg, nearClip: Number(camCmp['near clip plane']), farClip: Number(camCmp['far clip plane']) } }, 'camera',
  `Camera fields (scene file) + PAIntroCamera/PAOutroCamera/PACameraDragController serialized values (minX ${drag.minX}, maxX ${drag.maxX}, dragDistancePerScreen ${drag.dragDistancePerScreen})`, 'high');
for (const t of trucks) add('Truck', { truckSlot: t.centerLevel, requiredCargoCount: t.requiredCargoCount, truckId: t.truckId }, 'truck queue slot', `${t.unityPath} PATruckController (truckId ${t.truckId}, requiredCargoCount ${t.requiredCargoCount}); 5 instances on one line at x=${trucks[0].centerLevel[0]}, spacing ${truckLine.spacingM} m (Pos_1/Pos_2 are camera points, not truck routes)`, 'high', { trucksInScene: trucks.length });
const fences = scene.objects.filter((o) => /^Hang_rao_1( \(\d\))?$/.test(o.name) && !/^Hang_rao_1/.test(byId.get(o.parentId)?.name || ''));
add('Hang_rao_1', { fences: fences.map((f) => toLevel(f.world.pos)), count: fences.length }, 'fence', `${fences.length} Asset_Map001/Enviroment_Map1/Assets/Hang_rao_1 prefab roots; children Assets_001 (tp_026)`, 'high');
add('Directional Light', { light: { worldEuler: light.world.eulerDeg, worldPos: light.world.pos } }, 'light', `Light component on ${light.path}`, 'high');
if (riverObj) add('Sông', { river: { polygon: null, status: 'mesh only, polygon not derivable yet' } }, 'river', `${riverObj.path} (MeshRenderer, Warter.mat); no polygon field in scene`, 'low');

const out = {
  source: 'Assets/Scenes/Map1_River.unity',
  generator: 'pipeline/scene/river_map.mjs',
  frame: { name: 'Asset_Map001-local (WorldCenter-origin, unrotated)', origin: ORIGIN, rootEulerY: ROOT_EULER_Y, rule: 'local = inverse(Ry(34.42)) * (world - origin); Studio x = local x, z = local z (unconfirmed, see RIVER_SCENE_MAP.md)' },
  studioIdsInUse: { machines: ['m0', 'm1', 'm2'], pads: ['hire', 'up_saw', 'up_cut', 'up_pack', 'belt_saw', 'belt_cut', 'belt_pack', 'level2'] /* E2E7: the round-7 template ids (up_price and belt_truck removed) */, template: 'data/templates/lumber_river.project.json (base)' },
  counts: { vietnameseNamedObjects: vnNames.length, machines: machines.length, inputZones: inputZones.length, outputZones: outputZones.length, upgradePads: pads.filter((p) => p.kind === 'upgrade').length, level2Pads: pads.filter((p) => p.kind === 'level2').length, moneyZones: money ? 1 : 0, trucks: trucks.length, belts: beltList.length, unmapped: unmapped.length },
  table,
  machines, inputZones, outputZones, pads, money, trucks, truckLine, camera: { main: { sceneId: cam.id, worldPos: cam.world.pos, worldEuler: cam.world.eulerDeg, cam: camCmp, intro, outro, drag }, waypoints: waypointsScene }, light: { worldPos: light.world.pos, worldEuler: light.world.eulerDeg },
  belts: beltList,
  zoneToMachine,
  environment,
  uncertain,
  unmapped,
};
fs.writeFileSync(path.join(ROOT, 'data/river_scene_map.json'), JSON.stringify(out, null, 1) + '\n');
console.log(JSON.stringify({ table: table.length, machines: machines.length, inputs: inputZones.length, outputs: outputZones.length, pads: pads.length, trucks: trucks.length, belts: beltList.length, unmapped: unmapped.length, uncertain: uncertain.length }));
