// Map_1 trunk rebuild (data/level_studio_default.json), same structure as the hand-edited Map_2 project (3 trunks + joined branches).
// Input: pipeline/scene/map1_truck_routes_unity.json (the ORIGINAL Unity truck routes), so the script is idempotent. Run: node pipeline/scene/fix_map1_trunks.mjs [--check]
//   Trunk 1  spawn -> exit            main = spawnToFinalExit (+ knots on the Spawn and Exit anchors)
//            spawnToSlotK = window [0..1] of the trunk (first span) + tail <= 2 knots ending ON the slot parking point (K = 1..3, Park (2) is new)
//   Trunk 2  park slots -> sawmills   main = Park.routeToMachine(last) = slot anchor, back-lane waypoint, junction, ..., last machine stop point
//            slot -> machine = head [slot anchor (+ back-lane waypoint)] (reverse curve of motion.buildPath) + trunk window + tail [machine stop point]
//            routes to machines that do not exist (routeToMachine3) are dropped
//   Trunk 3  sawmills -> exit         main = last machine's toExit (first knot ON its stop point, last ON the exit point); the others
//            head [stop point (+ first own waypoint)] + the shared window to the end
// Every end sits on its anchor (0 m, bound by the default 2 m rule). The sim's driven paths stay within ~1-3 m of the Unity originals.
import fs from 'node:fs';
import { flatten } from '../../src/app/scene/bezier.js';
import { refreshRoute } from '../../src/app/ops.js';
import { materializeTrunks } from '../../src/shared/trunks.js';
import { forwardOf } from '../../src/shared/motion.js';

const F = new URL('../../data/level_studio_default.json', import.meta.url);
const SNAP = JSON.parse(fs.readFileSync(new URL('./map1_truck_routes_unity.json', import.meta.url), 'utf8')).routes;
const L = JSON.parse(fs.readFileSync(F, 'utf8'));
const clone = (x) => JSON.parse(JSON.stringify(x));
const r4 = (v) => Math.round(v * 1e4) / 1e4;
const v3 = (a) => (a ? a.map(r4) : null);
const sub = (a, b) => v3(a.map((v, i) => v - b[i]));
const tm = L.truckManager, slots = L.truckSlots, ms = L.machines;
const origOf = (id) => clone(SNAP.find((r) => r.id === id));
const kn = (name, pos, i = null, o = null, mode = 'corner') => ({ name, pos: v3(pos), in: v3(i), out: v3(o), mode });
const ck = (k) => ({ ...k }); // knot copy (orig knots keep their handles)

if (ms.length !== 2 || slots.length !== 3) throw new Error('Map_1 expected: 3 slots, 2 machines');
// ---- reset every truck route to the Unity original; drop routes to machines that do not exist; add the spawnToSlot3 slot
const DROP = new Set(slots.flatMap((s) => (s.routes.toMachine3 ? [s.routes.toMachine3.id] : [])));
const SP3 = '#1404634060.PATruckManager.routeFromSpawnToSlot3';
const sp2Index = L.routes.findIndex((r) => r.id === tm.routes.spawnToSlot2.id);
L.routes = L.routes.filter((r) => !DROP.has(r.id) && r.id !== SP3).map((r) => (SNAP.some((o) => o.id === r.id) ? origOf(r.id) : r));
const i2 = L.routes.findIndex((r) => r.id === tm.routes.spawnToSlot2.id);
L.routes.splice(i2 + 1, 0, { id: SP3, name: tm.routes.spawnToSlot2.name.replace('Slot2', 'Slot3'), holes: 1, pointCount: 0, lengthM: 0, points: [], handles: [] });
tm.routes.spawnToSlot3 = { id: SP3, name: L.routes[i2 + 1].name, holes: 1, lengthM: 0 };
for (const s of slots) s.routes.toMachine3 = null;
const R = (id) => L.routes.find((r) => r.id === id);
const setPlain = (id, knots) => { const r = R(id); r.handles = knots; r.points = flatten(knots); delete r.join; delete r.head; delete r.tail; return r; };
const setJoin = (id, trunkId, a, b, inA, outB, head, tail) => { const r = R(id); r.join = { trunk: trunkId, a, b, inA, outB }; r.head = head; r.tail = tail; delete r.noJoin; r.holes = 0; return r; };
const hs = (id) => origOf(id).handles; // original knots

// ---- trunk 1
const spId = (k) => tm.routes[`spawnToSlot${k + 1}`].id, exitP = tm.finalExitPoint;
const sp1 = hs(spId(0));
const t1 = [kn('Spawn', tm.spawnPoint), ...hs(tm.routes.spawnToFinalExit.id).map(ck), kn('Exit', exitP)];
setPlain(tm.routes.spawnToFinalExit.id, t1);
[0, 1, 2].forEach((k) => {
  const src = hs(spId(Math.min(k, 1)));
  const mid = ck(src[1]); const end = src[src.length - 1];
  setJoin(spId(k), tm.routes.spawnToFinalExit.id, 0, 1, null, sub(src[0].out, src[0].pos), [], [mid, kn('Park', slots[k].pos, end.pos.map((v,i)=>(v+end.out[i])/2))]);
});

// ---- trunk 2
const stop = ms.map((m) => m.truckStopPoint), yawOf = (s) => s.parkingYaw ?? s.rot[1];
const rev = (S, B, yaw) => { // buildPath's reverse curve slot -> first waypoint (strength 0.5)
  const d = [B[0] - S[0], B[2] - S[2]], dl = Math.hypot(d[0], d[1]), f = forwardOf(yaw), h = dl * 0.5;
  return { out: [S[0] - f[0] * h, S[1], S[2] - f[1] * h], in: [B[0] - (d[0] / dl) * h, B[1], B[2] - (d[1] / dl) * h] };
};
const mainId = slots[0].routes.toMachine2.id;
const m0 = hs(mainId), rv0 = rev(slots[0].pos, m0[0].pos, yawOf(slots[0]));
const t2 = [kn('Park', slots[0].pos, null, rv0.out), { ...m0[0], in: v3(rv0.in) }, ...m0.slice(1).map(ck), kn('Stop', stop[1])];
setPlain(mainId, t2);
const K3 = t2[3];
slots.forEach((s, k) => {
  const own = hs(s.routes.toMachine2.id), rv = k ? rev(s.pos, own[0].pos, yawOf(s)) : null;
  const head = k ? [kn('Park', s.pos, null, rv.out), kn('Back', own[0].pos, rv.in)] : [];
  const inA = k ? sub(own[1].in, t2[2].pos) : null;
  ms.forEach((m, mi) => {
    const id = s.routes[`toMachine${mi + 1}`].id;
    if (id === mainId) return;
    if (mi === 0) setJoin(id, mainId, k ? 2 : 0, 3, inA, sub([(stop[0][0] + K3.pos[0] * 2) / 3, 0, (stop[0][2] + K3.pos[2] * 2) / 3], K3.pos), head, [kn('Stop', stop[0])]);
    else setJoin(id, mainId, k ? 2 : 0, 5, inA, null, head, []);
  });
});

// ---- trunk 3
const exId = (mi) => ms[mi].routes.toExit.id, o4 = hs(exId(0)), o5 = hs(exId(1));
const t3 = [kn('Stop', stop[1]), ...o5.map(ck), kn('Exit', exitP)];
setPlain(exId(1), t3);
setJoin(exId(0), exId(1), 2, t3.length - 1, sub(o4[1].in, o4[1].pos), null, [kn('Stop', stop[0]), ck(o4[0])], []);

// derive handles / points / lengths of every joined route and the refs
for (const r of L.routes) if (r.handles && !r.join && /PATruck|toExit/.test(r.id)) refreshRoute(L, r);
materializeTrunks(L);
for (const r of L.routes) if (r.join) refreshRoute(L, r);
const out = JSON.stringify(L, null, 1);
if (process.argv.includes('--check')) process.exit(out === fs.readFileSync(F, 'utf8').trimEnd() ? 0 : 1);
fs.writeFileSync(F, out);
