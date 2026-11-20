// Browser entry for ui_render_test.mjs: createUI over a neutral backdrop with REAL sim snapshots (src/shared).
// window.__render({theme, orientation, w, h, scenario, lang}) -> {states, measure}
import { createUI, builtinUIAssets, ensureFont } from '../../../src/ui/index.js';
import { createSim, createBot, defaultLevel } from '../../../src/shared/index.js';
import { loadGameplay } from '../../../src/games/loader.js';
await loadGameplay('airport'); // ThoMoc: register the airport gameplay before any sim/normalize

import { uiSnapshot } from '../../../src/games/airport/view.js';
const app = document.getElementById('app');
// ThoMoc: the airport sim seen through the HUD snapshot shape (src/games/airport/view.js uiSnapshot); bots drive the real sim
const createSimRaw = createSim;
const wrap = (real) => ({ real, get t() { return real.t; }, get done() { return real.done; }, get result() { return real.result; },
  step: (dt) => real.step(dt), drainEvents: () => real.drainEvents(), snapshot: () => uiSnapshot(real.snapshot()),
  cmd: { tap(id) { const ub = (uiSnapshot(real.snapshot()).buttons || []).find((x) => x.id === id); const m = ub && /^(slot|gate)(\d+)$/.exec(ub.targetId); if (m) return { ok: real.cmd.unlock(m[1], +m[2]) };
    const p = (real.snapshot().planes || []).find((x) => 'truck.' + x.id === id); return { ok: !!(p && real.cmd.tapPlane(p.id)) }; } } });
const createBotRaw = createBot;
const botOf = (level) => { const b = createBotRaw(level); return (sim) => b(sim.real); };
let ui = null;

function runTo(level, t, bot) {
  const sim = wrap(createSimRaw(level, { seed: 1 }));
  const b = bot ? botOf(level) : null;
  while (sim.t < t - 1e-9 && !sim.done) { if (b) b(sim); sim.step(); }
  sim.drainEvents();
  return sim;
}

// scenario -> {sim, snap, events, ctx}
function scenario(level, name) {
  if (name === 'guided') { const sim = runTo(level, 5, false); return { sim, frames: [[sim.snapshot(), [], { t: 5 }]] }; }
  if (name === 'locked' || name === 'poor') {
    // Unity CanShow (and the sim) hide unlocks whose prerequisite is not met ('locked' = khóa) and, with hideUnaffordable,
    // the unaffordable ones too ('poor' = chưa đủ tiền = the sim's 'locked'): real snapshot at the first affordable moment
    // with its unlock buttons forced (the UI editor does the same; docs/UI.md §8)
    const r = scenario(level, 'affordable');
    const s0 = JSON.parse(JSON.stringify(r.frames[0][0]));
    for (const b of s0.buttons) if (b.kind === 'unlock' && b.visible) { b.state = 'locked'; b.enabled = false; if (name === 'locked') b.prereq = false; }
    return { sim: r.sim, frames: [[s0, [], r.frames[0][2]]] };
  }
  if (name === 'affordable') {
    // first moment (bot play) where an unlock button is in that state, checked before the bot acts
    const sim = wrap(createSimRaw(level, { seed: 1 }));
    const b = botOf(level);
    const has = (s) => s.buttons.some((x) => x.kind === 'unlock' && x.visible && (x.state || (x.enabled ? 'affordable' : 'locked')) === 'affordable');
    while (!sim.done && sim.t < 300) { const s = sim.snapshot(); if (s.t > 6 && has(s)) break; b(sim); sim.step(); }
    sim.drainEvents();
    return { sim, frames: [[sim.snapshot(), [], { t: sim.t }]] };
  }
  if (name === 'unlocked') {
    const sim = runTo(level, 5, false);
    const f0 = [sim.snapshot(), [], { t: 5 }];
    const id = f0[0].tutorial.target;
    sim.cmd.tap(id); // ThoMoc: the airport unlock is one tap
    for (let i = 0; i < 30; i++) sim.step(); // past the 0.5 s 'unlocking' build: the 'unlocked' badge
    const ev = sim.drainEvents();
    return { sim, frames: [f0, [sim.snapshot(), ev, { t: 5.1 }]] };
  }
  if (name === 'collect') {
    const sim = wrap(createSimRaw(level, { seed: 1 }));
    const b = botOf(level);
    while (!sim.done && !(sim.snapshot().trucks || []).some((t) => t.button && t.button.mode === 'collect')) { b(sim); sim.step(); } // UIBTN: per-truck button
    sim.drainEvents();
    return { sim, frames: [[sim.snapshot(), [], { t: sim.t }]] };
  }
  if (name === 'reward') {
    const sim = runTo(level, 43.7, true);
    const f0 = [sim.snapshot(), [], { t: 43.7 }];
    const frames = [f0];
    const b = botOf(level);
    for (let i = 0; i < 20; i++) { b(sim); sim.step(); }
    frames.push([sim.snapshot(), sim.drainEvents(), { t: 44.1 }]);
    return { sim, frames };
  }
  if (name === 'endcard') {
    const sim = runTo(level, 200, true);
    const s = sim.snapshot();
    return { sim, frames: [[s, [], { t: 200, ended: true, endCard: { show: true, t: 2, reason: sim.result ? sim.result.reason : 'completed', cash: s.cash } }]] };
  }
  throw new Error('unknown scenario ' + name);
}

window.__render = ({ theme = 'lumber_classic', orientation = 'portrait', w = 390, h = 844, scen = 'guided', lang = 'en', strings = {}, safeArea = null, noAnim = true }) => {
  if (ui) ui.destroy();
  app.style.cssText = `position:relative;width:${w}px;height:${h}px;overflow:hidden;`
    + 'background:radial-gradient(ellipse at 50% 55%,#a9c97a 0,#7fa65a 55%,#5d8442 100%)';
  app.classList.toggle('lcui-noanim', noAnim);
  const level = defaultLevel();
  ui = createUI({ root: app, theme, layout: level.view.layouts, strings, lang, assets: builtinUIAssets(), orientation, safeArea });
  const { frames } = scenario(level, scen);
  for (const [s, ev, ctx] of frames) ui.update(s, ev, ctx);
  const last = frames[frames.length - 1][0];
  return {
    states: [...app.querySelectorAll('[data-state]')].filter((e) => e.style.display !== 'none').map((e) => e.dataset.ui + ':' + e.dataset.state),
    buttons: (last.buttons || []).map((b) => ({ id: b.id, visible: b.visible, enabled: b.enabled, hint: b.hint, state: b.state || null, mode: b.mode || null })),
    measure: ui.measure(),
    fontLoaded: document.fonts ? document.fonts.check('900 20px "LC Museo Sans Rounded"') : null,
  };
};
window.__ready = ensureFont(document);
