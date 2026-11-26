import { englishHudStrings } from '../../ui/strings.js';
import { normalizeTaskBar } from '../../shared/level.js';
// 'Airport' gameplay (Map4.unity port): level defaults, fallback layout, normalise, editor field table. Pure: no DOM, no THREE.
// Level = { gameplay:'airport', schema, name, params, layout, tutorial }. params = every tunable (docs/ECONOMY.md lists the source
// of each default); layout = positions/routes (docs/SIM.md §Layout schema; the SCENE agent writes data/airport_layout.json).
export const AIRPORT_SCHEMA = 'thomoc.airport/1';
export const LAYOUT_SCHEMA = 'thomoc.airport_layout/1';
// The real Map4 layout (SCENE agent, pipeline/scene/airport_layout.mjs): the default for every level without its own layout.
import SCENE_LAYOUT from '../../../data/airport_layout.json' with { type: 'json' };
export const AIRPORT_LAYOUT = SCENE_LAYOUT;

// Defaults = Map4AirportConfig.asset + Map4.unity serialized values (asset/scene beat C# defaults). docs/ECONOMY.md cites each one.
export const DEFAULT_PARAMS = {
  startingCash: 0,                  // Map4AirportConfig.asset:15
  rewardPerPlane: 600,              // Map4AirportConfig.asset:16 (C# default 60)
  slotUnlockCosts: [0, 15, 150, 300], // Map4AirportConfig.asset:17 (hex int32 LE)
  gateUnlockCosts: [0, 15, 200, 250], // Map4AirportConfig.asset:18
  slotUnlockedByDefault: [true, false, false, false], // ParkingSlot.prefab:192 + Map4.unity PrefabInstance overrides (slots 1-3 = 0)
  gateUnlockedByDefault: [false, false, false, false], // Map4.unity PABoardingGate blocks: unlockedByDefault: 0 on all 4
  maxActivePlanes: 4,               // asset:19
  planeSpawnInterval: 1.5,          // asset:20
  spawnRetry: 0.25,                 // PAPlaneManager.cs:180
  dispatchSpawnCap: 0.35,           // PAPlaneManager.cs:134
  planeMoveSpeed: 30,               // asset:21
  planeTurnSpeed: 360,              // asset:22 (visual turn only)
  serviceAlignSpeed: 360,           // PAPlaneController.cs:13 serviceAlignmentSpeed (prefab default)
  entryBoost: 2,                    // Map4.unity PAPlaneRoadNetwork entryTrunkBoostMultiplier
  entryBoostMul: 6,                 // studio: launch boost spawn -> parking junction (x planeMoveSpeed at the SpawnPoint; 1 = off)
  entryBoostDecay: 0.5,               // studio: ease-out power of that boost: mult = 1 + (mul-1)*(1-u)^decay, u = distance share (1 linear, <1 holds longer)
  serviceBoost: 2,                  // Map4.unity serviceTrunkBoostMultiplier (its point is on no route: never applies)
  fuelWorkerMoveSpeed: 8,           // asset:23
  refuelDuration: 3,                // Map4.unity PAGateController refuelDuration
  moveTimeout: 15,                  // asset:24
  emojiPauseDuration: 1,            // Map4.unity PAPlaneManager emojiPauseDuration
  introTime: 3,                     // Map4.unity PAIntroCamera introTime
  introMoveBack: 1,                 // PAIntroCamera moveBackTime
  outroMove: 1,                     // Map4.unity PAOutroCamera moveDuration
  outroHold: 1,                     // PAOutroCamera holdDuration
  timeLimit: 0,                     // s; 0 = off. Unity has PAEndReason.Timeout but nothing raises it (studio-only knob)
  spawnClearDistance: 0,            // studio: 0 = Unity (HasPlaneOnSpawnRoad: any Entering/bypass/emoji plane blocks the next spawn); > 0 = only those within this many m of the SpawnPoint block
  planeSpacing: 14,                 // studio: min following distance (m) between moving planes on slot->gate / gate->exit legs (0 = off, Unity has none); plane_01 is 14.4 m long
  poolSize: 4,                      // Map4.unity PAPlaneManager initialPoolSize (pool max 8, PAPlaneManager.cs:10)
};

// Fallback layout: hand copy of Map4.unity (world coords, Unity frame: metres, left-handed, yaw deg 0 = +z, 90 = +x), straight
// legs, no routesSampled. Only for tests that run without data/ (pass it as level.layout). RoadNetwork root is at the origin, so the waypoint locals are world.
export const FALLBACK_LAYOUT = {
  schema: LAYOUT_SCHEMA,
  source: 'fallback (hand copy of Map4.unity, sim agent)',
  entryTrunk: [ // PAPlaneRoadNetwork.entryTrunk: SpawnPoint, LaneEntry_EmojiStop, Lane_0..Lane_5
    [55.6, 0, 67.6], [4.86, 0.5, 66.64], [-11, 0.5, 54.2], [-24.4, 0.5, 38.8], [-94.9, 0.5, 38.8], [-109.4, 0.5, 54.5], [-154, 0.5, 64.9], [-282.2, 98.5, 64.9],
  ],
  spawnYaw: 0,
  entryBoostIndex: 5,  // Lane_3
  emojiStopIndex: 1,   // LaneEntry_EmojiStop
  finalExit: [-23.3, 0.5, 159.55], // BypassExit (only used when entryTrunk is empty)
  serviceTrunk: [ // Service_Centre, Service_PosOut, Service_PosOut 1..3
    [-19.78, 0.5, 111.38], [-70.2, 0, 123], [-96.4, 0, 122.7], [-120.6, 0, 94.3], [-158.7, 0, 94.3],
  ],
  serviceBoostIndex: -1, // serviceTrunkBoostPoint = Gate_2_Service, which is not on any route
  exit: [-282.2, 98.5, 95.3], // Service_Exit
  slots: [0, 1, 2, 3].map((i) => ({
    id: `slot${i}`, name: i ? `ParkingSlot (${i})` : 'ParkingSlot',
    pos: [-35.3, 0.5, [99.1, 86.6, 73.4, 60.7][i]], yaw: -90, // ParkingPoint child yaw -90 (ParkingSlot.prefab:877)
    entry: { junction: 1, points: [] },
    join: { junction: 0, points: [[[-19.44, 0.5, 87.58], [-19.16, 0.5, 75.01], [-18.9, 0.5, 62.5], [-19.1, 0.5, 50.3]][i]] },
  })),
  gates: [ // PAGateController.gates order; servicePoint/fuelPoint empty -> the gate transform (positions = data/airport_layout.json)
    { id: 'gate0', name: 'Slot (2)', pos: [-28.8067, 0.4799, 171.6629], yaw: -90, station: [-23.9067, 0.4799, 166.7629], idle: [-31.9367, 0.4799, 168.1629], branch: { junction: 0, points: [[-46.1, 0.5, 146.4]] }, exitBranch: { junction: 1, points: [[-45.9, 0.5, 179.1]] } },
    { id: 'gate1', name: 'Slot (3)', pos: [-28.8067, 0.4799, 153.0454], yaw: -90, station: [-23.5767, 0.4799, 148.1154], idle: [-31.9367, 0.4799, 149.5454], branch: { junction: 0, points: [[-46.2, 0.5, 134.7]] }, exitBranch: { junction: 1, points: [[-46.4, 0.5, 159.4]] } },
    { id: 'gate2', name: 'Slot', pos: [-66.5067, 0.48, 171.6629], yaw: 90, station: [-73.1967, 0.48, 176.5929], idle: [-63.3767, 0.48, 175.1629], branch: { junction: 0, points: [[-46.1, 0.5, 146.4]] }, exitBranch: { junction: 1, points: [[-45.9, 0.5, 179.1]] } },
    { id: 'gate3', name: 'Slot (1)', pos: [-66.5067, 0.4799, 153.7629], yaw: 90, station: [-73.7267, 0.4799, 158.6929], idle: [-63.3767, 0.4799, 157.2629], branch: { junction: 0, points: [[-46.2, 0.5, 134.7]] }, exitBranch: { junction: 1, points: [[-46.4, 0.5, 159.4]] } },
  ],
};

const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
const clone = (x) => JSON.parse(JSON.stringify(x));
export const isPt = (p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);

export function defaultAirportLevel() {
  return { gameplay: 'airport', schema: AIRPORT_SCHEMA, name: 'Map_1', params: clone(DEFAULT_PARAMS), layout: clone(AIRPORT_LAYOUT), tutorial: { enabled: true } };
}

// A layout the sim can run: trunks of points, at least one slot and one gate with a position. Anything else -> fallback.
export const layoutUsable = (lo) => isObj(lo) && Array.isArray(lo.slots) && lo.slots.length > 0 && Array.isArray(lo.gates) && lo.gates.length > 0
  && lo.slots.every((s) => isPt(s?.pos)) && lo.gates.every((g) => isPt(g?.pos)) && Array.isArray(lo.serviceTrunk) && Array.isArray(lo.entryTrunk);

// normalizeAirportLevel(level) -> a new full level (defaults filled, unknown keys kept). Never mutates the input.
export function normalizeAirportLevel(input) {
  const src = isObj(input) ? clone(input) : {};
  const params = { ...clone(DEFAULT_PARAMS) };
  if (isObj(src.params)) for (const [k, v] of Object.entries(src.params)) if (v !== undefined && v !== null) params[k] = v;
  let layout = layoutUsable(src.layout) ? src.layout : AIRPORT_LAYOUT; // shared, read-only: the sim never mutates a layout
  // slot.reverseOut (boolean; missing = true). Old flag layout.controller.reverseOutOfSlot === false -> false for slots without the field.
  const oldOff = layout.controller?.reverseOutOfSlot === false;
  if (layout.slots.some((s) => ('reverseOut' in s && typeof s.reverseOut !== 'boolean') || (oldOff && !('reverseOut' in s)))) {
    layout = { ...layout, slots: layout.slots.map((s) => ('reverseOut' in s ? { ...s, reverseOut: !!s.reverseOut } : oldOff ? { ...s, reverseOut: false } : s)) };
  }
  const ui = { ...src.ui, lang: 'en', strings: englishHudStrings(src.ui?.strings) };
  if (src.config?.ad?.ctaText === 'Chơi ngay') src.config.ad.ctaText = 'Play now';
  const view = src.view || {};
  const camera = view.camera || {};
  const gameplay = { pos: [-250, 323, -110], rot: [50, 45, 0], fov: 40, orthographicSize: 150, ...camera.gameplay, orthographic: true };
  const [x, , z] = gameplay.pos;
  const drag = { minX: x - 60, maxX: x + 60, minY: z - 60, maxY: z + 60, ...camera.drag };
  if ('taskBar' in src) src.taskBar = normalizeTaskBar(src.taskBar); // old projects: no key = no task bar; a present key is filled with defaults
  return { ...src, ui, view: { ...view, camera: { ...camera, gameplay, drag } }, gameplay: 'airport', schema: AIRPORT_SCHEMA, name: src.name || 'Map_1', params, layout, tutorial: { enabled: true, ...(isObj(src.tutorial) ? src.tutorial : {}) } };
}
export const serializeAirportLevel = (level) => JSON.stringify(normalizeAirportLevel(level), null, 2);
export const parseAirportLevel = (text) => normalizeAirportLevel(JSON.parse(text));

// Cost of the i-th slot/gate: missing entries use the last one, empty list = 0 (PAAirportConfig.PickCost).
export const pickCost = (costs, i) => (!Array.isArray(costs) || !costs.length || i < 0 ? 0 : Math.max(0, costs[Math.min(i, costs.length - 1)] | 0));

// ---- routes (PAPlaneRoadNetwork): {pts:[[x,y,z]...], boostFrom, firstLeg}. boostFrom = index in pts of the boost point (speed x mult
// once past it) or -1; firstLeg = index in pts of the end of the first leg (the slot reverse-out lasts until there).
// With layout.routesSampled (PAWaypointCurve beziers sampled 48 per curved leg, as PAWaypointMover does) the sampled polyline is
// used; the straight waypoint list only locates the boost point and the first leg in it.
const near = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 2e-3;
const trunkSlice = (trunk, from, to) => { const out = []; if (!(from >= 0 && to >= 0 && from < trunk.length && to < trunk.length)) return null; const st = to >= from ? 1 : -1; for (let i = from; ; i += st) { out.push(trunk[i]); if (i === to) break; } return out; };
function routeOf(pts, boostPt, sampled) {
  const use = Array.isArray(sampled) && sampled.length >= 2 && sampled.every(isPt) && near(sampled[sampled.length - 1], pts[pts.length - 1]) ? sampled : pts;
  const find = (p, from = 0) => (p ? use.findIndex((q, k) => k >= from && near(q, p)) : -1);
  const firstLeg = pts.length > 1 ? find(pts[1], 1) : -1;
  return { pts: use, boostFrom: find(boostPt), firstLeg: firstLeg >= 0 ? firstLeg : 1, sampled: use !== pts };
}
const RS = (lo) => lo.routesSampled || {};
export function routeToSlot(lo, slot, si = lo.slots.indexOf(slot)) {
  const t = trunkSlice(lo.entryTrunk, 0, slot.entry?.junction ?? -1);
  if (!t) return null;
  const r = routeOf([...t, ...(slot.entry.points || []), slot.pos], lo.entryTrunk[lo.entryBoostIndex], RS(lo).toSlot?.[si]);
  // launch segment: SpawnPoint -> the trunk point where the plane turns into the parking area (junction, or entryBoostIndex if earlier)
  const e = lo.entryBoostIndex >= 0 ? Math.min(lo.entryBoostIndex, slot.entry.junction) : slot.entry.junction;
  const k = r.pts.findIndex((q) => near(q, lo.entryTrunk[e]));
  return { ...r, launchTo: e > 0 ? k : -1 };
}
export function routeSlotToGate(lo, slot, gate, si = lo.slots.indexOf(slot), gi = lo.gates.indexOf(gate)) {
  const t = trunkSlice(lo.serviceTrunk, slot.join?.junction ?? -1, gate.branch?.junction ?? -1);
  if (!t) return null;
  return routeOf([slot.pos, ...(slot.join.points || []), ...t, ...(gate.branch.points || []), gate.pos], lo.serviceTrunk[lo.serviceBoostIndex], RS(lo).slotToGate?.[`${si}>${gi}`]);
}
export function routeGateToExit(lo, gate, gi = lo.gates.indexOf(gate)) {
  const t = trunkSlice(lo.serviceTrunk, gate.exitBranch?.junction ?? -1, lo.serviceTrunk.length - 1);
  const pts = t ? [gate.pos, ...(gate.exitBranch.points || []), ...t] : [gate.pos];
  if (isPt(lo.exit)) pts.push(lo.exit);
  return pts.length > 1 ? routeOf(pts, lo.serviceTrunk[lo.serviceBoostIndex], RS(lo).gateToExit?.[gi]) : null;
}
// Bypass when no slot is free: the whole entry trunk, stop at emojiStopIndex, end at the trunk's last point (PAPlaneManager.BypassExitPoint;
// finalExitPoint only when there is no trunk). A sampled bypass that runs on past the trunk end is cut there (SCENE R4).
export function bypassRoute(lo) {
  const tr = lo.entryTrunk;
  if (!tr.length) return isPt(lo.finalExit) ? { pts: [lo.finalExit], boostFrom: -1, stop: -1 } : { pts: [], boostFrom: -1, stop: -1 };
  let sm = RS(lo).bypass;
  if (Array.isArray(sm)) { const k = sm.findIndex((q) => isPt(q) && near(q, tr[tr.length - 1])); sm = k > 0 ? sm.slice(0, k + 1) : null; }
  const r = routeOf([...tr], tr[lo.entryBoostIndex], sm);
  const stopPt = tr[lo.emojiStopIndex ?? -1];
  return { ...r, stop: stopPt ? r.pts.findIndex((q) => near(q, stopPt)) : -1 };
}
export const yawOfQuat = (q) => (Array.isArray(q) && q.length === 4 ? (Math.atan2(2 * (q[3] * q[1] + q[0] * q[2]), 1 - 2 * (q[1] * q[1] + q[0] * q[0])) * 180) / Math.PI : null);

// ---- editor field table (same shape as the reference RIVER_FIELDS)
const F = (path, group, unit, min, max, step, vi, en, affects = 'economy') => ({ path, group, type: 'number', unit, min, max, step, label: { vi, en }, tip: { vi: en, en }, affects });
export const AIRPORT_GROUPS = [
  { id: 'planes', label: { vi: 'Máy bay', en: 'Planes' } },
  { id: 'fuel', label: { vi: 'Đổ xăng', en: 'Fuel' } },
  { id: 'money', label: { vi: 'Tiền', en: 'Money' } },
  { id: 'unlock', label: { vi: 'Mở khóa', en: 'Unlocks' } },
  { id: 'session', label: { vi: 'Phiên chơi', en: 'Session' } },
];
export const AIRPORT_FIELDS = [
  F('params.planeSpawnInterval', 'planes', 's', 0.1, 30, 0.1, 'Máy bay mới mỗi', 'New plane every'),
  F('params.spawnClearDistance', 'planes', 'm', 0, 300, 5, 'Khoảng trống quanh Spawn mới cho phép spawn (0 = như Unity)', 'Spawn clear distance (0 = Unity: wait until the previous plane parked)'),
  F('params.planeSpacing', 'planes', 'm', 0, 60, 1, 'Khoảng cách giữ giữa các máy bay (0 = tắt)', 'Plane following distance (0 = off)'),
  F('params.maxActivePlanes', 'planes', 'máy bay', 1, 8, 1, 'Số máy bay tối đa', 'Max active planes'),
  F('params.planeMoveSpeed', 'planes', 'm/s', 1, 120, 1, 'Tốc độ máy bay', 'Plane speed'),
  F('params.entryBoostMul', 'planes', 'x', 1, 8, 0.1, 'Tăng tốc lúc vào bãi đỗ (từ Spawn)', 'Spawn-to-parking launch boost'),
  F('params.entryBoostDecay', 'planes', '', 0.3, 4, 0.1, 'Độ giảm tốc của lần tăng tốc (ease-out)', 'Launch boost decay (ease-out power)'),
  F('params.entryBoost', 'planes', 'x', 1, 5, 0.1, 'Tăng tốc khi cất cánh', 'Take-off speed boost'),
  F('params.emojiPauseDuration', 'planes', 's', 0.1, 5, 0.1, 'Dừng khi hết chỗ đỗ', 'No-slot emoji pause'),
  F('params.refuelDuration', 'fuel', 's', 0, 30, 0.1, 'Thời gian đổ xăng', 'Refuel time'),
  F('params.fuelWorkerMoveSpeed', 'fuel', 'm/s', 0.5, 30, 0.5, 'Tốc độ nhân viên đổ xăng', 'Fuel attendant speed'),
  F('params.startingCash', 'money', '$', 0, 100000, 5, 'Tiền ban đầu', 'Starting cash'),
  F('params.rewardPerPlane', 'money', '$', 1, 100000, 5, 'Tiền mỗi máy bay', 'Reward per plane'),
  ...[0, 1, 2, 3].map((i) => F(`params.slotUnlockCosts.${i}`, 'unlock', '$', 0, 100000, 5, `Giá chỗ đỗ ${i + 1}`, `Parking slot ${i + 1} cost`)),
  ...[0, 1, 2, 3].map((i) => F(`params.gateUnlockCosts.${i}`, 'unlock', '$', 0, 100000, 5, `Giá cổng ${i + 1}`, `Gate ${i + 1} cost`)),
  F('params.timeLimit', 'session', 's', 0, 600, 1, 'Giới hạn thời gian (0 = tắt)', 'Time limit (0 = off)', 'session'),
  F('params.outroMove', 'session', 's', 0, 10, 0.1, 'Outro: camera lướt', 'Outro camera move', 'session'),
  F('params.outroHold', 'session', 's', 0, 10, 0.1, 'Outro: giữ trước end card', 'Outro hold before end card', 'session'),
];
export const airportLevelSchema = () => ({ groups: AIRPORT_GROUPS, fields: AIRPORT_FIELDS });
