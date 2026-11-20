// Route editing (pure, no browser): rebuildLayout reproduces the baked Unity layout exactly, a moved waypoint changes the sampled route
// AND what a plane really does (passes through the new point), add / delete / curve / speed / reset, JSON round trip (project save).
// node tools/tests/route_edit_test.mjs
import { createSim, defaultAirportLevel, normalizeAirportLevel } from '../../src/games/airport/index.js';
import { AIRPORT_LAYOUT } from '../../src/games/airport/level.js';
import { rebuildLayout, movePoint, moveHandle, addPoint, deletePoint, toggleCurve, setRouteSpeed, resetRoutes, routeIds, routeLayout, routeLabel, routeSampled } from '../../src/games/airport/routes.js';
let n = 0;
const ok = (c, m, i) => { if (!c) { console.error('FAIL', m, i ?? ''); process.exit(1); } n++; console.log('ok', m); };
const clone = (x) => JSON.parse(JSON.stringify(x));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const base = clone(AIRPORT_LAYOUT), re = rebuildLayout(clone(AIRPORT_LAYOUT));
ok(same(re.routesSampled, base.routesSampled) && same(re.entryTrunk, base.entryTrunk) && same(re.serviceTrunk, base.serviceTrunk) && same(re.slots, base.slots) && same(re.gates, base.gates) && same(re.routes, base.routes), 'rebuildLayout == baked Unity layout (routesSampled, trunks, branches, routes)');
ok(routeIds(re).length === 4 + 16 + 4 + 1 + 2 && routeLabel('slotToGate:0>1') === 'Chỗ đỗ 1 → Cổng 2', '25 routes + 2 main roads with Vietnamese names');
// main roads (trunk:entry / trunk:service): move, add, delete, shared with every route through them
for (const [id, key] of [['trunk:entry', 'entryTrunk'], ['trunk:service', 'serviceTrunk']]) {
  const lt = clone(re), names = lt[key + 'Names'], n0 = names.length, rl = routeLayout(lt, id);
  ok(rl.items.length === names.length && rl.gaps.every(Boolean) && routeSampled(lt, id).length >= names.length, id + ': whole trunk listed, every gap addable');
  const mid = names[2], p0 = lt.points[mid].pos, before = clone(lt.routesSampled);
  ok(movePoint(lt, mid, [p0[0] + 7, p0[1], p0[2] + 7]) && lt[key][2][0] === p0[0] + 7 && !same(lt.routesSampled, before), id + ': trunk point moves the trunk used by the sim and the routes through it');
  const nn = addPoint(lt, id, 2, [p0[0], 0, p0[2] + 3]);
  ok(nn && names.includes(nn) && lt[key].length === n0 + 1, id + ': addPoint inserts into the trunk');
  ok(deletePoint(lt, nn) && lt[key].length === n0, id + ': deletePoint removes it again');
}

// plane passes through the moved waypoint: slot 0 -> gate 0 via 'Lane_3 (1)'
function minDist(level, kind, pt, secs = 14) {
  const sim = createSim(level, { seed: 1 });
  let dispatched = false, best = Infinity;
  sim.cmd.unlock('gate', 0);
  for (let i = 0; i < secs / 0.02; i++) {
    const s = sim.snapshot();
    if (!dispatched) { const w = s.planes.find((p) => p.state === 'Waiting'); if (w && sim.cmd.tapPlane(w.id)) dispatched = true; }
    sim.step();
    for (const p of sim.snapshot().planes) if (p.state === 'MovingToGate' || p.state === 'Leaving') best = Math.min(best, Math.hypot(p.pos[0] - pt[0], p.pos[2] - pt[2]));
  }
  return best;
}
const lv0 = defaultAirportLevel();
const old = lv0.layout.points['Lane_3 (1)'].pos;
// gates are locked at start: buy gate 0 first through the economy? simpler: start with enough cash
lv0.params.startingCash = 1000;
const target = [old[0] + 12, old[1], old[2] - 9];
const d0 = minDist(lv0, 'slotToGate', target);
const lv1 = clone(lv0); ok(movePoint(lv1.layout, 'Lane_3 (1)', target), 'movePoint ok');
const d1 = minDist(lv1, 'slotToGate', target);
console.log(JSON.stringify({ distToNewPoint_before: +d0.toFixed(2), distToNewPoint_after: +d1.toFixed(2) }));
ok(d0 > 5 && d1 < 1.5, 'plane passes through the moved waypoint (was far, now < 1.5 m)');
ok(!same(lv1.layout.routesSampled.slotToGate['0>0'], lv0.layout.routesSampled.slotToGate['0>0']) && same(lv1.layout.routesSampled.toSlot, lv0.layout.routesSampled.toSlot), 'only routes through the point change');

// terminals are fixed; handles
ok(!movePoint(clone(lv0.layout), 'ParkingSlot/Pos', [0, 0, 0]), 'terminal points cannot be dragged');
const lh = clone(lv0.layout), c0 = lh.points['Lane_0'].curve.outControl.slice();
ok(moveHandle(lh, 'Lane_0', 'out', [c0[0] + 5, c0[1], c0[2] + 5]) && !same(lh.routesSampled.bypass, lv0.layout.routesSampled.bypass), 'curve handle changes the sampled route');

// add / delete
const la = clone(lv0.layout), rl = routeLayout(la, 'slotToGate:0>0'), len0 = la.routesSampled.slotToGate['0>0'].length;
const k = rl.gaps.findIndex(Boolean), nm = addPoint(la, 'slotToGate:0>0', k, [-60, 0.5, 100]);
const rl2 = routeLayout(la, 'slotToGate:0>0');
ok(nm && rl2.items.length === rl.items.length + 1 && rl2.items.some((i) => i.name === nm) && la.routesSampled.slotToGate['0>0'].length > len0, 'addPoint inserts a waypoint in the route');
for (const id of routeIds(la)) { const r = routeLayout(la, id); if (r.items.some((i) => !la.points[i.name])) ok(false, 'dangling name in ' + id); }
ok(deletePoint(la, nm) && same(la.routesSampled, lv0.layout.routesSampled), 'deletePoint restores the original routes');
ok(!deletePoint(la, 'Service_Centre') && !deletePoint(la, 'SpawnPoint'), 'junction / spawn points are protected');
// add into every kind of gap works (trunk, branch, empty branch)
for (const id of routeIds(lv0.layout)) { const l2 = clone(lv0.layout), r = routeLayout(l2, id); r.gaps.forEach((g, kk) => { if (!g) return; const x = clone(l2); const nn = addPoint(x, id, kk, [0, 0, 0]); if (!nn || !routeLayout(x, id).items.some((i) => i.name === nn)) ok(false, `addPoint ${id} gap ${kk}`); }); }
ok(true, 'addPoint works in every gap of all 25 routes');
const sq = clone(lv0.layout); toggleCurve(sq, 'Lane_1', false);
ok(!sq.points['Lane_1'].curve && sq.routesSampled.bypass.length < lv0.layout.routesSampled.bypass.length + 1, 'straight leg: curve removed');

// speed
const ls = clone(lv0); setRouteSpeed(ls.layout, 'toSlot', 2);
const firstPark = (lv) => { const s = createSim(lv, { seed: 1 }); for (let i = 0; i < 1500; i++) { s.step(); if (s.drainEvents().some((e) => e.type === 'plane_park')) return s.t; } return null; };
const t0 = firstPark(lv0), t2 = firstPark(ls);
console.log(JSON.stringify({ firstParkAt_x1: t0, firstParkAt_x2: t2 }));
ok(t2 < t0 * 0.7, 'route speed x2 -> plane parks sooner (sim reads layout.routeSpeed)');

// save/load: the edited layout survives JSON + normalise and the sim digest is identical
const rt = normalizeAirportLevel(JSON.parse(JSON.stringify(lv1)));
const dig = (lv) => { const s = createSim(lv, { seed: 1 }); s.cmd.unlock('gate', 0); for (let i = 0; i < 600; i++) { const w = s.snapshot().planes.find((p) => p.state === 'Waiting'); if (w) s.cmd.tapPlane(w.id); s.step(); } return s.digest(); };
ok(dig(rt) === dig(lv1) && dig(lv1) !== dig(lv0), 'JSON round trip: identical sim, and different from the original', [dig(rt), dig(lv1), dig(lv0)]);
const lr = clone(lv1); resetRoutes(lr.layout, AIRPORT_LAYOUT);
ok(same(lr.layout.routesSampled, base.routesSampled) && !lr.layout.routeSpeed, 'resetRoutes restores the Unity routes');
console.log(`ok route_edit (${n})`);
