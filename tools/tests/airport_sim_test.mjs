// Airport gameplay sim (docs/SIM.md): determinism, a bot finishes a run, economy totals, rules from Map4Flow.
//   node tools/tests/airport_sim_test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createSim, createBot, defaultAirportLevel, normalizeAirportLevel, validateAirportLevel, estimateAirportEconomy, hashString, FALLBACK_LAYOUT } from '../../src/games/airport/index.js';
import { routeSlotToGate, bypassRoute } from '../../src/games/airport/level.js';
import { getGameplay } from '../../src/shared/gameplay.js';

let pass = 0;
const test = (name, fn) => { fn(); pass++; console.log(`ok - ${name}`); };
const T = (s) => Math.round(s / 0.02);
function runBot(level, { seed = 1, secs = 300, bot = createBot(level) } = {}) {
  const sim = createSim(level, { seed }), events = [], digests = [];
  for (let i = 0; i < T(secs) && !sim.done; i++) {
    bot(sim); sim.step();
    events.push(...sim.drainEvents());
    if (i % 25 === 0) digests.push(sim.digest());
    const a = sim.audit();
    assert.equal(a.cashBalance, 0, `cash identity at t=${sim.t}`);
    assert.ok(sim.cash >= 0, 'cash never negative');
  }
  return { sim, events, digests };
}
const L0 = defaultAirportLevel();

test('registry entry', () => {
  const g = getGameplay({ gameplay: 'airport' });
  assert.equal(g.id, 'airport');
  assert.deepEqual(g.endReasons, ['Completed', 'Timeout']);
});

test('default level validates clean, normalise is idempotent', () => {
  assert.deepEqual(validateAirportLevel(L0), []);
  assert.equal(JSON.stringify(normalizeAirportLevel(normalizeAirportLevel(L0))), JSON.stringify(normalizeAirportLevel(L0)));
  assert.equal(normalizeAirportLevel({}).layout.gates.length, 4);
});

test('default layout = data/airport_layout.json with sampled curves', () => {
  const file = JSON.parse(fs.readFileSync(new URL('../../data/airport_layout.json', import.meta.url), 'utf8'));
  const lo = normalizeAirportLevel({}).layout;
  assert.equal(lo.schema, 'thomoc.airport_layout/1');
  assert.deepEqual(lo.gates.map((g) => g.pos), file.gates.map((g) => g.pos));
  const r = routeSlotToGate(lo, lo.slots[0], lo.gates[0]);
  assert.ok(r.sampled && r.pts.length > 100 && r.firstLeg > 1, 'slot->gate follows the Bezier samples, first leg located');
  const b = bypassRoute(lo);
  assert.ok(b.stop > 0 && b.boostFrom > b.stop, 'emoji stop and Lane_3 boost found in the sampled bypass');
  assert.deepEqual(b.pts[b.pts.length - 1], lo.entryTrunk[lo.entryTrunk.length - 1], 'bypass ends at the trunk end (Lane_5)');
});

test('hand fallback layout (no data) still finishes', () => {
  const { sim } = runBot({ ...L0, layout: FALLBACK_LAYOUT });
  assert.equal(sim.result.reason, 'Completed');
  console.log(`   fallback (straight legs) end t=${sim.result.t}s`);
});

test('snapshot poses: plane pos/yaw/speed, attendant pose/state each step', () => {
  const sim = createSim(L0); sim.cmd.unlock('gate', 0);
  let sawReverse = false, sawRefuel = false, sawBoost = false;
  // The airborne SpawnPoint extends the approach before the first boosted departure.
  for (let i = 0; i < T(60) && !(sawReverse && sawRefuel && sawBoost); i++) {
    const s = sim.snapshot();
    for (const p of s.planes) {
      assert.ok(p.pos.length === 3 && Number.isFinite(p.yaw) && Number.isFinite(p.speed));
      if (p.tappable) sim.cmd.tapPlane(p.id);
      if (p.reversing) sawReverse = true;
      if (p.speed > 30) sawBoost = true;
    }
    const w = s.gates[0].worker;
    assert.ok(w && w.pos.length === 3 && ['idle', 'walking', 'refueling'].includes(w.state));
    if (w.state === 'refueling') { sawRefuel = true; assert.equal(w.anim, 'Refueling'); }
    sim.step();
  }
  assert.ok(sawReverse && sawRefuel && sawBoost, `reverse ${sawReverse} refuel ${sawRefuel} boost ${sawBoost}`);
});

test('slot.reverseOut: false drives forward out of the slot, true/missing reverses', () => {
  const sawRev = (flag) => {
    const lv = JSON.parse(JSON.stringify(L0));
    if (flag !== undefined) lv.layout.slots.forEach((sl) => { sl.reverseOut = flag; });
    const sim = createSim(normalizeAirportLevel(lv)); sim.cmd.unlock('gate', 0);
    let rev = false, left = false;
    for (let i = 0; i < T(60); i++) {
      for (const p of sim.snapshot().planes) { if (p.tappable) sim.cmd.tapPlane(p.id); if (p.reversing) rev = true; if (p.gate != null && p.speed > 0.5) left = true; }
      sim.step();
    }
    assert.ok(left, 'plane left the slot');
    return rev;
  };
  assert.equal(sawRev(false), false); assert.equal(sawRev(true), true); assert.equal(sawRev(undefined), true);
  const old = JSON.parse(JSON.stringify(L0)); old.layout.controller = { reverseOutOfSlot: false };
  assert.ok(normalizeAirportLevel(old).layout.slots.every((sl) => sl.reverseOut === false));
});

test('determinism: same seed -> same digests and events', () => {
  const a = runBot(L0), b = runBot(L0);
  assert.deepEqual(a.digests, b.digests);
  assert.equal(hashString(JSON.stringify(a.events)), hashString(JSON.stringify(b.events)));
});

test('bot finishes: Completed, all 4 slots + 4 gates, outro 2 s, end + CTA', () => {
  const { sim, events } = runBot(L0);
  assert.ok(sim.done);
  assert.equal(sim.result.reason, 'Completed');
  const s = sim.snapshot();
  assert.ok(s.slots.every((x) => x.unlocked) && s.gates.every((x) => x.unlocked));
  const goal = events.find((e) => e.type === 'goal'), end = events.find((e) => e.type === 'end');
  assert.ok(Math.abs(end.t - goal.t - 2) < 1e-6, 'outroMove 1 + outroHold 1');
  assert.equal(end.cta, true);
  console.log(`   bot end t=${sim.result.t}s planes=${sim.result.planes} cash=${sim.result.cash}`);
  assert.ok(sim.result.t < 40, `bot finishes under 40 s (got ${sim.result.t})`);
  for (const ty of ['plane_spawn', 'plane_park', 'plane_dispatch', 'board_start', 'fuel_start', 'fuel_done', 'board_done', 'cash_spawn', 'cash_collect', 'takeoff', 'unlock', 'goal', 'end']) assert.ok(events.some((e) => e.type === ty), `event ${ty}`);
});

test('economy totals: spent 930 = sum of unlock costs, rewards = 600 x planes', () => {
  const { sim, events } = runBot(L0);
  const a = sim.audit();
  assert.equal(a.spent, 930);
  assert.equal(a.rewards, 600 * a.collected);
  assert.equal(a.cash, a.rewards - a.spent);
  assert.equal(events.filter((e) => e.type === 'unlock').reduce((s, e) => s + e.cost, 0), 930);
  const est = estimateAirportEconomy(L0);
  assert.equal(est.unlockTotal, 930);
  assert.equal(est.planesNeeded, 2);
  assert.equal(est.bot.reason, 'Completed');
});

test('fuel timing: worker walk then refuel 3 s; ready right after', () => {
  const { events } = runBot(L0);
  const bs = events.find((e) => e.type === 'board_start'), fs = events.find((e) => e.type === 'fuel_start' && e.plane === bs.plane), fd = events.find((e) => e.type === 'fuel_done' && e.plane === bs.plane);
  assert.ok(fs.t > bs.t, 'attendant walks to the plane first');
  assert.ok(Math.abs(fd.t - fs.t - 3) <= 0.021, `refuel 3 s (got ${fd.t - fs.t})`);
  assert.equal(events.find((e) => e.type === 'board_done' && e.plane === bs.plane).t, fd.t);
});

test('no input: gate 0 stays locked, slot fills, later planes bypass with emoji, never ends', () => {
  const sim = createSim(L0, { seed: 3 }), ev = [];
  sim.run(60); ev.push(...sim.drainEvents());
  assert.equal(sim.phase, 'play');
  assert.equal(ev.filter((e) => e.type === 'plane_park').length, 1);
  assert.ok(ev.filter((e) => e.type === 'plane_emoji').length >= 3);
  assert.equal(sim.snapshot().tutorial.target?.kind, 'gate_unlock');
  assert.ok(sim.snapshot().planes.length <= 4, 'maxActivePlanes');
  assert.equal(sim.cmd.tapPlane(sim.snapshot().planes.find((p) => p.state === 'Waiting').id), false, 'no free gate: dispatch refused');
});

test('unlock rules: order and cash enforced', () => {
  const sim = createSim(L0);
  assert.equal(sim.cmd.unlock('gate', 1), false, 'gate 1 needs gate 0');
  assert.equal(sim.cmd.unlock('slot', 1), false, 'slot 1 costs 15, cash 0');
  assert.equal(sim.cmd.unlock('gate', 0), true, 'gate 0 is free');
  assert.equal(sim.cmd.unlock('gate', 0), false, 'already open');
});

test('timeLimit: Timeout end after the outro', () => {
  const lv = { ...L0, params: { ...L0.params, timeLimit: 20 } };
  const sim = createSim(lv); sim.run(30);
  assert.equal(sim.result.reason, 'Timeout');
  assert.ok(Math.abs(sim.result.t - 22) < 1e-6);
});

test('params are live: reward 1000 -> 1 plane pays everything', () => {
  const lv = { ...L0, params: { ...L0.params, rewardPerPlane: 1000 } };
  const { sim } = runBot(lv);
  assert.equal(sim.result.reason, 'Completed');
  assert.equal(sim.result.planes, 1);
});

test('validator flags broken params', () => {
  const bad = validateAirportLevel({ ...L0, params: { ...L0.params, planeMoveSpeed: 0, maxActivePlanes: 12 } }).map((x) => x.code);
  assert.ok(bad.includes('airport.param.positive') && bad.includes('airport.param.max_planes'));
});

// launch boost (entryBoostMul/entryBoostDecay): spawn -> parking junction, ease-out back to planeMoveSpeed
function firstPlaneTrace(params, secs = 12) {
  const sim = createSim({ ...L0, params: { ...L0.params, ...params } }, { seed: 1 }), sp = [];
  let park = null;
  for (let i = 0; i < T(secs) && park == null; i++) {
    sim.step();
    const p = sim.snapshot().planes[0];
    if (p && p.state === 'Entering') sp.push(p.speed);
    if (sim.drainEvents().some((e) => e.type === 'plane_park')) park = sim.t;
  }
  return { park, sp, intro: sim.snapshot().intro, introEnd: L0.params.introTime + L0.params.introMoveBack };
}
test('launch boost: faster than no boost, first plane parks before the intro ends', () => {
  const off = firstPlaneTrace({ entryBoostMul: 1 }), on = firstPlaneTrace({});
  assert.ok(on.park < off.park - 1, `boost ${on.park} vs none ${off.park}`);
  assert.ok(on.park <= on.introEnd + 1e-9, `parks ${on.park} <= intro end ${on.introEnd}`);
  console.log(`   first park: no boost ${off.park}s, boost ${on.park}s, intro ends ${on.introEnd}s`);
});
test('launch boost: starts at mul x speed, decays monotonically to the base speed', () => {
  const { sp } = firstPlaneTrace({ entryBoostMul: 3, entryBoostDecay: 2 });
  assert.ok(Math.abs(sp[0] - 90) < 2, `start ${sp[0]}`);
  const k = sp.findIndex((v) => v < 30.5);
  assert.ok(k > 0 && sp.slice(k).every((v) => v < 30.5 && v >= 29.99), 'ends at base speed');
  for (let i = 1; i < k; i++) assert.ok(sp[i] <= sp[i - 1] + 1e-9, 'non-increasing');
});
test('launch boost: bypass plane (all slots full) also launches; boost ends at the Emoji stop', () => {
  const sim = createSim(L0, { seed: 3 }), seen = new Map();
  for (let i = 0; i < T(40); i++) {
    sim.step();
    for (const p of sim.snapshot().planes) {
      if (p.state === 'BypassingToEmoji') { const r = seen.get(p.id) || seen.set(p.id, { max: 0, last: 0 }).get(p.id); r.max = Math.max(r.max, p.speed); r.last = p.speed; }
    }
  }
  assert.ok(seen.size >= 1, 'a bypass plane exists');
  for (const r of seen.values()) { assert.ok(r.max > 60, `bypass launch speed ${r.max}`); assert.ok(r.last < r.max, `boost decays toward the stop ${r.last}`); }
});
test('launch boost: deterministic and validated', () => {
  const a = runBot(L0).digests, b = runBot(L0).digests;
  assert.deepEqual(a, b);
  const bad = validateAirportLevel({ ...L0, params: { ...L0.params, entryBoostMul: 0.5, entryBoostDecay: 0 } }).map((x) => x.code);
  assert.ok(bad.includes('airport.param.boost') && bad.includes('airport.param.positive'));
});

// ---- spawn cadence (PAPlaneManager.HasPlaneOnSpawnRoad) and following distance (params.planeSpacing)
const OPEN = { gateUnlockedByDefault: [true, true, true, true], slotUnlockedByDefault: [true, true, true, true] };
const openLevel = (params) => { const L = defaultAirportLevel(); Object.assign(L.params, OPEN, params); return L; };
function spawnGaps(params, { secs = 60, seed = 1, taps = true } = {}) { // tap-everything player, spawn times
  const sim = createSim(openLevel(params), { seed }), at = [];
  for (let i = 0; i < T(secs); i++) {
    if (taps && i % 25 === 0) for (const p of sim.snapshot().planes) if (p.state === 'Waiting' || p.state === 'ReadyToLeave') sim.cmd.tapPlane(p.id);
    sim.step();
    for (const e of sim.drainEvents()) if (e.type === 'plane_spawn') at.push(e.t);
  }
  const g = at.slice(1).map((t, i) => t - at[i]);
  return { n: at.length, max: Math.max(...g), mean: g.reduce((a, b) => a + b, 0) / g.length };
}
test('spawn cadence: Unity blocks a spawn while any plane is Entering; spawnClearDistance lifts it; maxActivePlanes 8 reaches the sim', () => {
  const unity = spawnGaps({ planeSpawnInterval: 1.5, maxActivePlanes: 8 }), fast = spawnGaps({ planeSpawnInterval: 1.5, maxActivePlanes: 8, spawnClearDistance: 60 });
  assert.ok(unity.mean > 3.5, `Unity cadence is the entry trip time, not 1.5 s (mean ${unity.mean})`);
  // remaining long gaps = all 8 pool planes busy (Leaving planes still count as active, as in Unity), not a timer problem
  assert.ok(fast.mean < unity.mean * 0.8 && fast.n > unity.n * 1.3, `spawnClearDistance 60: mean ${fast.mean.toFixed(2)} max ${fast.max.toFixed(2)}`);
  const lone = spawnGaps({ planeSpawnInterval: 1.5, maxActivePlanes: 8, spawnClearDistance: 60 }, { taps: false, secs: 12 });
  assert.ok(lone.max < 2.6, `free slots + no taps: planes every ~1.5 s (max ${lone.max})`);
  console.log(`   spawn gaps over 60 s (interval 1.5, max 8): Unity mean ${unity.mean.toFixed(2)} max ${unity.max.toFixed(2)} (${unity.n} planes); spawnClearDistance 60 mean ${fast.mean.toFixed(2)} max ${fast.max.toFixed(2)} (${fast.n} planes)`);
  const peak = (m) => { const sim = createSim(openLevel({ maxActivePlanes: m, spawnClearDistance: 60, planeSpawnInterval: 0.5 }), { seed: 1 }); let mx = 0; for (let i = 0; i < T(40); i++) { sim.step(); mx = Math.max(mx, sim.snapshot().planes.length); } return mx; };
  assert.ok(peak(8) > 4 && peak(4) === 4, `max 8 -> ${peak(8)} planes, max 4 -> ${peak(4)}`);
  const bad = validateAirportLevel({ ...L0, params: { ...L0.params, maxActivePlanes: 8, planeSpacing: -1, spawnClearDistance: -1 } }).map((x) => x.id);
  assert.deepEqual(validateAirportLevel({ ...L0, params: { ...L0.params, maxActivePlanes: 8 } }), []);
  assert.equal(bad.length, 2);
});
// wave: park n planes, tap them all in the same step, collect them all in the same step. Pair metric on slot->gate (MovingToGate) and
// gate->exit (Leaving), 3D centre distance: `all` = every pair, `inline` = both moving the same way with one behind the other (what clips on the trunks).
function wave(params, n, seed = 1) {
  const sim = createSim(openLevel({ planeSpawnInterval: 0.3, spawnClearDistance: 60, ...params }), { seed });
  const prev = {}, m = { MovingToGate: { all: 1e9, inline: 1e9 }, Leaving: { all: 1e9, inline: 1e9 } };
  let ids = [], done = null, collected = null, timeouts = 0;
  const watch = () => {
    const ps = sim.snapshot().planes.filter((p) => ids.includes(p.id) && m[p.state]);
    const v = {}; for (const p of ps) v[p.id] = prev[p.id] ? [p.pos[0] - prev[p.id][0], p.pos[2] - prev[p.id][1]] : null;
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
      const a = ps[i], b = ps[j]; if (a.state !== b.state) continue;
      const o = [b.pos[0] - a.pos[0], b.pos[2] - a.pos[2]], d = Math.hypot(...o, b.pos[1] - a.pos[1]), r = m[a.state];
      r.all = Math.min(r.all, d);
      const va = v[a.id], vb = v[b.id], la = va && Math.hypot(...va), lb = vb && Math.hypot(...vb);
      if (la > 1e-6 && lb > 1e-6 && (va[0] * vb[0] + va[1] * vb[1]) / (la * lb) > 0.5 && Math.abs(o[0] * va[0] + o[1] * va[1]) / (Math.hypot(...o) * la) > 0.7) r.inline = Math.min(r.inline, d);
    }
    for (const p of sim.snapshot().planes) prev[p.id] = [p.pos[0], p.pos[2]];
  };
  for (let g = 0; g < 3000 && sim.snapshot().planes.filter((p) => p.state === 'Waiting').length < n; g++) sim.step();
  ids = sim.snapshot().planes.filter((p) => p.state === 'Waiting').slice(0, n).map((p) => p.id);
  sim.drainEvents();
  const t0 = sim.t; for (const id of ids) assert.ok(sim.cmd.tapPlane(id));
  for (let g = 0; g < 6000 && done == null; g++) {
    sim.step(); watch(); timeouts += sim.drainEvents().filter((e) => e.type === 'plane_timeout').length;
    const mine = sim.snapshot().planes.filter((p) => ids.includes(p.id));
    if (collected == null && mine.length === n && mine.every((p) => p.state === 'ReadyToLeave')) { for (const p of mine) sim.cmd.tapPlane(p.id); collected = sim.t; }
    else if (collected != null && sim.t > collected + 0.1 && !mine.some((p) => p.state === 'Leaving')) done = sim.t - t0;
  }
  return { done, timeouts, toGate: m.MovingToGate, leaving: m.Leaving };
}
test('plane spacing: simultaneous taps clip without it, keep the following distance with it, nobody deadlocks', () => {
  const sp = L0.params.planeSpacing;
  assert.ok(sp >= 12 && sp <= 20, 'default spacing ~ plane length (14.4 m)');
  for (const n of [3, 4]) {
    const off = wave({ planeSpacing: 0 }, n), on = wave({}, n);
    assert.ok(off.done && on.done && !on.timeouts, `all ${n} planes finish (no timeout)`);
    assert.ok(off.leaving.all < 14.4 && off.toGate.inline < sp, `before: planes clip (leaving ${off.leaving.all.toFixed(1)} m, slot->gate in line ${off.toGate.inline.toFixed(1)} m)`);
    assert.ok(on.toGate.inline >= sp - 0.5 && on.leaving.inline >= sp - 0.5, `after: in-line gaps ${on.toGate.inline.toFixed(1)} / ${on.leaving.inline.toFixed(1)} >= ${sp}`);
    assert.ok(on.leaving.all > off.leaving.all + 5 && on.done < off.done + 6, 'closest approach grows, run time grows < 6 s');
    console.log(`   ${n} planes, same-instant taps: min dist all-pairs leaving ${off.leaving.all.toFixed(1)} -> ${on.leaving.all.toFixed(1)} m; in-line slot->gate ${off.toGate.inline.toFixed(1)} -> ${on.toGate.inline.toFixed(1)}, gate->exit ${off.leaving.inline.toFixed(1)} -> ${on.leaving.inline.toFixed(1)}; run ${off.done.toFixed(2)} -> ${on.done.toFixed(2)} s`);
  }
});
test('plane spacing: deterministic, bot run stays valid and finishes', () => {
  const a = runBot(L0).digests, b = runBot(L0).digests;
  assert.deepEqual(a, b);
  const r = runBot(openLevel({ planeSpacing: 14, startingCash: 0 }), { secs: 120 });
  assert.ok(r.sim.audit().collected >= 5 && !r.events.some((e) => e.type === 'plane_timeout'));
  assert.equal(runBot(L0).sim.result.reason, 'Completed');
});

console.log(`airport_sim_test: ${pass} passed`);
