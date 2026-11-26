// Task bar (level.taskBar): normalisation, sim progression / claim / milestones / cta / repeat, validation, HUD view model.
//   node tools/tests/taskbar_test.mjs
import assert from 'node:assert/strict';
import { createSim, createBot, defaultAirportLevel, normalizeAirportLevel, validateAirportLevel } from '../../src/games/airport/index.js';
import { taskBarView } from '../../src/ui/taskbar.js';
import { uiSnapshot } from '../../src/games/airport/view.js';
import { defaultTaskBar } from '../../src/shared/level.js';
import { resolveStrings } from '../../src/ui/strings.js';

let pass = 0;
const test = (n, f) => { f(); pass++; console.log(`ok - ${n}`); };
const L0 = defaultAirportLevel();
const withTb = (o) => ({ ...L0, taskBar: { ...defaultTaskBar(), enabled: true, ...o } });

test('old project (no key) stays without a task bar; present key gets defaults', () => {
  assert.equal('taskBar' in normalizeAirportLevel(L0), false);
  const n = normalizeAirportLevel({ ...L0, taskBar: { enabled: true } });
  assert.equal(n.taskBar.tasks.length, 3); assert.equal(n.taskBar.milestones.length, 3); assert.equal(n.taskBar.repeat.enabled, true);
  assert.equal(createSim(L0).snapshot().taskBar, undefined);
});

test('progression: bot finishes tasks, claim pays reward + milestone, events, cash identity', () => {
  const lv = withTb({ totalSlots: 9, milestones: [{ at: 1, reward: 77 }], tasks: [
    { id: 'unlock', kind: 'unlock', target: 1, reward: 10, cta: true, text: 'custom' },
    { id: 'earn', kind: 'earn', target: 100, reward: 100, cta: false, text: '' },
    { id: 'trucks', kind: 'trucks', target: 1, reward: 50, cta: false, text: '' }] });
  const sim = createSim(lv), bot = createBot(lv), ev = [];
  let claimed = 0, sawReady = false;
  for (let i = 0; i < 15000 && !sim.done && claimed < 5; i++) {
    bot(sim); sim.step(); ev.push(...sim.drainEvents());
    const c = sim.snapshot().taskBar.visible[0];
    assert.ok(sim.snapshot().taskBar.visible.length <= 1);
    if (c && c.completed) { sawReady = true; assert.equal(sim.cmd.claimTask(c.index + 1).ok, false, 'only the ready index can be claimed'); const before = sim.cash; assert.equal(sim.cmd.claimTask(c.index).ok, true); claimed++; assert.ok(sim.cash >= before + c.reward); }
    assert.equal(sim.audit().cashBalance, 0);
  }
  assert.ok(sawReady && claimed >= 3, `claimed ${claimed}`);
  const types = (t) => ev.filter((e) => e.type === t);
  assert.equal(types('task.complete').length, claimed);
  assert.equal(types('task.milestone').length, 1);
  assert.equal(types('task.milestone')[0].reward, 77);
  assert.equal(types('task.cta').length, ev.filter((e) => e.type === 'task.complete' && e.kind === 'unlock').length);
  const t4 = types('task.complete')[3];
  if (t4) assert.ok(t4.cycle === 1 && t4.index === 3, 'repeat cycle');
  assert.equal(sim.audit().taskRewards > 0, true);
});

test('repeat off: queue ends; goal taskBar ends the run', () => {
  const lv = { ...withTb({ repeat: { enabled: false, targetMult: 1.5, rewardMult: 1.25 }, tasks: [{ id: 'trucks', kind: 'trucks', target: 1, reward: 5, cta: false, text: '' }] }), goal: { kind: 'taskBar' } };
  const sim = createSim(lv), bot = createBot(lv);
  for (let i = 0; i < 15000 && sim.phase === 'play'; i++) { bot(sim); sim.step(); const c = sim.snapshot().taskBar?.visible[0]; if (c && c.completed) sim.cmd.claimTask(c.index); }
  assert.equal(sim.snapshot().taskBar.visible.length, 0);
  assert.equal(sim.snapshot().endReason, 'Completed');
});

test('validation', () => {
  assert.deepEqual(validateAirportLevel(withTb({})).filter((x) => x.code.startsWith('taskBar')), []);
  const bad = validateAirportLevel(withTb({ milestones: [{ at: 20, reward: 1 }], tasks: [{ id: 'u', kind: 'unlock', target: 99, reward: 1, cta: false, text: '' }] }));
  assert.ok(bad.some((x) => x.code === 'taskBar.milestone_slots') && bad.some((x) => x.code === 'taskBar.unlock_impossible'));
});

test('HUD view model from the sim snapshot (uiSnapshot passes it through)', () => {
  const lv = withTb({}), sim = createSim(lv); sim.run(1);
  const snap = uiSnapshot(sim.snapshot());
  const v = taskBarView(snap.taskBar, resolveStrings({}, 'en'));
  assert.ok(v && v.card && v.milestones.length === 3 && v.pct === 0 && v.second.text);
  assert.equal(taskBarView(uiSnapshot(createSim(L0).snapshot()).taskBar, {}), null);
});
test('task bar money: rewards (card + milestones) carry the currency sign, counts stay plain', () => {
  const tb = { enabled: true, totalSlots: 9, done: 0, tasks: [{ id: 'a', kind: 'earn', target: 5, reward: 100, progress: 2, completed: false, claimed: false, cta: false, text: '', index: 0 }],
    visible: [{ id: 'a', kind: 'earn', target: 5, reward: 100, progress: 2, completed: false, claimed: false, cta: false, text: '', index: 0 }],
    milestones: [{ at: 3, reward: 300, claimed: false }] };
  const en = taskBarView(tb, resolveStrings({}, 'en')), vi = taskBarView(tb, resolveStrings({}, 'vi'));
  assert.equal(en.cards[0].reward, '+$100'); assert.equal(en.milestones[0].count, '+$300'); assert.equal(en.cards[0].count, '2/5');
  assert.equal(vi.cards[0].reward, '+$100'); assert.equal(vi.milestones[0].count, '+$300');
  const eur = taskBarView(tb, resolveStrings({ currency: '€' }, 'en'));
  assert.equal(eur.cards[0].reward, '+€100'); assert.equal(eur.milestones[0].count, '+€300');
});
console.log(`${pass} passed`);
