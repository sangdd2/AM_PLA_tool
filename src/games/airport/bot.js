// Deterministic bot for the airport gameplay. createBot(level, {react}) -> (sim) => void; call once before each sim.step().
// Public API only (snapshot + cmd). One action per decision, at most one decision every `react` s (a human tap cadence):
//   1. collect a plane that is ReadyToLeave (cash first),
//   2. buy the next unlock the HUD shows (gate before slot, as the tutorial hand: PATutorialStep.ResolveTarget),
//   3. dispatch the first parked plane when a gate is free.
export function createBot(level, { react = 0.3 } = {}) {
  let next = 0;
  return (sim) => {
    const s = sim.snapshot();
    if (s.phase !== 'play' || s.t < next - 1e-9) return;
    const ready = s.planes.find((p) => p.state === 'ReadyToLeave');
    const gate = s.gates.find((g) => g.canUnlock), slot = s.slots.find((x) => x.canUnlock);
    const parked = s.planes.find((p) => p.state === 'Waiting' && p.indicator === 'ready');
    const acted = ready ? sim.cmd.tapPlane(ready.id)
      : gate ? sim.cmd.unlock('gate', gate.index)
        : slot ? sim.cmd.unlock('slot', slot.index)
          : parked ? sim.cmd.tapPlane(parked.id) : false;
    if (acted) next = s.t + react;
  };
}
