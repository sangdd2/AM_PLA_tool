#!/usr/bin/env node
// Map_2 data builder (docs/MAP2.md). Re-runs the Map_1 pipeline scripts UNCHANGED on another scene by patching their path
// constants in memory (the Map_1 scripts and data/ files are never touched; everything lands in data/maps/<id>/).
//   node pipeline/scene/build_map2.mjs [--scene Assets/Scenes/Map2_Long.unity] [--id map2] [--step graph|level|all]
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readRoadNetwork, transformWorld, composeRoutes, componentGo, componentNumber } from './road_network.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const UNITY = process.env.UNITY_ROOT || 'C:/prj/LumberCity_Tool';
const ROOT = path.resolve(HERE, '../..');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
export const SCENE = arg('scene', 'Assets/Scenes/Map2_Long.unity');
export const ID = arg('id', 'map2');
export const OUTDIR = path.join(ROOT, 'data/maps', ID);
export const WORK = path.join(HERE, '.cache', ID); // scratch (scene.json etc. of the other map), not shipped
fs.mkdirSync(OUTDIR, { recursive: true }); fs.mkdirSync(WORK, { recursive: true });
const rel = (p) => JSON.stringify(p.split('\\').join('/'));

// Run a pipeline script from source with literal replacements; every replacement must match (guards against drift).
export async function runPatched(file, reps) {
  let src = fs.readFileSync(path.join(HERE, file), 'utf8'); // pipeline scripts import ../scene, ../../src: the temp copy sits in pipeline/scene
  for (const [a, b] of reps) { if (!src.includes(a)) throw new Error(`${file}: patch anchor not found: ${a}`); src = src.split(a).join(b); }
  const tmp = path.join(HERE, `.${ID}_${path.basename(file)}`);
  fs.writeFileSync(tmp, src);
  try { await import(pathToFileURL(tmp).href + '?t=' + Date.now()); } finally { fs.rmSync(tmp, { force: true }); }
}

const step = arg('step', 'all');
const merged = path.join(WORK, 'models_index.json');
function writeMergedIndex() {
  const base = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/models/index.json'), 'utf8'));
  const addF = path.join(OUTDIR, 'models_additions.json');
  const add = fs.existsSync(addF) ? JSON.parse(fs.readFileSync(addF, 'utf8')) : [];
  const have = new Set(base.models.map((m) => m.id));
  base.models = base.models.concat(add.filter((m) => !have.has(m.id)));
  // river split models share their source FBX guid; build_scene_graph keys by guid (last wins), so keep the FIRST model per guid / source file
  base.models.sort((a, b) => (a.guid ? 0 : 1) - (b.guid ? 0 : 1)); // whole-FBX models (with guid) win over river parts
  const seen = new Set(), md5 = (p) => (fs.existsSync(p) ? crypto.createHash('md5').update(fs.readFileSync(p)).digest('hex') : null);
  base.models = base.models.filter((m) => { const ks = [m.guid && 'g' + m.guid, m.unity && 'p' + m.unity, m.unity && md5(path.join(UNITY, m.unity)) && 'h' + md5(path.join(UNITY, m.unity))].filter(Boolean); if (ks.some((k) => seen.has(k))) return false; ks.forEach((k) => seen.add(k)); return true; });
  fs.writeFileSync(merged, JSON.stringify(base));
}
// models step: index entries (same shape as data/models/index.json) for the GLBs added by pipeline/assets/convert_models.mjs (cat 'map2')
if (step === 'models' || step === 'all') {
  const { createRequire } = await import('node:module');
  const rq = createRequire(path.join(ROOT, 'pipeline/assets/package.json'));
  const { NodeIO } = rq('@gltf-transform/core'), { EXTMeshoptCompression, KHRMeshQuantization } = rq('@gltf-transform/extensions'), { MeshoptDecoder } = rq('meshoptimizer');
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions([KHRMeshQuantization, EXTMeshoptCompression]).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const info = JSON.parse(fs.readFileSync(path.join(ROOT, 'pipeline/assets/convert_info.json'), 'utf8'));
  const guids = new Map(); // unity path -> guid from .meta
  const guidOf = (rel) => { const m = fs.existsSync(path.join(UNITY, rel + '.meta')) && /guid: ([0-9a-f]{32})/.exec(fs.readFileSync(path.join(UNITY, rel + '.meta'), 'utf8')); return m ? m[1] : null; };
  const out = [];
  for (const [id, v] of Object.entries(info)) {
    if (v.cat !== 'map2') continue;
    const file = path.join(ROOT, 'data/models', id + '.glb');
    const doc = await io.read(file);
    let tris = 0, verts = 0;
    for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) { const pos = p.getAttribute('POSITION'), idx = p.getIndices(); verts += pos.getCount(); tris += Math.floor((idx ? idx.getCount() : pos.getCount()) / 3); }
    const unity = 'Assets/' + v.src;
    out.push({ id, cat: v.cat, unity, guid: guidOf(unity), note: v.note, file: `data/models/${id}.glb`, bytes: fs.statSync(file).size, meshCount: v.meshes.length, verts, tris,
      bounds: v.bounds, unitScaleFactor: v.unitScaleFactor, appliedScale: v.appliedScale, clips: v.animations });
  }
  fs.writeFileSync(path.join(OUTDIR, 'models_additions.json'), JSON.stringify(out, null, 1));
  console.log('models_additions', out.map((m) => m.id + ' ' + m.bytes).join(', '));
}
// level step: re-run extract_scene.mjs + build_level.mjs (unchanged logic) for a scene into pipeline/scene/.cache/<tag>/ (scratch).
export async function rawLevel(scene, tag) {
  const dir = path.join(HERE, '.cache', tag, 'data');
  fs.mkdirSync(path.join(dir, 'models'), { recursive: true });
  writeMergedIndex();
  fs.copyFileSync(merged, path.join(dir, 'models/index.json'));
  await runPatched('extract_scene.mjs', [
    ["const OUT = path.join(TOOL, 'data');", `const OUT = ${rel(dir)};`],
    ["const SCENE_REL = 'Assets/Scenes/Map1_Long.unity';", `const SCENE_REL = ${rel(scene)};`],
  ]);
  await runPatched('build_level.mjs', [["const DATA = path.join(TOOL, 'data');", `const DATA = ${rel(dir)};`]]);
  return JSON.parse(fs.readFileSync(path.join(dir, 'level_default.json'), 'utf8'));
}
// ---- level step: studio level of Map_1 retargeted to the scene's layout ---------------------------------------------------------------
// 1. raw level (extract_scene + build_level) of Map_1 and of the target scene; 2. every vector / camera scalar of the studio level that equals
// Map_1's raw value is replaced by the target's raw value at the same path (entities paired by id); 3. entity poses the studio takes from the
// scene graph (machines, storage pads) come from the target graph; 4. routes = target raw routes, then pipeline/motion/extract_motion.mjs
// (unchanged logic) adds Bezier handles / stop yaws; 5. machineMarkers = defaultMarkers() of the new pose (identical to the stored Map_1 ones).
const isV = (a) => Array.isArray(a) && a.length >= 2 && a.length <= 4 && a.every((x) => typeof x === 'number');
const closeV = (a, b) => isV(a) && isV(b) && a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < 2e-3);
const SKIP = new Set(['routes', 'machineMarkers', 'layouts', 'handles', 'tutorial', 'introOutro', 'ui']);
const SCALAR_OK = (p) => p[0] === 'view' && p[1] === 'camera' || p[0] === 'map'; // camera / bounds: scalars follow the scene too
function retarget(S, R1, R2, p = []) {
  if (isV(S)) return closeV(S, R1) && isV(R2) && R2.length === S.length ? R2.slice() : S;
  if (typeof S === 'number' || typeof S === 'string' || typeof S === 'boolean') return SCALAR_OK(p) && R1 === S && R2 !== undefined && typeof R2 === typeof S ? R2 : S;
  if (Array.isArray(S)) {
    const byId = S.length && S.every((x) => x && typeof x === 'object' && typeof x.id === 'string');
    return S.map((x, i) => {
      if (byId) { const a = (R1 || []).find((y) => y && y.id === x.id), b = (R2 || []).find((y) => y && y.id === x.id); return a && b ? retarget(x, a, b, [...p, i]) : x; }
      return Array.isArray(R1) && Array.isArray(R2) && R1.length === R2.length ? retarget(x, R1[i], R2[i], [...p, i]) : x;
    });
  }
  if (S && typeof S === 'object') { const o = {}; for (const k of Object.keys(S)) o[k] = SKIP.has(k) ? S[k] : retarget(S[k], R1 && R1[k], R2 && R2[k], [...p, k]); return o; }
  return S;
}
const qE = (q) => { // Unity euler (Ry*Rx*Rz) degrees, as extract_scene.mjs toEuler
  const [x, y, z, w] = q; const R = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]];
  const s = Math.max(-1, Math.min(1, -R[1][2])); let ex = Math.asin(s), ey, ez;
  if (Math.abs(s) < 0.99999) { ey = Math.atan2(R[0][2], R[2][2]); ez = Math.atan2(R[1][0], R[1][1]); } else { ey = Math.atan2(-R[2][0], R[0][0]); ez = 0; }
  const d = (r) => Math.round((((r * 180) / Math.PI) % 360 + 360) % 360 * 1e4) / 1e4; return [d(ex), d(ey), d(ez)];
};
const r4 = (v) => Math.round(v * 1e4) / 1e4;
export async function retargetLevel(scene, tag, graphFile) {
  const { applyMergePatch, diffPatch } = await import(pathToFileURL(path.join(ROOT, 'src/shared/project.js')).href);
  const { defaultMarkers } = await import(pathToFileURL(path.join(ROOT, 'src/shared/markers.js')).href);
  const S0 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/level_studio_default.json'), 'utf8'));
  const R1 = await rawLevel('Assets/Scenes/Map1_Long.unity', 'raw_map1');
  const R2 = scene === 'Assets/Scenes/Map1_Long.unity' ? R1 : await rawLevel(scene, tag);
  let L = retarget(JSON.parse(JSON.stringify(S0)), R1, R2); // clone: SKIP keys are returned by reference
  const sceneFile = path.join(UNITY, scene), roadNet = readRoadNetwork(sceneFile); // PATruckRoadNetwork (null in older scenes)
  const clone = (x) => JSON.parse(JSON.stringify(x));
  // MORE SLOTS / PADS (Park (3) ...): entities of the scene the Studio level lacks are cloned from the last Studio one, fields from the scene.
  // (unlock button: after the last slot button; routes are filled by the road network below.) Same rule for sawmill input pads.
  if (scene !== 'Assets/Scenes/Map1_Long.unity') {
    const addLike = (list, raw, keep = []) => { for (const e of raw.filter((x) => !list.some((y) => y.id === x.id))) { const t = list[list.length - 1]; list.push(Object.fromEntries(Object.keys(t).map((k) => [k, k in e && !keep.includes(k) ? clone(e[k]) : clone(t[k])]))); } };
    const nS = L.truckSlots.length;
    addLike(L.truckSlots, R2.truckSlots, ['routes']);
    L.truckSlots.forEach((s, i) => { if (i >= nS) s.slotIndex = i; });
    for (const s of L.truckSlots.slice(nS)) {
      L.truckManager.slotOrder = [...(L.truckManager.slotOrder || []), s.name];
      const rb = R2.unlockButtons.find((b) => b.kind === 'truckSlot' && b.owner === s.name);
      if (rb) L.unlockButtons.splice(1 + L.unlockButtons.findLastIndex((b) => b.kind === 'truckSlot'), 0, { ...rb });
    }
    addLike(L.storage, R2.storage);
    // the trunks of the road network enter the level as plain routes first so extract_motion derives their Bezier handles (removed again below)
    if (roadNet) for (const r of R2.routes) if (r.id.includes('.PATruckRoadNetwork.') && !L.routes.some((x) => x.id === r.id)) L.routes.push(clone(r));
  }
  // THIRD SAWMILL (user decision 2026-11-09, docs/MAP2.md): sawmills of the target scene the Studio level does not have yet are added
  // (cloned from the first Studio machine, fields from the scene). Order = the scene's machineIndex (stable), machineIndex = array position;
  // unlock costs of ALL machines = the scene's PASawmillMachine.unlockCost; the unlock list gets the new machine's button before the first
  // machine button (so 'unlock.2' stays the first machine, the tutorial target); its 3 forklift/exit routes (+ the controller's) are added.
  const extraM = scene === 'Assets/Scenes/Map1_Long.unity' ? [] : R2.machines.filter((m) => !L.machines.some((x) => x.id === m.id));
  if (extraM.length) {
    for (const m of extraM) {
      const c = JSON.parse(JSON.stringify(S0.machines[0]));
      for (const k of ['id', 'name', 'unlockedByDefault', 'unlockCost', 'outputStorageCapacity', 'outputPerInputLog', 'alwaysWorking', 'inputStorage', 'unlockButton', 'showUnlockButton', 'routes']) c[k] = JSON.parse(JSON.stringify(m[k]));
      c.pos = [0, 0, 0]; // from the graph node below
      L.machines.push(c);
    }
    const rawIdx = (m) => R2.machines.find((x) => x.id === m.id).machineIndex;
    L.machines = L.machines.map((m, i) => ({ m, i })).sort((a, b) => rawIdx(a.m) - rawIdx(b.m) || a.i - b.i).map((x) => x.m);
    L.machines.forEach((m, i) => { m.machineIndex = i; m.unlockCost = R2.machines.find((x) => x.id === m.id).unlockCost; });
    const ub = L.unlockButtons, first = ub.findIndex((b) => b.kind === 'sawmillMachine');
    for (const m of extraM) { const rb = R2.unlockButtons.find((b) => b.owner === m.name); ub.splice(first, 0, { ...rb }); }
    for (const b of ub) { const rb = b.kind === 'sawmillMachine' && R2.unlockButtons.find((x) => x.owner === b.owner); if (rb) b.unlockCost = rb.unlockCost; }
    for (const r of R2.routes) if (!L.routes.some((x) => x.id === r.id)) L.routes.push(JSON.parse(JSON.stringify(r)));
    if (R2.view && R2.view.tutorial && L.view && L.view.tutorial) L.view.tutorial.freeUnlockTarget = R2.view.tutorial.freeUnlockTarget;
  }
  // entity poses from the scene graph (studio machines / storage pads take pos + euler from the graph node)
  const G = JSON.parse(fs.readFileSync(graphFile, 'utf8'));
  const node = new Map(G.nodes.filter((n) => n.entity).map((n) => [n.entity.id, n]));
  const notes = [];
  for (const e of [...L.machines, ...L.storage]) { const n = node.get(e.id); if (!n) { notes.push('no graph node for ' + e.id); continue; } e.pos = n.world.pos.map(r4); e.rot = qE(n.world.rot); }
  // routes: the target's raw waypoints, handles dropped (extract_motion re-derives them)
  for (const r of L.routes) { const t = R2.routes.find((x) => x.id === r.id); if (!t) { notes.push('route not in target scene: ' + r.id); continue; }
    r.points = t.points.map((q) => ({ name: q.name, pos: q.pos })); r.pointCount = t.pointCount; r.lengthM = t.lengthM; r.holes = t.holes || 0; delete r.handles; }
  const lf = path.join(WORK, `level_${tag}.json`);
  fs.writeFileSync(lf, JSON.stringify(L, null, 1));
  const argv = process.argv.slice();
  process.argv = [argv[0], argv[1], '--apply', lf];
  const rep = path.join(WORK, `motion_${tag}.json`);
  try {
    await runPatched('../motion/extract_motion.mjs', [
      ["path.join(ROOT, 'pipeline/scene/.cache')", rel(path.join(WORK, 'fbxcache'))],
      ["'Assets/Scenes/Map1_Long.unity'", rel(scene)],
      ["path.join(HERE, 'motion_report.json')", rel(rep)],
    ]);
  } finally { process.argv = argv; }
  L = JSON.parse(fs.readFileSync(lf, 'utf8'));
  const mo = JSON.parse(fs.readFileSync(rep, 'utf8'));
  // the Studio keeps Bezier handles only on the routes that had them in Map_1's level (the others stay plain waypoint lists): same here
  for (const r of L.routes) { const was = S0.routes.find((x) => x.id === r.id); if (was && !was.handles && r.handles) { const t = R2.routes.find((x) => x.id === r.id); delete r.handles; r.points = t.points.map((q) => ({ name: q.name, pos: q.pos })); } }
  for (const e of L.machines) { const m = mo.machines[e.id]; if (m && m.forkliftUnloadPoint) e.forkliftUnloadPoint = m.forkliftUnloadPoint.pos.map(r4); }
  // the Studio's forklift routes to/from a sawmill carry the machine's unload point (docs/SIM.md R2): appended / prepended like in Map_1's level
  for (const r of L.routes) {
    const mm = /^(.*).PASawmillMachine.(routeFromSourceToMachine|routeReturnFromMachineToSource)$/.exec(r.id); const e = mm && L.machines.find((x) => x.id === mm[1]);
    if (!e || !e.forkliftUnloadPoint) continue;
    const u = { name: 'UnloadPoint', pos: e.forkliftUnloadPoint.slice() };
    const from = mm[2] === 'routeFromSourceToMachine', edge = from ? r.points[r.points.length - 1] : r.points[0];
    r.points = from ? [...r.points, u] : [u, ...r.points];
    r.pointCount = r.points.length; r.lengthM = r4(r.lengthM + Math.hypot(...u.pos.map((v, k) => v - edge.pos[k])));
  }
  // PARK (2) ROUTES (user decision 2026-11-09): the scene (like Map_1) wires neither PATruckManager.routeFromSpawnToSlot3 nor
  // Park (2).routeToMachine3 (both null), so a truck for the 3rd slot had no waypoints (truckEnter fell back to slot 2's route / the straight
  // line, toService returned null for machine 3). Mirrors the route set of the other slots: each is the matching route of the previous slot
  // shifted by the slot-to-slot step (Park (2).pos - Park (1).pos; verified equal to the step between the scene's own Park (1) / Park (2)
  // toMachine1/2 routes), points and Bezier handles alike, same naming scheme.
  if (extraM.length && !roadNet) {
    const sl = L.truckSlots, d = [0, 1, 2].map((k) => sl[2].pos[k] - sl[1].pos[k]);
    const shift = (v) => v.map((x, k) => r4(x + d[k]));
    const clone = (src, id, name) => { const o = JSON.parse(JSON.stringify(src)); o.id = id; o.name = name;
      o.points.forEach((p) => { p.pos = shift(p.pos); });
      (o.handles || []).forEach((h) => { h.pos = shift(h.pos); h.in = shift(h.in); h.out = shift(h.out); }); return o; };
    const ref = (o) => ({ id: o.id, name: o.name, holes: o.holes, lengthM: o.lengthM });
    const byId = (id) => L.routes.find((r) => r.id === id);
    const tm = L.truckManager, p2 = sl[2], p1 = sl[1];
    if (!tm.routes.spawnToSlot3) {
      const s2 = byId(tm.routes.spawnToSlot2.id), o = clone(s2, tm.routes.spawnToSlot2.id.replace('Slot2', 'Slot3'), s2.name.replace('Slot2', 'Slot3'));
      // the scene's spawn routes start 25-30 m from the spawn point (the truck drives that leg as a straight line): the new route starts AT the
      // spawn point so the road is drawn from the Spawn to lot 3 in the Routes panel / viewport. Same drive: first span straight, corner knots.
      const { flatten } = await import(pathToFileURL(path.join(ROOT, 'src/app/scene/bezier.js')).href);
      const sp = [tm.spawnPoint[0], 0, tm.spawnPoint[2]], h0 = o.handles[0], third = (v) => v.map((x, k) => r4(sp[k] + (x - sp[k]) / 3));
      const back = (v) => v.map((x, k) => r4(x - (x - sp[k]) / 3));
      o.handles = [{ name: 'Spawn', pos: sp, in: null, out: third(h0.pos), mode: 'corner' }, { ...h0, in: back(h0.pos) }, ...o.handles.slice(1)];
      o.points = flatten(o.handles); o.pointCount = o.handles.length;
      o.lengthM = r4(o.points.reduce((t, q, i) => t + (i ? Math.hypot(q.pos[0] - o.points[i - 1].pos[0], q.pos[2] - o.points[i - 1].pos[2]) : 0), 0));
      L.routes.splice(L.routes.indexOf(s2) + 1, 0, o); tm.routes.spawnToSlot3 = ref(o);
    }
    if (!p2.routes.toMachine3) {
      const s3 = byId(p1.routes.toMachine3.id), o = clone(s3, `${p2.id}.PATruckParkingSlot.routeToMachine3`, `${p2.name} / PATruckParkingSlot.routeToMachine3`);
      L.routes.splice(L.routes.indexOf(byId(p2.routes.toMachine2.id)) + 1, 0, o); p2.routes.toMachine3 = ref(o);
    }
    notes.push('added routeFromSpawnToSlot3 and Park (2) routeToMachine3 (previous slot shifted by ' + d.map((x) => r4(x)).join(',') + ')');
  }
  // ROAD NETWORK (user scene 2026-11-11, Assets/Scripts/Playable/PATruckRoadNetwork.cs): every truck route is the spawn/service trunk between
  // junction knots (src: pipeline/scene/road_network.mjs). Replaces the per-slot / per-machine routes the scene used to wire by hand.
  if (roadNet) {
    const { flatten } = await import(pathToFileURL(path.join(ROOT, 'src/app/scene/bezier.js')).href);
    const knotsOf = (id) => { const r = L.routes.find((x) => x.id.endsWith('.PATruckRoadNetwork.' + id)); if (!r) throw new Error('trunk route missing: ' + id);
      return r.handles ? clone(r.handles) : r.points.map((q) => ({ name: q.name, pos: q.pos, in: null, out: null, mode: 'corner' })); };
    const slotOf = new Map(), machineOf = new Map();
    for (const b of [...roadNet.slotEntry, ...roadNet.slotJoin]) { const k = L.truckSlots.findIndex((s) => s.id === '#' + componentGo(sceneFile, b.slot)); if (k < 0) throw new Error('slot not in level: ' + b.slot); slotOf.set(b.slot, k); }
    for (const b of [...roadNet.machineBranch, ...roadNet.machineExit]) { // machines are identified by their PASawmillMachine.unlockCost (unique; machineIndex is not set reliably in the scene)
      const cost = componentNumber(sceneFile, b.machine, 'unlockCost'), k = L.machines.findIndex((m) => m.unlockCost === cost);
      if (k < 0 || L.machines.filter((m) => m.unlockCost === cost).length !== 1) throw new Error('machine unlockCost ' + cost + ' is not unique / not in level'); machineOf.set(b.machine, k); }
    const rt = composeRoutes(roadNet, knotsOf('entryTrunk'), knotsOf('serviceTrunk'), slotOf, machineOf, L.truckSlots.map((x) => x.pos), L.machines.map((x) => x.truckStopPoint), (id) => ({ name: 'BranchPoint', pos: transformWorld(sceneFile, id).pos, in: null, out: null, mode: 'corner' }));
    const put = (id, name, knots) => {
      const pts = flatten(knots), o = { id, name, holes: 0, pointCount: knots.length, lengthM: r4(pts.reduce((t, q, i) => t + (i ? Math.hypot(q.pos[0] - pts[i - 1].pos[0], q.pos[2] - pts[i - 1].pos[2]) : 0), 0)), points: pts, handles: knots };
      const i = L.routes.findIndex((x) => x.id === id); if (i >= 0) L.routes[i] = o; else L.routes.push(o);
      return { id, name, holes: 0, lengthM: o.lengthM };
    };
    const tm = L.truckManager, TM = `${tm.id}.PATruckManager.`;
    tm.routes = {};
    rt.spawnToSlot.forEach((k, i) => { tm.routes['spawnToSlot' + (i + 1)] = put(`${TM}routeFromSpawnToSlot${i + 1}`, `${tm.name} / PATruckManager.routeFromSpawnToSlot${i + 1}`, k); });
    tm.routes.spawnToFinalExit = put(`${TM}routeFromSpawnToFinalExit`, `${tm.name} / PATruckManager.routeFromSpawnToFinalExit`, rt.bypass);
    L.truckSlots.forEach((s, k) => { s.routes = {}; rt.toMachine[k].forEach((kn, m) => { s.routes['toMachine' + (m + 1)] = put(`${s.id}.PATruckParkingSlot.routeToMachine${m + 1}`, `${s.name} / PATruckParkingSlot.routeToMachine${m + 1}`, kn); }); });
    L.machines.forEach((m, i) => { m.routes = { ...(m.routes || {}), toExit: put(`${m.id}.PASawmillMachine.routeToExit`, `${m.name} / PASawmillMachine.routeToExit`, rt.toExit[i]) }; m.exitNo = 2; });
    L.routes = L.routes.filter((x) => !x.id.includes('.PATruckRoadNetwork.'));
    if (roadNet.exitPoint) { const w = transformWorld(sceneFile, roadNet.exitPoint); tm.finalExitPoint2 = w.pos; tm.exitYaw2 = w.yaw; }
    notes.push(`road network: ${rt.spawnToSlot.length} spawn routes, ${rt.toMachine.length}x${L.machines.length} slot->machine routes, ${rt.toExit.length} exit routes, exit 2 ${tm.finalExitPoint2}`);
  }
  // markers: Unity anchors (machine frame) mapped through the new pose, exactly the Studio default (verified equal on Map_1)
  for (const m of L.machines) { const d = defaultMarkers(L, m); const s = (L.machineMarkers || {})[m.id]; L.machineMarkers[m.id] = { ...d, jump: s ? s.jump : d.jump }; }
  fs.writeFileSync(path.join(WORK, `level_final_${tag}.json`), JSON.stringify(L, null, 1));
  const logicDiffs = [];
  (function w(a, b, p) { if (isV(a) || typeof a !== 'object' || a === null) { if (JSON.stringify(a) !== JSON.stringify(b) && !isV(a)) logicDiffs.push(p.join('.')); return; }
    for (const k of Object.keys(a)) { if (['routes', 'hud', 'renderers', 'fbxInternalModels', 'gaps'].includes(k)) continue; w(a[k], b && b[k], [...p, k]); } })({ ...R1, trees: undefined }, { ...R2, trees: undefined }, []);
  return { L, S0, R1, R2, notes, logicDiffs, motion: mo, patch: diffPatch(S0, L), applyMergePatch, diffPatch };
}

if (step === 'graph' || step === 'all') {
  writeMergedIndex();
  fs.mkdirSync(path.join(WORK, 'textures'), { recursive: true });
  await runPatched('build_scene_graph.mjs', [
    ["const CACHE = path.join(HERE, '.cache');", `const CACHE = ${rel(path.join(WORK, 'fbxcache'))};`], // keep the tracked Map_1 cache untouched
    ["const SCENE = 'Assets/Scenes/Map1_Long.unity';", `const SCENE = ${rel(SCENE)};`],
    ["const OUT = path.join(ROOT, 'data/scene_graph.json');", `const OUT = ${rel(path.join(OUTDIR, 'scene_graph.json'))};`],
    ["const REPORT = path.join(HERE, 'scene_graph_report.json');", `const REPORT = ${rel(path.join(OUTDIR, 'scene_graph_report.json'))};`],
    ["path.join(ROOT, 'data/models/index.json')", rel(merged)],
    ["path.join(ROOT, 'data/textures', file)", `path.join(${rel(path.join(WORK, 'textures'))}, file)`],
    ["fs.writeFileSync(MJ, JSON.stringify(mj, null, 1));", `fs.writeFileSync(${rel(path.join(WORK, 'materials_sprites.json'))}, JSON.stringify(mj, null, 1));`],
    ["'LunaTemp/stage1/assets/scenes/0.json'", "'LunaTemp/none_for_other_maps.json'"], // the Luna dump is Map_1's: no oracle / probe for other maps
  ]);
}

// materials step: .mat files of Map_2 nodes that data/materials.json does not know yet (same fields as pipeline/assets/scan_materials.mjs +
// material_shading.mjs), plus a freshness report of the known ones, plus glbMaterialMap additions for the new models.
if (step === 'materials' || step === 'all') {
  const { buildProjectIndex } = await import('./unity_yaml.mjs');
  const idx = buildProjectIndex(UNITY);
  const mj = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/materials.json'), 'utf8'));
  const g = JSON.parse(fs.readFileSync(path.join(OUTDIR, 'scene_graph.json'), 'utf8'));
  const byName = new Map(mj.materials.map((m) => [m.name, m]));
  const used = new Map(); // name -> count
  for (const n of g.nodes) for (const m of n.materials || []) if (m && !m.startsWith('fbx:')) used.set(m, (used.get(m) || 0) + 1);
  const matFiles = new Map();
  for (const [guid, rel] of idx.guidToPath) if (/\.mat$/.test(rel)) { const b = path.basename(rel, '.mat'); if (!matFiles.has(b) || /_Game\/Art\/Material/.test(rel)) matFiles.set(b, { rel, guid }); }
  const hex = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0');
  const parse = (rel) => {
    const t = fs.readFileSync(path.join(UNITY, rel), 'utf8');
    const sh = /m_Shader:\s*\{fileID:\s*(-?\d+),\s*guid:\s*([0-9a-f]{32})/.exec(t);
    const shaderPath = sh && sh[2] !== '0000000000000000f000000000000000' ? idx.guidToPath.get(sh[2]) || null : null;
    const sText = shaderPath && fs.existsSync(path.join(UNITY, shaderPath)) ? fs.readFileSync(path.join(UNITY, shaderPath), 'utf8') : '';
    const shaderName = shaderPath ? (/Shader\s+"([^"]+)"/.exec(sText) || [])[1] ?? path.basename(shaderPath) : `builtin:${sh && sh[1]}`;
    const floats = Object.fromEntries([...(t.split('m_Floats:')[1]?.split('m_Colors:')[0] ?? '').matchAll(/- (_\w+): ([\d.e+-]+)/g)].map((m) => [m[1], +m[2]]));
    const colors = Object.fromEntries([...(t.split('m_Colors:')[1] ?? '').matchAll(/- (_\w+): \{r: ([\d.e+-]+), g: ([\d.e+-]+), b: ([\d.e+-]+), a: ([\d.e+-]+)\}/g)].map((m) => [m[1], m.slice(2, 6).map(Number)]));
    const main = /- _MainTex:\s*\n\s*m_Texture:\s*\{fileID:\s*(-?\d+)(?:,\s*guid:\s*([0-9a-f]{32}))?[^\n]*\n\s*m_Scale:\s*\{x:\s*([\d.-]+),\s*y:\s*([\d.-]+)\}\s*\n\s*m_Offset:\s*\{x:\s*([\d.-]+),\s*y:\s*([\d.-]+)\}/.exec(t);
    const texPath = main && main[2] ? idx.guidToPath.get(main[2]) || null : null;
    const mode = floats._Mode ?? 0, c = colors._Color ?? colors._BaseColor ?? [1, 1, 1, 1];
    const cls = mode === 2 || mode === 3 ? 'transparent' : /"Queue"\s*=\s*"Transparent|Blend\s+SrcAlpha/.test(sText) ? 'transparent' : /Unlit|Lighting\s+Off/.test(sText) ? 'unlit' : 'lit';
    const known = byName.get(path.basename(rel, '.mat'));
    const tex = texPath ? { unity: texPath, tiling: [+main[3], +main[4]], offset: [+main[5], +main[6]] } : null;
    if (tex) { const same = mj.materials.find((m) => m.texture && m.texture.unity === texPath && m.texture.file); if (same) tex.file = same.texture.file; }
    const e = { name: (/m_Name:\s*(.*)/.exec(t) || [])[1]?.trim() ?? path.basename(rel, '.mat'), unity: rel, shader: shaderPath ?? `builtin:${sh && sh[1]}`, shaderClass: cls,
      renderMode: ['opaque', 'cutout', 'fade', 'transparent'][mode] ?? String(mode), color: '#' + hex(c[0]) + hex(c[1]) + hex(c[2]), alpha: +c[3].toFixed(3), texture: tex, usedBy: null };
    const s = { shader: shaderName, color: e.color, map: !!(tex && tex.file) };
    if (shaderName === 'builtin:10703') { s.kind = 'lambert'; s.color = '#ffffff'; }
    else if (/ColorDiffuse/.test(shaderName)) s.kind = 'lambert';
    else if (shaderName === 'builtin:46') { s.kind = 'standard'; s.metallic = floats._Metallic ?? 0; s.smoothness = floats._Glossiness ?? 0.5; }
    else if (/Toon|TCP2/i.test(shaderName)) s.kind = 'toon';
    else s.kind = /Particle|Thrust|TMP|TextMeshPro|UI|Sprite/i.test(shaderName) ? 'skip' : 'lambert';
    e.shading = s;
    return e;
  };
  const additions = [], missing = [], stale = [];
  for (const name of used.keys()) {
    const f = matFiles.get(name);
    if (!byName.has(name)) { if (!f) { missing.push(name); continue; } additions.push(parse(f.rel)); continue; }
    if (!f) continue;
    const a = byName.get(name), b = parse(f.rel); // freshness: the .mat on disk vs the Map_1 entry
    const strip = (x) => JSON.stringify([x.color, x.alpha, x.shader, x.texture && x.texture.unity, x.texture && x.texture.offset, x.texture && x.texture.tiling]);
    if (strip(a) !== strip(b)) stale.push({ name, was: strip(a), now: strip(b) });
  }
  // glbMaterialMap for the new whole-FBX models: the scene's most common material over the nodes that draw them
  const adds = JSON.parse(fs.readFileSync(path.join(OUTDIR, 'models_additions.json'), 'utf8'));
  const glbMaterialMap = {};
  for (const m of adds) {
    const cnt = new Map();
    for (const n of g.nodes) if (n.model === m.id) for (const x of n.materials || []) if (x && !x.startsWith('fbx:')) cnt.set(x, (cnt.get(x) || 0) + 1);
    const top = [...cnt].sort((a, b) => b[1] - a[1])[0];
    glbMaterialMap[m.id] = { '*': top ? top[0] : null };
  }
  const textures = [...new Set(additions.map((m) => m.texture && m.texture.file).filter(Boolean))];
  fs.writeFileSync(path.join(OUTDIR, 'materials_additions.json'), JSON.stringify({ materials: additions, glbMaterialMap, textures, missingMaterials: missing, staleKnownMaterials: stale }, null, 1));
  console.log('materials: +' + additions.length, additions.map((m) => m.name).join(','), 'missing', missing, 'stale', stale.length, 'noTextureFile', additions.filter((m) => m.texture && !m.texture.file).map((m) => m.name));
}
// bundle step: data/maps/<id>/<id>.json = graph + level patch + model/material additions + mapping report (docs/MAP2.md)
if (step === 'bundle' || step === 'all') {
  const graphFile = path.join(OUTDIR, 'scene_graph.json');
  const g1 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/scene_graph.json'), 'utf8'));
  const g = JSON.parse(fs.readFileSync(graphFile, 'utf8'));
  // ambient probe: the Luna dump only exists for Map_1; RenderSettings ambient are identical, so the same probe is used
  const amb = ['mode', 'sky', 'equator', 'ground', 'intensity'];
  if (!g.environment.ambient.probe && amb.every((k) => JSON.stringify(g1.environment.ambient[k]) === JSON.stringify(g.environment.ambient[k]))) {
    g.environment.ambient.probe = g1.environment.ambient.probe; g.environment.ambient.probeSource = 'copied from Map_1 (identical RenderSettings ambient; no Luna dump for this scene)';
  }
  // THIRD SAWMILL: a scene sawmill that is no graph entity yet (the graph step uses Map_1's entity list) becomes the machine entity of its id
  // (node unityKey = the Studio machine id '/<prefab instance>#fbx:<id>'); its *_lv1 child holds the Input/Output pads like the others
  const asEntity = (G) => { let n = 0; for (const x of G.nodes) if (!x.entity && /^Machine_Sawmill_M1 \(\d+\)$/.test(x.name) && /^\/\d+#fbx:\d+$/.test(x.unityKey || '') && G.nodes.some((c) => c.parentId === x.id && /_lv1$/.test(c.name))) { x.kind = 'entity'; x.entity = { kind: 'machine', id: x.unityKey }; n++; } return n; };
  // same for a further parking slot ('Park (3)', unityKey '#<go>') and the input pad of a sawmill entity ('Input' under its *_lv1)
  const moreEntities = (G) => { let n = 0; const mach = new Set(G.nodes.filter((x) => x.entity && x.entity.kind === 'machine').map((x) => x.id));
    for (const x of G.nodes) { if (x.entity) continue;
      if (/^Park \(\d+\)$/.test(x.name) && /^#\d+$/.test(x.unityKey || '')) { x.kind = 'entity'; x.entity = { kind: 'truckSlot', id: x.unityKey }; n++; }
      else if (x.name === 'Input' && /^\/\d+#fbx:\d+$/.test(x.unityKey || '') && G.nodes.some((p) => p.id === x.parentId && /_lv1$/.test(p.name) && G.nodes.some((m) => mach.has(m.id) && m.id === p.parentId))) { x.kind = 'entity'; x.entity = { kind: 'storage', id: x.unityKey }; n++; } }
    return n; };
  if (asEntity(g) + moreEntities(g)) fs.writeFileSync(graphFile, JSON.stringify(g));
  const r = await retargetLevel(SCENE, 'raw_' + ID, graphFile);
  // the graph step takes the truck spawn / exit marker nodes from Map_1's studio level: use this layout's points
  for (const [id, p] of [['entity:truckSpawn', r.L.truckManager.spawnPoint], ['entity:exit', r.L.truckManager.finalExitPoint]]) {
    const n = g.nodes.find((x) => x.id === id); if (n && p) { n.world.pos = p.slice(); n.local.pos = p.slice(); }
  }
  fs.writeFileSync(graphFile, JSON.stringify(g)); // standalone scene_graph.json = the bundle's sceneGraph
  // sawmill anchors (machine frame) of this scene, same extractor as src/shared/sawmill_defaults.js
  const sawF = path.join(WORK, 'sawmill_unity.js');
  await runPatched('../sawmill/extract_markers.mjs', [
    ["path.join(UNITY, 'Assets/Scenes/Map1_Long.unity')", rel(path.join(UNITY, SCENE))],
    ["path.join(ROOT, 'data/scene_graph.json')", rel(graphFile)],
    ["path.join(ROOT, 'src/shared/sawmill_defaults.js')", rel(sawF)],
    ["path.join(ROOT, 'data/level_studio_default.json')", rel(path.join(WORK, 'level_raw_' + ID + '.json'))], // machine rot of this layout
  ]);
  const sawUnity = JSON.parse(/SAWMILL_UNITY = ([\s\S]*);\s*$/.exec(fs.readFileSync(sawF, 'utf8'))[1]);
  // machines of this scene the static Map_1 table (src/shared/sawmill_defaults.js) does not know: level.sawmillUnityExtra (read by markers.js)
  const { SAWMILL_UNITY: saw1t } = await import(pathToFileURL(path.join(ROOT, 'src/shared/sawmill_defaults.js')).href);
  const sawExtra = Object.fromEntries(Object.entries(sawUnity.machines).filter(([k]) => !saw1t.machines[k]));
  if (Object.keys(sawExtra).length) r.patch.sawmillUnityExtra = sawExtra;
  const { SAWMILL_UNITY: saw1 } = await import(pathToFileURL(path.join(ROOT, 'src/shared/sawmill_defaults.js')).href);
  const near = (a, b) => (typeof a === 'number' ? Math.abs(a - b) < 1e-3 : a && typeof a === 'object' ? Object.keys(a).every((k) => near(a[k], b && b[k])) : a === b);
  const sawSame = Object.keys(saw1.machines).every((k) => sawUnity.machines[k] && near(saw1.machines[k].local, sawUnity.machines[k].local)) && near(saw1.truckCargo, sawUnity.truckCargo);
  // node-level coverage: Map_1 graph nodes matched in the Map_2 graph by (hierarchy path, model/node), multiset
  const pathOf = (G) => G.nodes.map((n) => ({ n, p: `${n.name}|${n.model || ''}|${n.node || ''}` })); // hierarchy roots are renamed in Map_2: match by leaf name + model + mesh node
  const P1 = pathOf(g1), P2 = pathOf(g);
  const bag = new Map(); for (const { p } of P2) bag.set(p, (bag.get(p) || 0) + 1);
  let matched = 0; const un1 = {};
  for (const { n, p } of P1) { if ((bag.get(p) || 0) > 0) { bag.set(p, bag.get(p) - 1); matched++; } else { const k = n.entity ? 'ENTITY ' + n.entity.kind + ' ' + p : (n.layer || '?') + ' ' + (n.model || '-'); un1[k] = (un1[k] || 0) + 1; } }
  const un2 = {}; for (const { n, p } of P2) if ((bag.get(p) || 0) > 0) { bag.set(p, bag.get(p) - 1); const k = (n.layer || '?') + ' ' + (n.model || '-'); un2[k] = (un2[k] || 0) + 1; }
  const entities = r.S0 && g1.nodes.filter((n) => n.entity).map((n1) => { const n2 = g.nodes.find((n) => n.entity && n.entity.id === n1.entity.id); return { kind: n1.entity.kind, id: n1.entity.id, name: n1.name, map1Pos: n1.world.pos, map2Pos: n2 ? n2.world.pos : null, matched: !!n2 }; });
  const map2Only = g.nodes.filter((n) => n.entity && !g1.nodes.some((m) => m.entity && m.entity.id === n.entity.id)).map((n) => ({ kind: n.entity.kind, id: n.entity.id, name: n.name, pos: n.world.pos }));
  const mats = JSON.parse(fs.readFileSync(path.join(OUTDIR, 'materials_additions.json'), 'utf8'));
  // sprite materials/textures the graph step produced that Map_1 data does not have
  const mj = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/materials.json'), 'utf8'));
  const haveM = new Set(mj.materials.map((m) => m.name));
  const spriteAdds = JSON.parse(fs.readFileSync(path.join(WORK, 'materials_sprites.json'), 'utf8')).materials.filter((m) => String(m.name).startsWith('sprite:') && !haveM.has(m.name));
  const newTex = [];
  for (const m of spriteAdds) { const f = m.texture && m.texture.file; if (f && !fs.existsSync(path.join(ROOT, f))) { fs.copyFileSync(path.join(WORK, 'textures', path.basename(f)), path.join(ROOT, f)); newTex.push(f); } }
  const models = JSON.parse(fs.readFileSync(path.join(OUTDIR, 'models_additions.json'), 'utf8'));
  const bundle = {
    schema: 'lumbercity.map/1', id: ID, label: 'Map_2', source: SCENE, template: 'lumbercity_default', generated: 'pipeline/scene/build_map2.mjs',
    sceneGraph: g,
    levelPatch: r.patch,
    camera: { note: 'gameplay = the scene Main Camera (Map_1 convention). In Map_2 it sits at intro.startPoint, not at intro.gameplayPoint (Map_1: Main Camera == gameplayPoint): see docs/MAP2.md open questions', gameplay: r.L.view.camera.gameplay, intro: r.L.view.camera.intro, outro: r.L.view.camera.outro, drag: r.L.view.camera.drag, sceneGraphCamera: g.environment.camera },
    models, materials: [...mats.materials, ...spriteAdds], glbMaterialMap: mats.glbMaterialMap, textures: [...new Set([...mats.textures, ...newTex])],
    sawmillUnity: sawUnity, sawmillUnitySameLocalAsMap1: sawSame,
    mapping: { entityIdsStable: true, entities, map2Only, nodeCoverage: { map1Nodes: g1.nodes.length, map2Nodes: g.nodes.length, matchedByPath: matched, map1Unmatched: un1, map2Unmatched: un2 },
      unresolvedRenderers: g.unresolved.length, retargetNotes: r.notes, logicDiffsVsMap1Raw: r.logicDiffs, staleKnownMaterials: mats.staleKnownMaterials },
  };
  const outF = path.join(OUTDIR, ID + '.json');
  fs.writeFileSync(outF, JSON.stringify(bundle));
  console.log('bundle', path.relative(ROOT, outF), fs.statSync(outF).size, 'bytes; patch keys', Object.keys(r.patch), '; sawSame', sawSame, '; coverage', matched + '/' + g1.nodes.length, '; map2Only', map2Only.map((x) => x.name));
}

// terrain step (idempotent patch of <id>.json): data/materials.json holds a stale "M_Terrain_Lumber2" (builtin:standard, flat #85a43f) but the
// Unity .mat is now "Horus/Terrain with 4 detail layers" (base colour lerped by the _Mask texture towards 3 detail colours, no detail textures).
// Map_1 and the river variant keep the old entry; Map_2 gets its own material "M_Terrain_Lumber2 M2" with a baked colour texture (same bake as
// pipeline/assets/material_shading.mjs) and its ground nodes are renamed to it.
if (step === 'terrain' || step === 'all') {
  const { default: sharp } = await import('sharp');
  const NAME = 'M_Terrain_Lumber2', NEW = 'M_Terrain_Lumber2 M2', TEX = 'data/textures/t_terrain_lumber2_baked.webp';
  const txt = fs.readFileSync(path.join(UNITY, `Assets/_Game/Art/Material/Lumber/${NAME}.mat`), 'utf8');
  const col = (k) => { const m = new RegExp(String.raw`- ${k}: \{r: ([\d.e-]+), g: ([\d.e-]+), b: ([\d.e-]+)`).exec(txt); return m ? m.slice(1, 4).map(Number) : [1, 1, 1]; };
  const on = (i) => new RegExp(`- _Toggle${i}: 1`).test(txt);
  const maskGuid = /- _Mask:\s*\n\s*m_Texture: \{fileID: \d+, guid: (\w+)/.exec(txt)[1];
  const maskPath = path.join(UNITY, 'Assets/_Game/Art/Texture/Lumber/T_Mask2.png');
  if (!new RegExp('guid: ' + maskGuid).test(fs.readFileSync(maskPath + '.meta', 'utf8'))) throw new Error('mask guid is not T_Mask2.png');
  if (/- _(Base|Tex[1-4]):\s*\n\s*m_Texture: \{fileID: [1-9]/.test(txt)) throw new Error('detail textures need sampling');
  const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), srgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
  const S = 512, info = await sharp(maskPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const small = await sharp(info.data, { raw: info.info }).resize(S, S, { kernel: 'lanczos3' }).raw().toBuffer();
  const base = col('_Color').map(lin), layers = [1, 2, 3].map((i) => ({ on: on(i), c: col('_Color' + i).map(lin) }));
  const o = Buffer.alloc(S * S * 3);
  for (let i = 0; i < S * S; i++) {
    let c = base.slice();
    layers.forEach((l, k) => { if (l.on) { const m = lin(small[i * 4 + k] / 255); c = c.map((v, j) => v + (l.c[j] - v) * m); } });
    for (let j = 0; j < 3; j++) o[i * 3 + j] = Math.round(srgb(c[j]) * 255);
  }
  await sharp(o, { raw: { width: S, height: S, channels: 3 } }).webp({ quality: 85 }).toFile(path.join(ROOT, TEX));
  const f = path.join(OUTDIR, ID + '.json'), b = JSON.parse(fs.readFileSync(f, 'utf8'));
  const mj = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/materials.json'), 'utf8'));
  const stale = mj.materials.find((m) => m.name === NAME);
  b.materials = b.materials.filter((m) => m.name !== NEW);
  b.materials.push({ ...stale, name: NEW, shader: 'Assets/_Game/Art/Shader/Terrain4details.shader', color: '#ffffff', usedBy: null,
    texture: { unity: 'Assets/_Game/Art/Texture/Lumber/T_Mask2.png', tiling: [1, 1], offset: [0, 0], file: TEX, baked: 'terrain colour layers lerped by _Mask in linear space' },
    shading: { shader: 'Horus/Terrain with 4 detail layers', color: '#ffffff', map: true, kind: 'lambert' } });
  b.textures = [...new Set([...(b.textures || []), TEX])];
  let n = 0;
  for (const nd of b.sceneGraph.nodes) if (nd.materials) nd.materials = nd.materials.map((x) => { if (x === NAME) n++; return x === NAME ? NEW : x; });
  // water: Unity "Warter" (builtin standard, flat #3f65bc) -> "Warter M2" drawn by src/runtime/water_shader.js (shading.kind 'water'); Map_1 has no such node
  const w = mj.materials.find((m) => m.name === 'Warter');
  const wf = path.join(OUTDIR, 'water_bank.json'); // bank map + params written by bake_water_map2.mjs
  const oldW = b.materials.find((m) => m.name === 'Warter M2' && m.water) || (fs.existsSync(wf) ? JSON.parse(fs.readFileSync(wf, 'utf8')) : null);
  b.materials = b.materials.filter((m) => m.name !== 'Warter M2');
  b.materials.push({ ...w, name: 'Warter M2', usedBy: null, shading: { ...w.shading, kind: 'water' }, ...(oldW && oldW.water ? { texture: oldW.texture, water: oldW.water } : {}) });
  if (oldW && oldW.water) b.textures = [...new Set([...b.textures, oldW.texture.file])];
  for (const nd of b.sceneGraph.nodes) if (nd.materials) nd.materials = nd.materials.map((x) => (x === 'Warter' ? 'Warter M2' : x));
  fs.writeFileSync(f, JSON.stringify(b));
  console.log('terrain: renamed', n, 'node materials ->', NEW, fs.statSync(path.join(ROOT, TEX)).size, 'bytes texture');
}

// Map_2 user default (docs/MAP2.md "User default"): applied LAST so the bundle step does not overwrite the user-tuned levelPatch/baseLevel.
if (ID === 'map2' && ['bundle', 'terrain', 'all'].includes(step)) {
  const { execFileSync } = await import('node:child_process');
  execFileSync(process.execPath, [path.join(HERE, 'map2_user_default.mjs')], { stdio: 'inherit' });
}
