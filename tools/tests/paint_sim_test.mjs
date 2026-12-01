// PaintShop sim (docs/SIM.md PaintShop): lift up -> paint -> material -> lift down -> worker back; plain gates unchanged.
//   node tools/lane.mjs -- node tools/tests/paint_sim_test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createSim, createBot, defaultAirportLevel } from '../../src/games/airport/index.js';

const L0 = defaultAirportLevel();
const mats = [['m1a', 'm1b'], ['m2a', 'm2b'], ['m3a', 'm3b']];
const paintLevel = () => {
  const L = JSON.parse(JSON.stringify(L0));
  L.layout.gates[0].paint = { liftNode: 'x', liftPos: L.layout.gates[0].pos, liftRise: 3, smokeNodes: [], materials: mats, paintDuration: 2 };
  return L;
};
const run = (L, secs = 120) => {
  const sim = createSim(L, { seed: 1 }), bot = createBot(L), ev = [], snaps = [];
  for (let i = 0; i < secs * 50 && !sim.done; i++) { bot(sim); sim.step(); ev.push(...sim.drainEvents()); if (i % 5 === 0) snaps.push(sim.snapshot()); }
  return { sim, ev, snaps };
};
// 1. plain level: no paint fields in snapshots
{
  const { snaps, ev } = run(L0, 60);
  assert.ok(snaps.every((s) => s.gates.every((g) => g.liftT === undefined) && s.planes.every((p) => p.paintMat === undefined)));
  assert.ok(!ev.some((e) => /paint|lift/.test(e.type)));
}
// 2. paint level
const { ev, snaps, sim } = run(paintLevel());
const types = ev.map((e) => e.type);
for (const k of ['lift_up', 'paint_start', 'paint_done', 'board_done']) assert.ok(types.includes(k), k);
const g0 = snaps.map((s) => s.gates[0]);
assert.ok(g0.some((g) => g.liftT === 1 && g.painting), 'painting at the top');
assert.ok(g0.some((g) => g.liftT > 0 && g.liftT < 1), 'lift animates');
assert.ok(g0.every((g) => !g.painting || (g.worker.anim === 'Painting' && g.worker.hose)), 'painting plays Painting and holds the spray jar');
assert.ok(g0.every((g) => g.painting || !g.worker || g.worker.anim !== 'Painting'), 'Painting only while painting');
assert.ok(g0.some((g) => g.worker && g.worker.pos[1] > g.pos[1] + 2.9), 'worker rides the lift');
const done = ev.filter((e) => e.type === 'paint_done');
assert.ok(done.every((e) => e.gate === 0 && /^m[123][ab]$/.test(e.material)));
// alternation per type: two planes of the same type get a then b
const byType = {};
for (const e of done) (byType[e.material[1]] ??= []).push(e.material[2]);
for (const l of Object.values(byType)) l.forEach((x, i) => assert.equal(x, i % 2 ? 'b' : 'a'));
assert.ok(snaps.some((s) => s.planes.some((p) => p.paintMat)), 'plane snapshot carries paintMat');
// ReadyToLeave and money as before
assert.ok(sim.cash > 0 && sim.snapshot().planesServed > 0);
// worker ends idle with lift down once quiet
const first = g0.findIndex((g) => g.painting);
assert.ok(g0.slice(first).some((g) => !g.plane && g.liftT === 0 && g.worker && !g.worker.moving), 'lift lowered, worker back');
// 3. long paint: the lift stays at the top and keeps painting
{
  const L = paintLevel(); L.layout.gates[0].paint.paintDuration = 50;
  const bot = createBot(L), s = createSim(L, { seed: 1 }); let top = false;
  // gap: releasing a plane mid-lift (timeout path) is not reachable from the public API
  for (let i = 0; i < 4000; i++) { bot(s); s.step(); const g = s.snapshot().gates[0]; if (g.liftT === 1 && g.painting) top = true; }
  assert.ok(top, 'long paint in progress at the top');
}
// 4. real Map_04 data (when present): every gate paints, lift rise/duration from the layout
const f = new URL('../../data/maps/map4/map4.json', import.meta.url);
if (fs.existsSync(f)) {
  const m = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (m.layout?.gates?.some((g) => g.paint)) {
    const L = { ...L0, layout: m.layout, params: { ...L0.params, ...(m.levelPatch?.params || {}) } };
    for (const g of L.layout.gates) assert.ok(g.paint && g.paint.materials.length === 3 && g.paint.liftRise > 0 && g.paint.liftDuration > 0);
    const r = run(L, 240), d = r.ev.filter((e) => e.type === 'paint_done');
    assert.ok(d.length >= 2, `real data paints (${d.length})`);
    assert.ok(d.every((e) => /^M_Plane_0[125]_\d$/.test(e.material)));
    const rise = Math.max(...r.snaps.flatMap((s) => s.gates.map((g) => (g.worker ? g.worker.pos[1] : 0))));
    assert.ok(rise > 1.34 + 2.7, 'worker rides the real lift ' + rise);
    console.log(`map4 real: ${d.length} paints, gates used ${[...new Set(d.map((e) => e.gate))]}, planesServed ${r.sim.snapshot().planesServed}`);
  }
}
console.log('paint_sim_test ok');
