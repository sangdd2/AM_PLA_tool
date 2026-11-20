// estimateAirportEconomy(level) -> {ok, ...}: closed-form money numbers + leg times from the layout, and a bot run for the real
// finish time. Money in $, times in s. docs/ECONOMY.md explains each number.
import { normalizeAirportLevel, pickCost, routeToSlot, routeSlotToGate, routeGateToExit } from './level.js';
import { createSim, DT } from './sim.js';
import { createBot } from './bot.js';

const len = (pts) => { let s = 0; for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]); return s; };
const r2 = (v) => Math.round(v * 100) / 100;

export function estimateAirportEconomy(levelIn, { botSeconds = 300 } = {}) {
  const L = normalizeAirportLevel(levelIn), P = L.params, LO = L.layout;
  const slotCosts = LO.slots.map((_, i) => (P.slotUnlockedByDefault?.[i] ? 0 : pickCost(P.slotUnlockCosts, i)));
  const gateCosts = LO.gates.map((_, i) => (P.gateUnlockedByDefault?.[i] ? 0 : pickCost(P.gateUnlockCosts, i)));
  const unlockTotal = [...slotCosts, ...gateCosts].reduce((a, b) => a + b, 0);
  const reward = Math.max(0, P.rewardPerPlane | 0), start = Math.max(0, P.startingCash | 0);
  const planesNeeded = reward > 0 ? Math.max(0, Math.ceil((unlockTotal - start) / reward)) : Infinity;
  const sp = P.planeMoveSpeed, s0 = LO.slots[0], g0 = LO.gates[0];
  const toSlot = routeToSlot(LO, s0), toGate = routeSlotToGate(LO, s0, g0), toExit = routeGateToExit(LO, g0);
  const fuelWalk = Math.hypot(...[0, 1, 2].map((k) => (g0.fuelPoint || g0.pos)[k] - (g0.idle || g0.pos)[k])) / P.fuelWorkerMoveSpeed;
  const legs = { toSlot: r2(len(toSlot?.pts || []) / sp), toGate: r2(len(toGate?.pts || []) / sp), toExit: r2(len(toExit?.pts || []) / sp), fuelWalk: r2(fuelWalk), refuel: P.refuelDuration };
  // one plane, first tap to cash, with no waiting: taxi to the gate, walk, refuel (the turn at the gate adds <= 0.5 s)
  const cycle = r2(legs.toGate + legs.fuelWalk + legs.refuel);
  const sim = createSim(L, { seed: 1 }), bot = createBot(L);
  for (let i = 0; i < Math.round(botSeconds / DT) && !sim.done; i++) { bot(sim); sim.step(); }
  const res = sim.result;
  return { ok: Number.isFinite(planesNeeded), unlockTotal, slotCosts, gateCosts, rewardPerPlane: reward, startingCash: start, planesNeeded,
    legs, cycle, firstCash: r2(legs.toSlot + cycle), bot: res ? { reason: res.reason, t: res.t, planes: res.planes, cash: res.cash } : { reason: null, t: null } };
}
export const estimateEconomy = estimateAirportEconomy;
