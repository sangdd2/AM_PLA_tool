// fx_airport (owner UI/AUDIO/FX, docs/FX_PLAN.md): standalone WOW effects for the Map_1 airport. Each module exports
// DEFAULTS (studio-tweakable params with vi/en labels and ranges), BUDGET, and create(scene | container, opts) -> {update(dt), dispose(), ...}.
// The runtime owner wires gameplay events to them (FX_EVENTS) and adds every studio param under level.fx.<module>.
export * as coinBurst from './coin_burst.js';
export * as fuelStream from './fuel_stream.js';
export * as takeoff from './takeoff.js';
export * as unlockReveal from './unlock_reveal.js';
export * as celebration from './celebration.js';
export * as boardHop from './board_hop.js';
export * as uiJuice from './ui_juice.js';
export { attachAirportFx } from './attach.js';
export { resolveFx, FX_MODULES, FX_PRESETS } from './settings.js';
export { createSparks, createConfetti, createTweens, popScale, EASE } from './core.js';

// gameplay event -> module call (docs/FX_PLAN.md §2)
export const FX_EVENTS = {
  plane_spawn: 'takeoff (reverse: dust only) + uiJuice.floatText optional',
  plane_park: 'unlockReveal-lite: popScale(plane bubble) + dust puff',
  fuel_start: 'fuelStream.start(nozzle, tank, plane)',
  fuel_progress: 'fuelStream.setProgress(gate.Progress)',
  fuel_done: 'fuelStream.stop()',
  board_start: 'boardHop.board(gateQueue, door)',
  board_done: 'boardHop onDone -> plane bubble pop',
  cash_spawn: 'coinBurst.burst(planePos, {target: hudCoinWorld, onArrive})',
  cash_collect: 'uiJuice.bump(hud coin) + countTo(cash) + floatText("+$" + reward)',
  unlock: 'unlockReveal.play(slotPos, slotObject)',
  takeoff: 'takeoff.follow(plane) + camera += cameraOffset',
  goal: 'celebration.play(camera) (short)',
  end: 'celebration.play(camera) + end card in',
};
