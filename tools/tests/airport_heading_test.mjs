// Heading (sim): outside genuine reverse legs the yaw must point along the velocity over a whole round (docs/ROUTES.md).
//  - steady frames (yaw rate < 30 deg/s): angle nose-velocity < 10 deg, every frame
//  - turn frames (Unity's yaw smoothing, 360 deg/s max, at corners and the hairpin out of a gate): never > 90 deg unless the TRAVEL direction itself
//    turned by > 45 deg within the last 0.5 s (then the nose is still swinging round, still nose-first)
// node tools/tests/airport_heading_test.mjs [--json]
import { createSim, createBot, defaultAirportLevel } from '../../src/games/airport/index.js';
import { pathToFileURL } from 'node:url';
const ang = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
export function headingStats(level, { steps = 1500, seed = 1 } = {}) {
  const sim = createSim(level, { seed }), bot = createBot(level);
  const prev = new Map(), vh = new Map();
  const r = { frames: 0, steady: 0, steadyOver10: 0, worstSteady: 0, turnOver90Late: 0, worst: 0 };
  for (let i = 0; i < steps && !sim.done; i++) {
    bot(sim); sim.step();
    for (const p of sim.snapshot().planes) {
      const q = prev.get(p.seq); prev.set(p.seq, { pos: p.pos, yaw: p.yaw });
      if (!q || p.speed <= 0.5 || p.reversing) continue;
      const dx = p.pos[0] - q.pos[0], dz = p.pos[2] - q.pos[2];
      if (Math.hypot(dx, dz) < 1e-3) continue;
      const vy = (Math.atan2(dx, dz) * 180) / Math.PI, h = vh.get(p.seq) || []; h.push(vy); if (h.length > 25) h.shift(); vh.set(p.seq, h);
      const turning = h.some((x) => ang(x, vy) > 45), d = ang(p.yaw, vy), rate = ang(p.yaw, q.yaw) / 0.02;
      r.frames++; r.worst = Math.max(r.worst, d);
      if (rate < 30) { r.steady++; r.worstSteady = Math.max(r.worstSteady, d); if (d > 10) r.steadyOver10++; }
      else if (d > 90 && !turning) r.turnOver90Late++;
    }
  }
  r.worstSteady = +r.worstSteady.toFixed(2); r.worst = +r.worst.toFixed(1);
  return r;
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const r = headingStats(defaultAirportLevel());
  console.log(JSON.stringify(r));
  if (r.steadyOver10 || r.turnOver90Late || r.steady < 500) { console.error('FAIL sim heading'); process.exit(1); }
  console.log('ok airport_heading (sim)');
}
