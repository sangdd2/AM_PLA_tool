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
test('launch boost: deterministic and validated', () => {
  const a = runBot(L0).digests, b = runBot(L0).digests;
  assert.deepEqual(a, b);
  const bad = validateAirportLevel({ ...L0, params: { ...L0.params, entryBoostMul: 0.5, entryBoostDecay: 0 } }).map((x) => x.code);
  assert.ok(bad.includes('airport.param.boost') && bad.includes('airport.param.positive'));
});

console.log(`airport_sim_test: ${pass} passed`);
