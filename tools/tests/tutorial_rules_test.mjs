// node tools/tests/tutorial_rules_test.mjs — the ad rules (src/runtime/sequence_rules.js) on the REAL airport sim:
// default Map4 steps advance in order when a player follows the hand; custom steps, triggers, end card rules, tracking.
import assert from 'node:assert/strict';
import { createSim, defaultAirportLevel } from '../../src/games/airport/index.js';
import { createAdRules, DEFAULT_STEPS, tutorialSteps, resolveTarget } from '../../src/runtime/sequence_rules.js';

const DT = 0.02;
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };

// plays `seconds`, tapping the tutorial target every 0.5 s (a player who follows the hand); returns the track log
function play(level, seconds, { follow = true, handover = 0 } = {}) {
  const sim = createSim(level, { seed: 1 });
  const rules = createAdRules(level, { handover });
  const log = [];
  const order = [];
  let cmds = [];
  const cmd = (name, ...a) => { const r = sim.cmd[name](...a); cmds.push({ name, args: a, ok: !!r }); return r; };
  for (let n = 0; n < seconds / DT && !rules.state.endCard; n++) {
    sim.step(DT);
    const st = rules.frame(sim.snapshot(), sim.t, sim.drainEvents(), cmds.splice(0));
    for (const e of st.track) { log.push({ t: +sim.t.toFixed(2), ...e }); if (e.name === 'tutorial_step') order.push(e.data.id); }
    if (follow && n % 25 === 0 && st.target) {
      const tg = st.target;
      if (tg.kind === 'plane') cmd('tapPlane', tg.id);
      else if (tg.kind === 'gate' || tg.kind === 'slot') cmd('unlock', tg.kind, tg.index);
    } else if (follow && n % 25 === 0 && st.done) { // tutorial over: play greedily (tap ready planes, buy what is affordable)
      const s = sim.snapshot();
      const p = s.planes.find((q) => q.tappable);
      if (p) cmd('tapPlane', p.id);
      for (const k of ['gate', 'slot']) { const x = s[k + 's'].find((g) => g.canUnlock); if (x) cmd('unlock', k, x.index); }
    }
  }
  return { log, order, rules, sim };
}

// 1. default steps = Map4 tutorial, completed in order
{
  const lv = defaultAirportLevel();
  ok(tutorialSteps(lv).length === DEFAULT_STEPS.length, 'default steps used when level has none');
  const r = play(lv, 40, { handover: 4 });
  assert.deepEqual(r.order, ['gate0', 'dispatch', 'collect', 'gate1', 'slot1', 'drag']); checks++;
  const first = r.log.find((e) => e.name === 'tutorial_step');
  ok(first.t >= 4, 'no step before the intro handover');
  ok(r.log.some((e) => e.name === 'tutorial_done'), 'tutorial_done tracked');
  ok(r.log[0].name === 'game_start', 'game_start first');
  ok(r.log.some((e) => e.name === 'first_interaction'), 'first_interaction');
  ok(r.log.filter((e) => e.name === 'unlock').length >= 3, 'unlock events tracked');
  console.log('default order', r.order.join(' > '), 'first step at', first.t, 's');
}
// 2. a player who never taps: the tutorial stays on step 0 with the gate-0 target
{
  const r = play(defaultAirportLevel(), 10, { follow: false });
  ok(r.order.length === 0 && r.rules.state.step === 0, 'stays on step 0');
  ok(r.rules.state.target && r.rules.state.target.kind === 'gate' && r.rules.state.target.index === 0, 'target gate 0');
}
// 3. custom steps: delay trigger, cash condition, ui target, time condition
{
  const lv = defaultAirportLevel();
  lv.tutorial = { enabled: true, steps: [
    { id: 'hello', text: 'Xin chào', target: { kind: 'ui', id: 'money' }, done: { type: 'time', sec: 1 } },
    { id: 'wait', text: 'chờ', target: { kind: 'none' }, trigger: { type: 'delay', delay: 2 }, done: { type: 'time', sec: 0.5 } },
    { id: 'buy', target: { kind: 'gate', index: 0 }, done: { type: 'unlock', kind: 'gate', index: 0 } },
    { id: 'rich', target: { kind: 'plane', which: 'any' }, done: { type: 'cash', min: 500 } },
  ] };
  const r = play(lv, 40);
  assert.deepEqual(r.order, ['hello', 'wait', 'buy', 'rich']); checks++;
  const t = (id) => r.log.find((e) => e.name === 'tutorial_step' && e.data.id === id).t;
  ok(Math.abs(t('hello') - 1) < 0.05, 'time condition 1 s');
  ok(t('wait') - t('hello') >= 2.5 - 0.05, 'delay trigger 2 s + 0.5 s');
}
// 4. end card rules: after N taps / after N s / at the sim end; tap filter
{
  const lv = defaultAirportLevel();
  lv.config = { ad: { endCard: { afterTaps: 2, tap: 'button' } } };
  const r = play(lv, 60);
  ok(r.rules.state.endCard && r.rules.state.endReason === 'taps' && r.rules.state.taps === 2, 'end card after 2 taps');
  ok(!r.rules.cta('endcard') && r.rules.cta('tap'), 'button-only refuses the card tap');
  lv.config.ad.endCard = { afterSeconds: 5 };
  const r2 = play(lv, 60, { follow: false });
  ok(r2.rules.state.endReason === 'time' && Math.abs(r2.sim.t - 5) < 0.05, 'end card at 5 s');
  const lv3 = defaultAirportLevel();
  const r3 = play(lv3, 80);
  ok(r3.rules.state.endReason === 'goal', 'end card at the goal');
  ok(r3.log.some((e) => e.name === 'goal') && r3.log.some((e) => e.name === 'end'), 'goal + end tracked');
  const lv4 = defaultAirportLevel(); lv4.params.timeLimit = 6;
  const r4 = play(lv4, 30, { follow: false });
  ok(r4.rules.state.endReason === 'fail', 'fail = time limit');
  console.log('goal end card at', r3.sim.t.toFixed(2), 's; fail at', r4.sim.t.toFixed(2), 's');
}
// 5. resolveTarget
{
  const sim = createSim(defaultAirportLevel(), { seed: 1 });
  sim.run(5);
  const snap = sim.snapshot();
  ok(resolveTarget({ target: { kind: 'gate', index: 'next' } }, snap).index === 0, 'next locked gate');
  ok(resolveTarget({ target: { kind: 'auto' } }, snap).kind === 'gate', 'auto = sim target');
}
// 9. unlock gating (docs/TUTORIAL_GATING.md): state.unlockShow = allowed HUD ids (array) or null (Unity rule)
{
  const lv = defaultAirportLevel();
  const sim = createSim(lv, { seed: 1 });
  const rules = createAdRules(lv);
  sim.step(DT);
  let st = rules.frame(sim.snapshot(), sim.t, sim.drainEvents(), []);
  assert.deepEqual(st.unlockShow, ['unlock.1']); checks++; // step gate0 reveals exactly the gate pin, not the slot pin
  const lm = { ...lv, tutorial: { ...(lv.tutorial || {}), unlockGate: 'money' } };
  st = createAdRules(lm).frame(sim.snapshot(), sim.t, [], []);
  ok(st.unlockShow === null, 'money mode = Unity rule');
  const ln = { ...lv, tutorial: { enabled: true, own: true, steps: [] } };
  ok(tutorialSteps(ln).length === 0 && createAdRules(ln).frame(sim.snapshot(), sim.t, [], []).unlockShow === null, 'all steps deleted -> Unity rule');
  const ls = { ...lv, tutorial: { enabled: true, own: true, steps: [{ id: 'x', target: { kind: 'slot', index: 1 }, done: { type: 'unlock', kind: 'slot', index: 1 }, trigger: { type: 'start' } }] } };
  st = createAdRules(ls).frame(sim.snapshot(), sim.t, [], []);
  assert.deepEqual(st.unlockShow, ['unlock.0']); checks++; // an edited step targeting slot 1 reveals only that pin
  console.log('unlock gating ok');
}

// 10. the hand never targets a waiting plane while no gate is free (pin = 'Station busy'); text is kept as saved
{
  const stp = { target: { kind: 'plane', which: 'waiting' } };
  const pl = (indicator) => ({ planes: [{ id: 7, state: 'Waiting', indicator }] });
  ok(resolveTarget(stp, pl('busy')) === null, 'busy station -> no plane target');
  ok(resolveTarget(stp, pl('ready')).id === 7, 'free station -> plane target');
  ok(resolveTarget({ target: { kind: 'plane', which: 'any' } }, pl('busy')).id === 7, 'any plane unaffected');
  ok(tutorialSteps({ tutorial: { own: true, steps: [{ text: 'Mở thêm cổng' }, { text: { vi: 'a', en: 'b' } }] } }).map((x) => typeof x.text === 'string' ? x.text : x.text.vi).join('|') === 'Mở thêm cổng|a', 'step text kept verbatim');
}
// 11. timer step 'Drag to view map': text only, shows right after the previous step, hides itself after 2.5 s without a tap
{
  const lv = defaultAirportLevel();
  const last = DEFAULT_STEPS[DEFAULT_STEPS.length - 1];
  ok(last.id === 'drag' && last.text === 'Drag to view map' && last.done.type === 'time' && last.done.sec === 2.5 && last.target.kind === 'none', 'step 6 definition');
  ok(DEFAULT_STEPS.every((x) => !/[^\x00-\x7f]/.test(JSON.stringify(x.text))), 'default texts are English');
  const sim = createSim(lv, { seed: 1 }), rules = createAdRules(lv);
  let tSlot = null, tShow = null, tHide = null, cmds = [];
  for (let n = 0; n < 60 / DT && tHide === null; n++) {
    sim.step(DT);
    const st = rules.frame(sim.snapshot(), sim.t, sim.drainEvents(), cmds.splice(0));
    if (st.target && st.target.kind === 'slot' && tSlot === null) tSlot = 1;
    if (st.stepId === 'drag' && st.active && tShow === null) { tShow = sim.t; ok(st.target === null, 'step 6 has no target'); }
    if (tShow !== null && !st.active) tHide = sim.t;
    if (n % 25 === 0 && st.target) { const tg = st.target; if (tg.kind === 'plane') cmds.push({ name: 'tapPlane', args: [tg.id], ok: !!sim.cmd.tapPlane(tg.id) }); else if (tg.kind === 'gate' || tg.kind === 'slot') cmds.push({ name: 'unlock', args: [], ok: !!sim.cmd.unlock(tg.kind, tg.index) }); }
  }
  ok(tShow !== null && tHide !== null, 'step 6 shown then hidden');
  ok(Math.abs(tHide - tShow - 2.5) < 0.06, 'step 6 hides after 2.5 s (' + (tHide - tShow).toFixed(2) + ')');
  ok(rules.state.done, 'tutorial done after step 6');
}
console.log(`tutorial_rules: ${checks} checks OK`);
