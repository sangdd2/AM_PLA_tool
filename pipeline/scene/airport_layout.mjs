#!/usr/bin/env node
// data/airport_layout.json: gameplay layout of the Map4 airport (docs/SCENE.md) read from the Unity scene components
// (PAPlaneManager, PAPlaneRoadNetwork + PAWaypointCurve, PAPlaneParkingSlot, PABoardingGate, PAGateController,
// PAIntroCamera / PAOutroCamera, Bot_1 PAPlaneController + PAWaypointMover) and Map4AirportConfig.asset.
//   node pipeline/scene/airport_layout.mjs        (env UNITY_ROOT, default /home/sangdd/Game/Tho Moc; Unity read-only)
// Space: Unity world, left-handed, metres; quaternions [x,y,z,w]. Run after build_scene_graph.mjs (node ids are checked
// against data/scene_graph.json; `node` is null for transforms the graph does not keep, e.g. empty waypoints).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { buildProjectIndex } from './unity_yaml.mjs';
import { createState, expandScene } from './expand.mjs';
import { readFbxTree } from '../assets/fbx_parse.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const UNITY = process.env.UNITY_ROOT || '/home/sangdd/Game/Tho Moc';
const SCENE = process.env.SCENE || 'Assets/Scenes/Map4.unity';
const CONFIG = process.env.CONFIG || 'Assets/Script/Map4Flow/Map4AirportConfig.asset';
// map2+: SCENE=<scene> GRAPH=<scene_graph.json> OUT=<layout.json> (default = Map_01 files)
const OUT = process.env.OUT ? path.resolve(ROOT, process.env.OUT) : path.join(ROOT, 'data/airport_layout.json');

const index = buildProjectIndex(UNITY);
const S = createState(index, { fbx: { cacheDir: path.join(HERE, '.cache') } });
expandScene(S, path.join(UNITY, SCENE));
const N = S.nodes;
const graph = JSON.parse(fs.readFileSync(process.env.GRAPH ? path.resolve(ROOT, process.env.GRAPH) : path.join(ROOT, 'data/scene_graph.json'), 'utf8'));
const graphIds = new Set(graph.nodes.map((n) => n.id));

const r4 = (v) => Math.round(v * 1e4) / 1e4;
const num = (v, d = 0) => (v === undefined || v === null || v === '' ? d : Number(v));
const V = (v, d = 0) => new THREE.Vector3(num(v?.x, d), num(v?.y, d), num(v?.z, d));
const Q = (v) => { const q = new THREE.Quaternion(num(v?.x), num(v?.y), num(v?.z), num(v?.w, 1)); return q.lengthSq() > 0 ? q.normalize() : q.set(0, 0, 0, 1); };
const isT = (n) => n && (n.classId === 4 || n.classId === 224);
const tOfGo = new Map();
for (const [k, n] of N) if (isT(n) && n.goKey && !n.removed) tOfGo.set(n.goKey, k);
const memo = new Map();
function worldM(tk) {
  if (!tk) return new THREE.Matrix4();
  if (memo.has(tk)) return memo.get(tk);
  const n = N.get(tk), b = n.body;
  const m = new THREE.Matrix4().multiplyMatrices(worldM(n.parentKey), new THREE.Matrix4().compose(V(b.m_LocalPosition), Q(b.m_LocalRotation), V(b.m_LocalScale, 1)));
  memo.set(tk, m);
  return m;
}
const nameOfGo = (g) => String(N.get(g)?.body?.m_Name ?? '');
const goOf = (k) => { const n = N.get(k); return !n ? null : n.classId === 1 ? k : n.goKey || null; };
const pathOf = (g) => { const a = []; for (let t = tOfGo.get(g), d = 0; t && d < 100; d++) { const n = N.get(t); a.unshift(nameOfGo(n.goKey)); t = n.parentKey; } return a.join('/'); };
const activeInH = (g) => { for (let t = tOfGo.get(g), d = 0; t && d < 100; d++) { const n = N.get(t); if (num(N.get(n.goKey)?.body?.m_IsActive, 1) === 0) return false; t = n.parentKey; } return true; };
// graph node id rule of build_scene_graph.mjs (nodeId)
const nodeId = (k) => (/^#-?d+$/.test(k) ? k : '#h' + crypto.createHash('sha1').update(k).digest('hex').slice(0, 10));

/** {name, path, node, pos, rot, scale, active} for a ref ({$key}) to a GameObject or any component. */
function pose(ref) {
  if (!ref?.$key) return null;
  const g = goOf(ref.$key); if (!g) return null;
  const m = worldM(tOfGo.get(g));
  const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); m.decompose(p, q, s);
  const id = nodeId(g);
  return { name: nameOfGo(g), path: pathOf(g), node: graphIds.has(id) ? id : null, pos: p.toArray().map(r4), rot: q.toArray().map(r4), scale: s.toArray().map(r4), active: activeInH(g) };
}
const comps = (g) => (N.get(g)?.componentKeys || []).map((c) => N.get(c)).filter(Boolean);
const scriptOf = (c) => { const p = c.body?.m_Script?.$asset && index.guidToPath.get(c.body.m_Script.$asset); return p ? path.basename(p, '.cs') : null; };
const behaviours = (script) => [...N.values()].filter((n) => n.classId === 114 && !n.removed && scriptOf(n) === script && !pathOf(n.goKey).startsWith('Map_3'));
const one = (script) => { const b = behaviours(script); if (b.length !== 1) throw new Error(`${script}: expected 1, found ${b.length}`); return b[0]; };
const v3 = (v) => [num(v?.x), num(v?.y), num(v?.z)].map(r4);

// ---- config (ScriptableObject; int[] serialized as little-endian int32 hex) -------------------------------------
const cfgTxt = fs.readFileSync(path.join(UNITY, CONFIG), 'utf8');
const cfgNum = (k) => Number((new RegExp(`\\n  ${k}: ([^\\n]+)`).exec(cfgTxt) || [])[1]);
const cfgInts = (k) => { const h = (new RegExp(`\\n  ${k}: ([0-9a-f]*)`).exec(cfgTxt) || [])[1] || ''; const b = Buffer.from(h, 'hex'); return Array.from({ length: b.length / 4 }, (_, i) => b.readInt32LE(i * 4)); };
const config = { source: CONFIG, startingCash: cfgNum('startingCash'), rewardPerPlane: cfgNum('rewardPerPlane'), parkingSlotUnlockCosts: cfgInts('parkingSlotUnlockCosts'),
  gateUnlockCosts: cfgInts('gateUnlockCosts'), maxActivePlanes: cfgNum('maxActivePlanes'), planeSpawnInterval: cfgNum('planeSpawnInterval'), planeMoveSpeed: cfgNum('planeMoveSpeed'),
  planeTurnSpeed: cfgNum('planeTurnSpeed'), fuelWorkerMoveSpeed: cfgNum('fuelWorkerMoveSpeed'), moveTimeout: cfgNum('moveTimeout'),
  costRule: 'cost(index) = costs[min(index, costs.length-1)], 0 when empty (PAAirportConfig.PickCost)' };
const pick = (a, i) => (a.length ? a[Math.min(i, a.length - 1)] : 0);

// ---- road network: every waypoint once, routes by name ------------------------------------------------------------
const net = one('PAPlaneRoadNetwork').body;
const points = {};
const keyOfPoint = new Map();
function pointName(ref) {
  if (!ref?.$key) return null;
  const g = goOf(ref.$key);
  if (keyOfPoint.has(g)) return keyOfPoint.get(g);
  const p = pose(ref);
  // road waypoints keep their GameObject name; other points (slot 'Pos', gate transform) are '<parent>/<name>'
  const base = /Map4Flow\/RoadNetwork\//.test(p.path) ? p.name : p.path.split('/').slice(-2).join('/');
  let nm = base; for (let i = 2; points[nm]; i++) nm = `${base}#${i}`;
  const curve = comps(g).find((c) => scriptOf(c) === 'PAWaypointCurve');
  const e = { pos: p.pos, rot: p.rot, path: p.path };
  if (curve && num(curve.body.m_Enabled, 1) !== 0 && num(curve.body.useCurve, 1) !== 0) {
    const s = num(curve.body.curveStrength, 1);
    const m = worldM(tOfGo.get(g));
    // Transform.TransformVector: rotation + scale, no translation
    const lin = new THREE.Matrix3().setFromMatrix4(m);
    const w = (h) => new THREE.Vector3(...v3(h)).multiplyScalar(s).applyMatrix3(lin);
    const hin = w(curve.body.incomingHandle), hout = w(curve.body.outgoingHandle);
    e.curve = { strength: s, incomingHandle: v3(curve.body.incomingHandle), outgoingHandle: v3(curve.body.outgoingHandle),
      inControl: new THREE.Vector3(...p.pos).add(hin).toArray().map(r4), outControl: new THREE.Vector3(...p.pos).add(hout).toArray().map(r4) };
  }
  points[nm] = e; keyOfPoint.set(g, nm);
  return nm;
}
const names = (arr) => (arr || []).map(pointName).filter(Boolean);
const pm = one('PAPlaneManager').body;
const gc = one('PAGateController').body;
// Runtime index = position in PAPlaneManager.parkingSlots / PAGateController.gates (Initialize(i) overwrites the serialized
// slotIndex / gateIndex); unlock order and cost follow it. Slots outside the manager keep their serialized index.
const rtSlot = (g, ser) => { const i = (pm.parkingSlots || []).findIndex((r) => goOf(r?.$key) === g); return i >= 0 ? i : ser; };
const rtGate = (g, ser) => { const i = (gc.gates || []).findIndex((r) => goOf(r?.$key) === g); return i >= 0 ? i : ser; };
const slotsMb = behaviours('PAPlaneParkingSlot');
// LAYOUT_MANAGED_GATES=1 (Map_04/Map8): the scene keeps the old GasStation gates next to the PaintShop ones; only PAGateController.gates play
const gatesMb = behaviours('PABoardingGate').filter((mb) => !process.env.LAYOUT_MANAGED_GATES || (gc.gates || []).some((r) => goOf(r?.$key) === mb.goKey));
const slotIdxOf = (ref) => { const g = ref?.$key && goOf(ref.$key); const mb = slotsMb.find((s) => s.goKey === g); return mb ? rtSlot(mb.goKey, num(mb.body.slotIndex)) : null; };
const gateIdxOf = (ref) => { const g = ref?.$key && goOf(ref.$key); const mb = gatesMb.find((s) => s.goKey === g); return mb ? rtGate(mb.goKey, num(mb.body.gateIndex)) : null; };
const branch = (b, kind) => ({ [kind]: kind === 'slot' ? slotIdxOf(b.slot) : gateIdxOf(b.gate), junction: pointName(b.junction), points: names(b.points) });
const roadNetwork = {
  entryTrunk: names(net.entryTrunk), entryTrunkBoostPoint: pointName(net.entryTrunkBoostPoint), entryTrunkBoostMultiplier: num(net.entryTrunkBoostMultiplier, 2),
  slotEntryBranches: (net.slotEntryBranches || []).map((b) => branch(b, 'slot')),
  serviceTrunk: names(net.serviceTrunk), serviceTrunkBoostPoint: pointName(net.serviceTrunkBoostPoint), serviceTrunkBoostMultiplier: num(net.serviceTrunkBoostMultiplier, 2),
  slotJoinBranches: (net.slotJoinBranches || []).map((b) => branch(b, 'slot')),
  gateBranches: (net.gateBranches || []).map((b) => branch(b, 'gate')),
  gateExitBranches: (net.gateExitBranches || []).map((b) => branch(b, 'gate')),
  exitPoint: pointName(net.exitPoint),
};

// ---- parking slots / gates ----------------------------------------------------------------------------------------
const btn = (ref) => { const p = pose(ref); return p && { name: p.name, path: p.path, pos: p.pos, active: p.active }; };
const parkingSlots = slotsMb.map((mb) => {
  const b = mb.body, i = rtSlot(mb.goKey, num(b.slotIndex)), p = pose({ $key: mb.goKey });
  return { index: i, name: p.name, node: p.node, pos: p.pos, rot: p.rot, managed: (pm.parkingSlots || []).some((r) => goOf(r?.$key) === mb.goKey), unlockedByDefault: num(b.unlockedByDefault, 1) === 1, unlockCost: pick(config.parkingSlotUnlockCosts, i),
    parkingPoint: pointName(b.parkingPoint) || null, parkingPose: pose(b.parkingPoint) && (({ pos, rot }) => ({ pos, rot }))(pose(b.parkingPoint)),
    lockedVisual: pose(b.lockedVisual)?.node ?? null, unlockedVisual: pose(b.unlockedVisual)?.node ?? null,
    lockedVisualPath: pose(b.lockedVisual)?.path ?? null, unlockedVisualPath: pose(b.unlockedVisual)?.path ?? null,
    unlockButton: btn(b.unlockSlotButton), showUnlockButton: btn(b.showUnlockButton), unlockVfx: pose(b.unlockVfx)?.path ?? null };
}).sort((a, b) => a.index - b.index);
// PaintShop (docs/MAP4.md): Scissor_Up clip rise read from the FBX (cm, Lcl Translation Y of the highest-ending node, frame 0 -> last key)
let liftClipCache;
function liftClip() {
  if (liftClipCache) return liftClipCache;
  const t = readFbxTree(path.join(UNITY, 'Assets/_Game/Animations/MC_Worker/Scissor_Up.fbx'));
  const objs = t.top.find((n) => n.name === 'Objects'), conns = t.top.find((n) => n.name === 'Connections');
  const byId = new Map(objs.children.map((o) => [String(o.props[0]), o])), C = conns.children.map((c) => c.props.map(String));
  let best = null;
  for (const cn of objs.children.filter((o) => o.name === 'AnimationCurveNode')) {
    const id = String(cn.props[0]), tg = C.find((c) => c[0] === 'OP' && c[1] === id);
    const model = tg && byId.get(tg[2]);
    if (!model || tg[3] !== 'Lcl Translation') continue;
    const cy = C.filter((c) => c[0] === 'OP' && c[2] === id).find((c) => c[3] === 'd|Y'), cv = cy && byId.get(cy[1]);
    const v = cv?.children.find((c) => c.name === 'KeyValueFloat')?.props[0], times = cv?.children.find((c) => c.name === 'KeyTime')?.props[0];
    if (!v || v.length < 2 || (best && v[v.length - 1] <= best.end)) continue;
    const bind = model.children.find((c) => c.name === 'Properties70')?.children.find((p) => p.name === 'P' && p.props[0] === 'Lcl Translation')?.props[5];
    best = { node: String(model.props[1]).split('\0')[0], start: v[0], end: v[v.length - 1], bind, duration: Number(times[times.length - 1] - times[0]) / 46186158000 };
  }
  if (!best) throw new Error('Scissor_Up clip: no Lcl Translation Y curve');
  return (liftClipCache = best);
}
const matName = (r) => (/m_Name:\s*(.*)/.exec(fs.readFileSync(path.join(UNITY, r.path), 'utf8')) || [])[1]?.trim();
function paintOf(b, gateKey) {
  const lift = b.scissorLift?.$key && pose(b.scissorLift);
  if (!lift) return null;
  const c = liftClip(), k = 0.01 * lift.scale[1]; // FBX centimetres -> world metres (Scissor_Up.fbx unit scale 0.01)
  const sets = (b.paintByPlane || []).map((s) => (s.materials || []).filter((m) => m?.path));
  return { liftNode: lift.node, liftPos: lift.pos, liftRise: r4((c.end - c.start) * k), liftRiseFromGlbBind: r4((c.end - c.bind) * k), liftDuration: r4(c.duration), liftTopNode: c.node,
    // VFX_Smoke_* are particle-only GameObjects, which the scene graph does not keep -> smokeNodes is [] unless one is a graph node; smoke always carries world pos
    smokeNodes: (b.paintVfx || []).map((r) => pose(r)?.node).filter(Boolean),
    smoke: (b.paintVfx || []).map((r) => pose(r)).filter(Boolean).map((p) => ({ name: p.name, path: p.path, pos: p.pos, scale: p.scale })),
    materials: sets.map((s) => s.map(matName)), materialPaths: sets.map((s) => s.map((m) => m.path)), paintDuration: num(gc.refuelDuration, 3) };
}
const gates = gatesMb.map((mb) => {
  const b = mb.body, i = rtGate(mb.goKey, num(b.gateIndex)), p = pose({ $key: mb.goKey });
  const w = pose(b.fuelWorker);
  return { index: i, serializedGateIndex: num(b.gateIndex), name: p.name, path: p.path, pos: p.pos, rot: p.rot, unlockedByDefault: num(b.unlockedByDefault, 1) === 1, unlockCost: pick(config.gateUnlockCosts, i),
    // PABoardingGate fallbacks: ServicePoint = servicePoint ?? gate transform; FuelPoint = fuelPoint ?? ServicePoint; FuelWorkerIdle = fuelWorkerIdle ?? FuelPoint
    servicePoint: pointName(b.servicePoint?.$key ? b.servicePoint : { $key: mb.goKey }), serviceIsGateTransform: !b.servicePoint?.$key,
    fuelPoint: b.fuelPoint?.$key ? pointName(b.fuelPoint) : pointName(b.servicePoint?.$key ? b.servicePoint : { $key: mb.goKey }), fuelPointIsServicePoint: !b.fuelPoint?.$key,
    fuelWorker: w && { node: w.node, path: w.path, pos: w.pos, rot: w.rot, model: 'worker', clips: ['Idle', 'Walking', 'Refueling', 'Painting'] },
    fuelWorkerStation: pose(b.fuelWorkerStation) && { name: pose(b.fuelWorkerStation).name, pos: pose(b.fuelWorkerStation).pos, rot: pose(b.fuelWorkerStation).rot },
    fuelWorkerIdle: pose(b.fuelWorkerIdle) && { name: pose(b.fuelWorkerIdle).name, pos: pose(b.fuelWorkerIdle).pos, rot: pose(b.fuelWorkerIdle).rot },
    fuelHose: pose(b.fuelHose)?.path ?? null,
    ...(b.scissorLift?.$key ? { paint: paintOf(b, mb.goKey) } : {}),
    lockedVisual: pose(b.lockedVisual)?.node ?? null, unlockedVisual: pose(b.unlockedVisual)?.node ?? null,
    lockedVisualPath: pose(b.lockedVisual)?.path ?? null, unlockedVisualPath: pose(b.unlockedVisual)?.path ?? null,
    unlockButton: btn(b.unlockButton), showUnlockButton: btn(b.showUnlockButton), unlockVfx: pose(b.unlockVfx)?.path ?? null };
}).sort((a, b) => a.index - b.index);

// ---- planes ------------------------------------------------------------------------------------------------------
const planeMb = behaviours('PAPlaneController')[0];
const moverMb = planeMb && comps(planeMb.goKey).find((c) => scriptOf(c) === 'PAWaypointMover');
const tmpl = planeMb && pose({ $key: planeMb.goKey });
const planes = {
  prefab: pm.planePrefabs?.map((r) => r?.path).filter(Boolean),
  template: tmpl && { node: tmpl.node, path: tmpl.path, pos: tmpl.pos, rot: tmpl.rot, model: 'plane_01', note: 'Bot_1 instance (inactive) = planePrefabs[0]; clone it per plane' },
  initialPoolSize: num(pm.initialPoolSize, 4),
  spawnPoint: pointName(pm.spawnPoint), finalExitPoint: pointName(pm.finalExitPoint), emojiStopPoint: pointName(pm.emojiStopPoint), emojiPauseDuration: num(pm.emojiPauseDuration, 1),
  parkingSlotOrder: (pm.parkingSlots || []).map(slotIdxOf),
  controller: planeMb && { serviceAlignmentSpeed: num(planeMb.body.serviceAlignmentSpeed, 360), reverseOutOfSlot: num(planeMb.body.reverseOutOfSlot, 1) === 1 },
  mover: moverMb && { moveSpeed: num(moverMb.body.moveSpeed, 5), turnSpeed: num(moverMb.body.turnSpeed, 540), lockYRotationOnly: num(moverMb.body.lockYRotationOnly, 1) === 1,
    rotationResponsiveness: num(moverMb.body.rotationResponsiveness, 14), note: 'PAPlaneController uses config.planeMoveSpeed/planeTurnSpeed at runtime' },
};

// ---- routes (PAPlaneRoadNetwork.GetRouteToSlot / GetRouteSlotToGate / GetRouteGateToExit, as point-name lists) ----
const trunk = (t, a, b) => { const out = []; const st = b >= a ? 1 : -1; for (let i = a; ; i += st) { out.push(t[i]); if (i === b) break; } return out; };
const R = roadNetwork, routes = { toSlot: {}, slotToGate: {}, gateToExit: {}, bypass: R.entryTrunk };
for (const b of R.slotEntryBranches) routes.toSlot[b.slot] = [...trunk(R.entryTrunk, 0, R.entryTrunk.indexOf(b.junction)), ...b.points];
for (const j of R.slotJoinBranches) for (const g of R.gateBranches) {
  const slot = parkingSlots.find((s) => s.index === j.slot);
  routes.slotToGate[`${j.slot}>${g.gate}`] = [slot?.parkingPoint, ...j.points, ...trunk(R.serviceTrunk, R.serviceTrunk.indexOf(j.junction), R.serviceTrunk.indexOf(g.junction)), ...g.points].filter(Boolean);
}
for (const b of R.gateExitBranches) routes.gateToExit[b.gate] = [...b.points, ...trunk(R.serviceTrunk, R.serviceTrunk.indexOf(b.junction), R.serviceTrunk.length - 1)];
routes.terminals = { toSlot: 'slot.parkingPoint', slotToGate: 'gate.servicePoint', gateToExit: 'roadNetwork.exitPoint (else planes.finalExitPoint)', bypass: 'stop at planes.emojiStopPoint, end at the entry trunk last point (planes.finalExitPoint only when the trunk is empty)' };

// ---- cameras -----------------------------------------------------------------------------------------------------
const cam = graph.environment.camera;
const intro = one('PAIntroCamera').body, outro = one('PAOutroCamera').body;
const camPose = (ref) => { const p = pose(ref); return p && { name: p.name, pos: p.pos, rot: p.rot }; };
const objRef = (ref) => { const p = pose(ref); return p && { name: p.name, path: p.path, node: p.node, active: p.active }; };
const camera = {
  note: 'Unity perspective camera, vertical FOV in degrees; the same pose/FOV serves portrait and landscape (Unity keeps vertical FOV; no aspect script in Map4)',
  start: { pos: cam.world.pos, rot: cam.world.rot, fov: num(intro.introFOV, 11), sceneFov: cam.fov, near: cam.near, far: cam.far },
  gameplay: { ...camPose(intro.gameplayPoint), fov: num(intro.gameplayFOV, 37) },
  intro: { introTime: num(intro.introTime, 3), moveBackTime: num(intro.moveBackTime, 1), introFOV: num(intro.introFOV, 11), followsFirstEnteringPlane: true, followReference: camPose(intro.followReference) },
  outro: { point: camPose(outro.outroPoint), fov: num(outro.outroFOV, 15), moveDuration: num(outro.moveDuration, 1), holdDuration: num(outro.holdDuration, 1),
    // PAOutroCamera reveal lists: GameObjects hidden when the camera arrives / shown then / hidden for the whole outro (HUD, tutorial)
    hideOnReveal: objRef(outro.hideOnReveal), showOnReveal: objRef(outro.showOnReveal), hideDuringOutro: (outro.hideDuringOutro || []).map(objRef).filter(Boolean) },
  portrait: { pos: null, rot: null, fov: num(intro.gameplayFOV, 37), note: 'use gameplay pose; vertical FOV' },
  landscape: { pos: null, rot: null, fov: num(intro.gameplayFOV, 37), note: 'use gameplay pose; vertical FOV' },
};
camera.portrait.pos = camera.landscape.pos = camera.gameplay.pos;
camera.portrait.rot = camera.landscape.rot = camera.gameplay.rot;

// ---- money / economy markers ---------------------------------------------------------------------------------------
const money = {
  startingCash: config.startingCash, rewardPerPlane: config.rewardPerPlane,
  note: 'Money is collected by tapping the plane after refuel (PAPlaneController Collected -> PAEconomyController.AddReward); cash fly is UI (MoneyFlyAnimation / PAMoneyWalletUI). World anchors: the plane (Bot_1/Canvas Done icon) and each gate VFX_Cash_Splash.',
};

// ---- SIM contract (docs/SIM.md "Layout schema thomoc.airport_layout/1"): points [x,y,z], yaw deg (0 = +z, 90 = +x),
// branch junction = index into the named trunk. Name lists + curve handles ride along as extra keys (sim ignores them).
const P = (n) => points[n].pos;
const yawOf = (rot) => { const f = new THREE.Vector3(0, 0, 1).applyQuaternion(new THREE.Quaternion(...rot)); return r4(Math.atan2(f.x, f.z) * 180 / Math.PI); };
const br = (b, trunk) => ({ junction: trunk.indexOf(b.junction), points: b.points.map(P), junctionName: b.junction, pointNames: b.points });
const slotOrder = planes.parkingSlotOrder, gateOrder = (gc.gates || []).map(gateIdxOf);
const simSlots = slotOrder.map((i) => {
  const d = parkingSlots.find((s) => s.index === i);
  const eb = R.slotEntryBranches.find((b) => b.slot === i), jb = R.slotJoinBranches.find((b) => b.slot === i);
  const { pos: slotPos, rot: slotRot, ...rest } = d;
  return { id: `slot${i}`, name: d.name, pos: d.parkingPose.pos, yaw: yawOf(d.parkingPose.rot), entry: eb && br(eb, R.entryTrunk), join: jb && br(jb, R.serviceTrunk), reverseOut: planes.controller?.reverseOutOfSlot !== false, ...rest, slotPos, slotRot };
});
const simGates = gateOrder.map((i) => {
  const d = gates.find((g) => g.index === i);
  const gb = R.gateBranches.find((b) => b.gate === i), xb = R.gateExitBranches.find((b) => b.gate === i);
  const sp = points[d.servicePoint];
  const { pos: gatePos, rot: gateRot, fuelPoint, ...rest } = d;
  return { id: `gate${i}`, name: d.name, pos: sp.pos, yaw: yawOf(sp.rot), fuelPoint: d.fuelPointIsServicePoint ? null : P(fuelPoint),
    station: d.fuelWorkerStation?.pos ?? null, idle: d.fuelWorkerIdle?.pos ?? sp.pos, hasWorker: !!d.fuelWorker,
    branch: gb && br(gb, R.serviceTrunk), exitBranch: xb && br(xb, R.serviceTrunk), ...rest, fuelPointName: fuelPoint, gatePos, gateRot };
});
// Bezier-sampled polylines of every route (PAWaypointCurve.TryGetControls + Evaluate, 48 samples per curved leg;
// straight legs = 2 points). Leg A->B: c1 = A.outControl (else lerp 1/3), c2 = B.inControl (else lerp 2/3), whatever the
// travel direction. The terminal (parking / service / exit point) is appended like MoveAlongWithTerminalPoint.
function sample(names) {
  const out = [P(names[0])];
  for (let i = 1; i < names.length; i++) {
    const a = points[names[i - 1]], b = points[names[i]];
    if (!a.curve && !b.curve) { out.push(b.pos); continue; }
    const A = new THREE.Vector3(...a.pos), B = new THREE.Vector3(...b.pos);
    const c1 = a.curve ? new THREE.Vector3(...a.curve.outControl) : A.clone().lerp(B, 1 / 3), c2 = b.curve ? new THREE.Vector3(...b.curve.inControl) : A.clone().lerp(B, 2 / 3);
    for (let k = 1; k <= 48; k++) { const t = k / 48, u = 1 - t; out.push(A.clone().multiplyScalar(u * u * u).addScaledVector(c1, 3 * u * u * t).addScaledVector(c2, 3 * u * t * t).addScaledVector(B, t * t * t).toArray().map(r4)); }
  }
  return out;
}
const slotName = (i) => parkingSlots.find((s) => s.index === i).parkingPoint;
const gateName = (i) => gates.find((g) => g.index === i).servicePoint;
const routesSampled = { toSlot: {}, slotToGate: {}, gateToExit: {} };
for (const [k, v] of Object.entries(routes.toSlot)) routesSampled.toSlot[k] = sample([...v, slotName(+k)]);
for (const [k, v] of Object.entries(routes.slotToGate)) routesSampled.slotToGate[k] = sample([...v, gateName(+k.split('>')[1])]);
for (const [k, v] of Object.entries(routes.gateToExit)) routesSampled.gateToExit[k] = sample([gateName(+k), ...v, R.exitPoint]);
routesSampled.bypass = sample(R.entryTrunk); // ends at the trunk's last point (PAPlaneManager.BypassExitPoint), no leg back to finalExitPoint (SIM R4)

const layout = {
  schema: 'thomoc.airport_layout/1', generated: 'pipeline/scene/airport_layout.mjs', source: SCENE,
  space: 'Unity world (left-handed, metres, y up); quaternions [x,y,z,w]; yaw deg 0 = +z, 90 = +x; three = (x, y, -z), q = (-x, -y, z, w)',
  // sim contract
  entryTrunk: R.entryTrunk.map(P), spawnYaw: yawOf(points[R.entryTrunk[0]].rot), entryBoostIndex: R.entryTrunk.indexOf(R.entryTrunkBoostPoint),
  emojiStopIndex: R.entryTrunk.indexOf(planes.emojiStopPoint), finalExit: P(planes.finalExitPoint),
  serviceTrunk: R.serviceTrunk.map(P), serviceBoostIndex: R.serviceTrunk.indexOf(R.serviceTrunkBoostPoint), exit: P(R.exitPoint),
  slots: simSlots, gates: simGates,
  // extras
  entryTrunkNames: R.entryTrunk, serviceTrunkNames: R.serviceTrunk,
  config, camera, planes, gateController: { refuelDuration: num(gc.refuelDuration, 3), gateOrder },
  extraParkingSlots: parkingSlots.filter((s) => !slotOrder.includes(s.index)).map((s) => ({ index: s.index, name: s.name, node: s.node, pos: s.pos, rot: s.rot, note: 'not in PAPlaneManager.parkingSlots (never used by gameplay)' })),
  roadNetwork, points, routes, routesSampled, money,
};
// self-check: every route / branch name resolves to a point; slot and gate indices are unique and dense
const allNames = [...Object.values(routes.toSlot), ...Object.values(routes.slotToGate), ...Object.values(routes.gateToExit), R.entryTrunk, R.serviceTrunk].flat();
const missing = allNames.filter((n) => !points[n]);
const dense = (a) => a.map((x) => x.index).sort((x, y) => x - y).every((v, i) => v === i);
if (missing.length || !dense(parkingSlots) || !dense(gates)) { console.error('layout check failed', { missing, slots: parkingSlots.map((s) => s.index), gates: gates.map((g) => g.index) }); process.exit(1); }
fs.writeFileSync(OUT, JSON.stringify(layout, null, 1));
if (layout.entryTrunk.some((p) => !p) || simSlots.some((x) => !x.entry || !x.join) || simGates.some((x) => !x.branch || !x.exitBranch)) { console.error('sim contract incomplete'); process.exit(1); }
console.log(`airport_layout.json ${fs.statSync(OUT).size} bytes: ${parkingSlots.length} slots (${parkingSlots.filter((s) => s.unlockedByDefault).length} unlocked), ${gates.length} gates, ${Object.keys(points).length} points, routes toSlot ${Object.keys(routes.toSlot).length} slotToGate ${Object.keys(routes.slotToGate).length} gateToExit ${Object.keys(routes.gateToExit).length}`);
