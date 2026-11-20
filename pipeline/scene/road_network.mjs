// PATruckRoadNetwork (Unity, Assets/Scripts/Playable/PATruckRoadNetwork.cs) -> the per-segment truck routes the Studio sim consumes.
//   Entry trunk (Spawn -> Exit):   spawnToSlotK = entry[0 .. slot K junction]; spawnToFinalExit = the whole entry trunk (bypass).
//   Service trunk (-> Exit 2):     slot K -> machine M = service[slot K join junction .. machine M junction] (either direction);
//                                  machine M -> exit   = service[machine M exit junction .. last] (+ the Exit 2 point as terminal).
// Branch `points` (extra transforms between a junction and the ParkingPoint / ServicePoint) are not supported: they must be empty.
// Pure functions, no I/O except readRoadNetwork (reads the scene YAML).
import fs from 'node:fs';

const ROAD_GUID = '7b23df1c83160ef4d82b26ed25450c19'; // PATruckRoadNetwork.cs.meta
const one = (s) => (/fileID: (\d+)/.exec(s || '') || [])[1] || null;

// Scene YAML -> {entryTrunk[], serviceTrunk[], slotEntry[{junction,slot}], slotJoin[], machineBranch[{junction,machine}], machineExit[], exitPoint, ...}
// (all values are fileID strings; slot / machine are the component fileIDs). Null when the scene has no PATruckRoadNetwork.
export function readRoadNetwork(sceneFile) {
  const txt = fs.readFileSync(sceneFile, 'utf8');
  const blocks = txt.split(/^--- !u!/m);
  const b = blocks.find((x) => x.startsWith('114 &') && x.includes('guid: ' + ROAD_GUID));
  if (!b) return null;
  const out = {}; let key = null;
  for (const ln of b.split('\n')) {
    let m;
    if ((m = /^  (\w+):\s*(.*)$/.exec(ln))) { key = m[1]; out[key] = m[2] === '' ? [] : m[2]; continue; }
    if (!key || !Array.isArray(out[key])) continue;
    if ((m = /^  - \{fileID: (\d+)\}/.exec(ln))) out[key].push(m[1]);
    else if ((m = /^  - (\w+): (.*)$/.exec(ln))) out[key].push({ [m[1]]: m[2] });
    else if ((m = /^    (\w+): (.*)$/.exec(ln))) out[key][out[key].length - 1][m[1]] = m[2];
    else if ((m = /^    - \{fileID: (\d+)\}/.exec(ln))) { const it = out[key][out[key].length - 1]; it.points = Array.isArray(it.points) ? it.points : []; it.points.push(m[1]); } // branch points (Map_3)
  }
  const branches = (k, who) => (out[k] || []).map((x) => {
    if (x.points !== '[]' && !Array.isArray(x.points)) throw new Error(`PATruckRoadNetwork.${k}: unreadable branch points: ${x.points}`);
    return { junction: one(x.junction), [who]: one(x[who]), points: Array.isArray(x.points) ? x.points : [] }; // points: fileIDs of the extra transforms (empty in Map_2)
  });
  return {
    entryTrunk: out.entryTrunk, serviceTrunk: out.serviceTrunk, exitPoint: one(out.exitPoint),
    slotEntry: branches('slotEntryBranches', 'slot'), slotJoin: branches('slotJoinBranches', 'slot'),
    machineBranch: branches('machineBranches', 'machine'), machineExit: branches('machineExitBranches', 'machine'),
  };
}

// Transform fileID -> {pos, yaw} in world space (position through the parent chain; rotation: yaw only, parents are identity in practice).
export function transformWorld(sceneFile, fileId) {
  const txt = fs.readFileSync(sceneFile, 'utf8');
  const blocks = new Map();
  for (const x of txt.split(/^--- !u!/m)) { const m = /^(4|224) &(\d+)/.exec(x); if (m) blocks.set(m[2], x); }
  const v = (b, k) => { const m = new RegExp(`${k}: \\{x: ([-\\d.e]+), y: ([-\\d.e]+), z: ([-\\d.e]+)(?:, w: ([-\\d.e]+))?`).exec(b); return m.slice(1).map(Number); };
  let pos = [0, 0, 0], yaw = 0;
  const rot = (p, a) => { const c = Math.cos(a), s = Math.sin(a); return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c]; }; // Unity Y rotation (left-handed)
  const chain = [];
  // a stripped Transform (root of a prefab instance, no m_Father) ends the chain; the scene's prefab roots are identity (Map_3 branch points)
  for (let id = fileId; id && id !== '0' && blocks.get(id) && /m_LocalPosition/.test(blocks.get(id)); id = one((/m_Father: .*/.exec(blocks.get(id)) || [''])[0])) chain.push(blocks.get(id));
  for (const b of chain) { // child first: accumulate local pos through every parent
    const [x, y, z] = v(b, 'm_LocalPosition'), [qx, qy, qz, qw] = v(b, 'm_LocalRotation');
    const ly = Math.atan2(2 * (qw * qy + qx * qz), 1 - 2 * (qy * qy + qx * qx));
    if (b === chain[0]) { yaw = ly; pos = [x, y, z]; } else { pos = rot(pos, ly).map((t, i) => t + [x, y, z][i]); yaw += ly; }
  }
  return { pos: pos.map((t) => Math.round(t * 1e4) / 1e4), yaw: Math.round((((yaw * 180) / Math.PI) % 360 + 360) % 360 * 1e4) / 1e4 };
}

// Knots of trunk[from..to] (inclusive, either direction). Reversed ranges swap the in/out handles. The ends lose their outer handle.
export function subTrunk(knots, from, to) {
  if (!(from >= 0 && to >= 0 && from < knots.length && to < knots.length)) throw new Error(`trunk index out of range ${from}..${to} of ${knots.length}`);
  const step = to >= from ? 1 : -1, out = [];
  for (let i = from; ; i += step) {
    const k = JSON.parse(JSON.stringify(knots[i]));
    if (step < 0) [k.in, k.out] = [k.out, k.in];
    out.push(k);
    if (i === to) break;
  }
  out[0].in = null; out[out.length - 1].out = null;
  for (const k of [out[0], out[out.length - 1]]) if (k.in === null && k.out === null) k.mode = 'corner';
  return out;
}

// net (readRoadNetwork) + trunk knots + the fileID -> level index maps  =>  { spawnToSlot[k], bypass, toMachine[k][m], toExit[m] } (knot arrays).
// The Studio convention (docs/SIM.md, validator) keeps each route bound to its anchors: spawn->slot ends on the ParkingPoint (slotPos[k]),
// slot->machine runs ParkingPoint .. junctions .. ServicePoint (stopPos[m]), machine->exit starts on the ServicePoint. The junction <-> anchor
// legs are straight, the same drive Unity does from/to the ParkingPoint / ServicePoint.
export function composeRoutes(net, entryKnots, serviceKnots, slotOf, machineOf, slotPos, stopPos, pointKnot = null) {
  const idx = (trunk, id, what) => { const i = trunk.indexOf(id); if (i < 0) throw new Error(`${what}: junction is not on its trunk`); return i; };
  const bySlot = (list, k) => list.find((b) => slotOf.get(b.slot) === k);
  const byMach = (list, m) => list.find((b) => machineOf.get(b.machine) === m);
  const must = (b, what) => { if (!b) throw new Error('PATruckRoadNetwork has no branch for ' + what); return b; };
  const anchor = (name, pos) => ({ name, pos: pos.slice(), in: null, out: null, mode: 'corner' });
  const pk = (b) => (b.points || []).map((id) => { if (!pointKnot) throw new Error('PATruckRoadNetwork branch points need a pointKnot(fileID) resolver'); return pointKnot(id); });
  const r = { spawnToSlot: [], bypass: subTrunk(entryKnots, 0, entryKnots.length - 1), toMachine: [], toExit: [] };
  for (let k = 0; k < slotPos.length; k++) {
    const se = must(bySlot(net.slotEntry, k), 'slot ' + k + ' entry'), sj = must(bySlot(net.slotJoin, k), 'slot ' + k + ' join');
    r.spawnToSlot.push([...subTrunk(entryKnots, 0, idx(net.entryTrunk, se.junction, 'slot entry ' + k)), ...pk(se), anchor('ParkingPoint', slotPos[k])]);
    const from = idx(net.serviceTrunk, sj.junction, 'slot join ' + k);
    r.toMachine.push([]);
    for (let m = 0; m < stopPos.length; m++) { const mb = must(byMach(net.machineBranch, m), 'machine ' + m); r.toMachine[k].push([anchor('ParkingPoint', slotPos[k]), ...pk(sj), ...subTrunk(serviceKnots, from, idx(net.serviceTrunk, mb.junction, 'machine ' + m)), ...pk(mb), anchor('ServicePoint', stopPos[m])]); }
  }
  for (let m = 0; m < stopPos.length; m++) { const me = must(byMach(net.machineExit, m), 'machine ' + m + ' exit'); r.toExit.push([anchor('ServicePoint', stopPos[m]), ...pk(me), ...subTrunk(serviceKnots, idx(net.serviceTrunk, me.junction, 'machine exit ' + m), serviceKnots.length - 1)]); }
  return r;
}

// Scene component block helpers (fileID -> its owning GameObject / a numeric field), used to map the network's slot / machine references.
let _blocks = null;
function blocksOf(sceneFile) {
  if (_blocks && _blocks.file === sceneFile) return _blocks.map;
  const map = new Map();
  for (const x of fs.readFileSync(sceneFile, 'utf8').split(/^--- !u!/m)) { const m = /^\d+ &(\d+)/.exec(x); if (m) map.set(m[1], x); }
  _blocks = { file: sceneFile, map };
  return map;
}
export const componentGo = (sceneFile, id) => one((/m_GameObject: .*/.exec(blocksOf(sceneFile).get(id) || '') || [])[0]);
export const componentNumber = (sceneFile, id, key) => { const m = new RegExp(`^  ${key}: (-?[0-9.]+)`, 'm').exec(blocksOf(sceneFile).get(id) || ''); return m ? Number(m[1]) : null; };
