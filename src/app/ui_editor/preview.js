// UI editor helpers (pure): device presets, element <-> component/layout mapping, preview snapshots from the REAL sim.
import { createSim, createBot } from '../../shared/index.js';
import { COMPONENT_PARTS } from '../../ui/theme.js';
import { truckButtonsOf, autoTruckButton } from '../../ui/truck_buttons.js';
import { uiSnapshot } from '../../games/airport/view.js';

// the Task bar exists only for levels that enable level.taskBar (Map_4); other levels never list or draw it
export const taskBarOn = (level) => !!(level && level.taskBar && level.taskBar.enabled);

export const DEVICES = [
  { id: 'se', name: 'iPhone SE', w: 375, h: 667, safe: { top: 20, right: 0, bottom: 0, left: 0 } },
  { id: 'ip14', name: 'iPhone 14', w: 390, h: 844, safe: { top: 47, right: 0, bottom: 34, left: 0 } },
  { id: 'promax', name: 'iPhone Pro Max', w: 430, h: 932, safe: { top: 59, right: 0, bottom: 34, left: 0 } },
  { id: 'pixel7', name: 'Pixel 7', w: 412, h: 915, safe: { top: 24, right: 0, bottom: 0, left: 0 } },
  { id: 'ipad', name: 'iPad', w: 820, h: 1180, safe: { top: 24, right: 0, bottom: 20, left: 0 } },
];

// element id (data-ui of createUI) -> {comp, layout id|null, strings keys, label}
export const ELEMENTS = [
  { id: 'money', comp: 'hud.money', layout: 'money', group: 'hud', vi: 'Tiền', en: 'Money', strings: [] },
  { id: 'timer', comp: 'hud.timer', layout: 'timer', group: 'hud', vi: 'Đồng hồ', en: 'Timer', strings: [] },
  { id: 'taskBar', comp: 'hud.taskbar', layout: 'taskBar', group: 'hud', vi: 'Thanh nhiệm vụ', en: 'Task bar', strings: ['taskbar.earn', 'taskbar.trucks', 'taskbar.unlock', 'taskbar.reward', 'taskbar.phase', 'taskbar.claim'], taskBar: true },
  { id: 'wait', comp: 'hud.wait', layout: 'wait', group: 'hud', vi: 'Gợi ý chờ', en: 'Wait hint', strings: ['wait.truck_loading', 'wait.machine_input', 'wait.no_logs', 'wait.need_tap', 'wait.truck_coming', 'wait.need_cash'] },
  { id: 'unlock.0', comp: 'button.unlock', layout: 'unlock.0', group: 'buttons', vi: 'Nút mở khóa 1', en: 'Unlock 1', strings: ['unlock.free', 'unlock.done'] },
  { id: 'unlock.1', comp: 'button.unlock', layout: 'unlock.1', group: 'buttons', vi: 'Nút mở khóa 2', en: 'Unlock 2', strings: ['unlock.free', 'unlock.done'] },
  { id: 'unlock.2', comp: 'button.unlock', layout: 'unlock.2', group: 'buttons', vi: 'Nút mở khóa 3', en: 'Unlock 3', strings: ['unlock.free', 'unlock.done'] },
  { id: 'unlock.3', comp: 'button.unlock', layout: 'unlock.3', group: 'buttons', vi: 'Nút mở khóa 4', en: 'Unlock 4', strings: ['unlock.free', 'unlock.done'] },
  { id: 'unlock.4', comp: 'button.unlock', layout: 'unlock.4', group: 'buttons', vi: 'Nút mở khóa 5', en: 'Unlock 5', strings: ['unlock.free', 'unlock.done'] },
  // UIBTN: one button above EACH truck (follows it, no layout anchor); the frame shows every truck of the snapshot
  { id: 'truck', comp: 'button.truck', layout: null, group: 'buttons', vi: 'PlaneButton', en: 'PlaneButton', strings: ['truck.ready', 'truck.busy', 'truck.collect', 'truck.amount'] },
  { id: 'tutorialText', comp: 'tooltip', layout: 'tutorialText', group: 'tutorial', vi: 'Chữ hướng dẫn', en: 'Tutorial text', strings: ['tutorial.unlock', 'tutorial.dispatch', 'tutorial.collect', 'tutorial.wait'] },
  { id: 'hand', comp: 'hand', layout: 'hand', group: 'tutorial', vi: 'Bàn tay', en: 'Hand', strings: [] },
  { id: 'cta', comp: 'cta', layout: 'cta', group: 'cta', vi: 'Nút CTA', en: 'CTA', strings: ['cta'] },
  { id: 'upgrade', comp: 'hud.upgrade', layout: 'upgrade', group: 'cta', vi: 'Nút Nâng cấp (Outro)', en: 'Upgrade button (Outro)', strings: ['outro.upgrade'] }, // OUTRO_UPGRADE
  { id: 'toast', comp: 'toast', layout: null, group: 'feedback', vi: 'Thông báo', en: 'Toast', strings: ['toast.unlock'] },
  { id: 'popup', comp: 'popup.reward', layout: null, group: 'feedback', vi: 'Thưởng tiền', en: 'Reward popup', strings: ['reward'] },
  { id: 'endcard', comp: 'endcard.panel', layout: 'endcard', group: 'end', vi: 'Màn kết (khung)', en: 'End card (panel)', strings: [], container: true },
  { id: 'endcard.logo', comp: 'endcard.logo', layout: 'endcard', group: 'end', parent: 'endcard', vi: 'Logo', en: 'Logo', strings: [] },
  { id: 'endcard.icon', comp: 'endcard.icon', layout: 'endcard', group: 'end', parent: 'endcard', vi: 'Biểu tượng game', en: 'Game icon', strings: [] },
  { id: 'endcard.title', comp: 'endcard.title', layout: 'endcard', group: 'end', parent: 'endcard', vi: 'Tiêu đề', en: 'Title', strings: ['endcard.title', 'endcard.title.completed', 'endcard.title.timer'] },
  { id: 'endcard.cash', comp: 'endcard.cash', layout: 'endcard', group: 'end', parent: 'endcard', vi: 'Dòng tiền', en: 'Cash line', strings: ['endcard.cash'] },
  { id: 'endcard.cta', comp: 'endcard.cta', layout: 'endcard', group: 'end', parent: 'endcard', vi: 'Nút CTA', en: 'CTA', strings: ['cta'] },
  { id: 'endcard.retry', comp: 'endcard.retry', layout: 'endcard', group: 'end', parent: 'endcard', vi: 'Chơi lại', en: 'Retry', strings: ['endcard.retry'] },
  { id: 'endcard.background', comp: 'endcard.background', layout: null, group: 'end', parent: 'endcard', vi: 'Nền', en: 'Background', strings: [] },
];
// strings a text child shows (the container keeps its own list)
const PART_STRINGS = {
  'hud.money/amount': ['currency'], 'button.unlock/label': ['unlock.free', 'unlock.done'], 'button.truck/label': ['truck.ready', 'truck.busy', 'truck.collect', 'truck.loading'], 'button.truck/amount': ['truck.amount', 'currency'],
  'button.dispatch/label': ['dispatch.send', 'dispatch.collect', 'dispatch.idle'],
  'popup.reward/label': ['reward', 'currency'], 'endcard.cash/label': ['endcard.cash'],
};
// Element tree: a theme part of a component is a child element '<id>/<part>' (src/ui/theme.js COMPONENT_PARTS); the end
// card panel is the parent of its pieces. -> {id, parent, comp, part, kind, layout, label, strings}
// UIBTN: data-ui ids of the per-instance elements -> editor element ids ('truck.7' -> 'truck', 'unlock.2.confirm' ->
// 'unlock.2'; children keep their '/part')
export function canonicalId(id) {
  if (!id) return id;
  if (id.startsWith('ind:')) id = id.slice(4);
  const i = id.indexOf('/');
  const head = i < 0 ? id : id.slice(0, i), tail = i < 0 ? '' : id.slice(i);
  if (/^truck\..+/.test(head)) return 'truck' + tail;
  if (/^taskBar\.(fill|card|cardDone|reward|icon|phase|percent|milestone|milestoneDone|hand)$/.test(head)) return 'taskBar/' + head.slice(8) + tail;
  const m = head.match(/^(unlock\.\d+)\.confirm$/);
  return m ? m[1] + tail : id;
}
export function elementById(id) {
  if (!id) return null;
  id = canonicalId(id);
  const direct = ELEMENTS.find((e) => e.id === id);
  if (direct) return direct;
  const i = id.lastIndexOf('/');
  if (i < 0) return null;
  const parent = ELEMENTS.find((e) => e.id === id.slice(0, i));
  const def = parent && (COMPONENT_PARTS[parent.comp] || []).find((d) => d.id === id.slice(i + 1));
  if (!def) return null;
  const strings = def.kind === 'text' ? PART_STRINGS[parent.comp + '/' + def.id] || parent.strings.filter((k) => !k.startsWith('tutorial')) : [];
  return { id, parent: parent.id, comp: parent.comp, part: def.id, kind: def.kind, layout: parent.layout, group: parent.group, vi: def.vi, en: def.en, strings };
}
// children ids of an element (parts, end card pieces)
export function childrenOf(id) {
  const m = elementById(id);
  if (!m || m.part) return [];
  const kids = ELEMENTS.filter((e) => e.parent === id).map((e) => e.id);
  return kids.concat((COMPONENT_PARTS[m.comp] || []).map((d) => id + '/' + d.id));
}
export const rootOf = (id) => { let m = elementById(id); while (m && m.parent) m = elementById(m.parent); return m ? m.id : id; };

export const SCENARIOS = [
  { id: 'play', vi: 'Đang chơi', en: 'Playing' },
  { id: 'collect', vi: 'Thu tiền', en: 'Collect' },
  { id: 'reward', vi: 'Nhận thưởng', en: 'Reward' },
  { id: 'end', vi: 'Màn kết', en: 'End card' },
];

const memo = new Map();
// SHELL (ThoMoc): the gameplay sim seen through the HUD snapshot shape src/ui reads (src/games/airport/view.js uiSnapshot);
// cmd.tap('truck.<id>') = tap that plane. The bot drives the real sim.
function uiSim(sim) {
  return {
    get t() { return sim.t; }, get done() { return sim.done; }, get result() { return sim.result; },
    step: (dt) => sim.step(dt), drainEvents: () => sim.drainEvents(), snapshot: () => uiSnapshot(sim.snapshot()),
    cmd: { tap(id) { const p = (sim.snapshot().planes || []).find((x) => 'truck.' + x.id === id); return { ok: !!(p && sim.cmd.tapPlane(p.id)) }; } },
  };
}
function runUntil(level, pred, max = 240) {
  const real = createSim(level, { seed: 1 });
  const sim = uiSim(real);
  const bot = createBot(level);
  while (!sim.done && sim.t < max && !pred(sim)) { bot(real); sim.step(); }
  return sim;
}

const collectPred = (s) => truckButtonsOf(s.snapshot()).some((b) => b.mode === 'collect');
// UIBTN: truck button modes of the state switcher, each from a REAL sim run (bot) stopped at the first frame where a
// truck shows that mode; 'loading' = a truck being loaded. -> snapshot (cached per level)
export const TRUCK_PREVIEW_STATES = ['ready', 'busy', 'processFill', 'collect', 'emoji'];
function truckFrame(level, cache, mode) {
  const key = 'truck:' + mode;
  if (mode === 'emoji' && !cache[key]) { // a no-slot pass may never happen in the level: show a parked truck as if it were at the emoji stop
    const f = truckFrame(level, cache, 'busy'), snap = JSON.parse(JSON.stringify(f.snap)), tr = (snap.trucks || [])[0];
    if (tr) { tr.state = 'emoji'; if (tr.button) tr.button.mode = 'hidden'; }
    cache[key] = { snap, t: f.t, found: !!tr };
  }
  if (!cache[key]) {
    const sim = runUntil(level, (s) => s.t > 4.2 && truckButtonsOf(s.snapshot()).some((b) => b.mode === mode && (mode !== 'processFill' || b.progress >= 0.45)), 300);
    const snap = sim.snapshot();
    snap.timeLeft = 95;
    cache[key] = { snap, t: sim.t, found: truckButtonsOf(snap).some((b) => b.mode === mode) };
  }
  return cache[key];
}
// -> {frames:[[snapshot, events, ctx]...]}; unlockState forces the state of the unlock buttons, truckState picks a real
// sim frame where a truck shows that mode (preview switchers)
// preview frames + a demo snapshot.taskBar built from level.taskBar (replaces the sim's, which is mostly empty in a short preview)
export const TASKBAR_CARD_STATES = ['normal', 'done'];
export const TASKBAR_MS_STATES = ['locked', 'reached', 'claimed'];
// tb = {card: 'normal' | 'done' (default: done in the 'reward' scenario), ms: null (mixed) | 'locked' | 'reached' | 'claimed'}
export function previewFrames(level, scenario = 'play', unlockState = null, truckState = null, tb = null) {
  const frames = previewFramesBase(level, scenario, unlockState, truckState);
  if (!taskBarOn(level) || scenario === 'end') return frames;
  // demo in the sim's shape: 4 tasks done; one task in progress ('normal') or completed-unclaimed ('done',
  // with the first-time hand on the first card) plus the static 2nd card; milestone 3 claimed, 6 and 9 locked unless tb.ms forces one state on all
  const cfg = level.taskBar, tasks = cfg.tasks || [], form = (tb && tb.card) || (scenario === 'reward' ? 'done' : 'normal'), isDone = form === 'done';
  const vis = [0].filter(() => tasks.length).map((i) => { const t = tasks[i % tasks.length]; return { ...t, index: i, cycle: 0, progress: isDone ? t.target || 0 : (t.target || 0) * 0.5, completed: isDone, claimed: false }; }); // ONE task; the 2nd card is the static secondText
  const ms = (cfg.milestones || [{ at: 3, reward: 300 }, { at: 6, reward: 600 }, { at: 9, reward: 1000 }]).map((m) => ({ at: m.at, reward: m.reward, claimed: m.at <= 3, ...(tb && tb.ms ? { state: tb.ms } : {}) }));
  const snapTb = { enabled: true, totalSlots: cfg.totalSlots, done: 4, active: 0, tasks, visible: vis, secondText: cfg.secondText || '', milestones: ms, hand: isDone ? 0 : null };
  return frames.map(([s, ev, ctx]) => [{ ...s, taskBar: snapTb }, ev, ctx]); // always the demo: the sim bar is mostly empty
}
function previewFramesBase(level, scenario = 'play', unlockState = null, truckState = null) {
  if (truckState && scenario !== 'end') {
    const memoT = memo.get(level) || {};
    if (!memo.has(level)) memo.set(level, memoT);
    const f = truckFrame(level, memoT, truckState);
    let frames = [[f.snap, [], { t: f.t, instant: true }]];
    if (unlockState) frames = forceUnlock(frames, unlockState);
    return frames;
  }
  const key = level;
  let cache = memo.get(key);
  if (!cache) { cache = {}; memo.set(key, cache); if (memo.size > 6) memo.delete(memo.keys().next().value); }
  let frames;
  if (scenario === 'end') {
    if (!cache.end) { const sim = runUntil(level, () => false, 400); const s = sim.snapshot(); cache.end = [[s, [], { t: sim.t, ended: true, endCard: { show: true, t: 2, reason: sim.result ? sim.result.reason : 'completed', cash: s.cash } }]]; }
    frames = cache.end;
  } else if (scenario === 'collect') {
    if (!cache.collect) { const sim = runUntil(level, collectPred); cache.collect = [[sim.snapshot(), [], { t: sim.t }]]; }
    frames = cache.collect;
  } else if (scenario === 'reward') {
    if (!cache.reward) {
      const sim = runUntil(level, collectPred);
      const f0 = [sim.snapshot(), [], { t: sim.t }];
      sim.drainEvents();
      const cb = truckButtonsOf(f0[0]).find((b) => b.mode === 'collect');
      const r = cb ? sim.cmd.tap('truck.' + cb.id) : null;
      sim.step();
      cache.reward = [f0, [sim.snapshot(), sim.drainEvents(), { t: sim.t }]];
    }
    frames = cache.reward;
  } else {
    if (!cache.play) {
      // truck loading (wait hint) + a parked truck whose button the tutorial points at, timer visible
      const sim = runUntil(level, (s) => s.t > 8 && (s.snapshot().trucks || []).some((t) => t.state === 'servicing') && truckButtonsOf(s.snapshot()).some((b) => b.mode === 'ready' || b.mode === 'busy'), 160);
      const s = sim.snapshot();
      s.timeLeft = 95;
      const tb = autoTruckButton(s);
      s.tutorial = { step: 1, total: 3, target: tb ? 'truck.' + tb.id : 'truck.auto', text: 'Tap the plane to send it to the gate', done: false, kind: 'dispatch' };
      cache.play = [[s, [], { t: sim.t, ctaVisible: true }]]; // ThoMoc: no outro Upgrade button in the airport
    }
    frames = cache.play;
  }
  if (!unlockState || scenario === 'end') return frames;
  return forceUnlock(frames, unlockState);
}
function forceUnlock(frames, unlockState) {
  return frames.map(([s, ev, ctx]) => {
    const c = JSON.parse(JSON.stringify(s));
    let any = false;
    // 'locked' (khóa) = prerequisite not met (prereq:false); 'poor' (chưa đủ tiền) = the sim's 'locked' (docs/UI.md §8)
    // confirm: launcher + its confirm open (Unity two-step); unlocking: build running; guided: tutorial hint on it
    const force = (b) => {
      b.state = unlockState === 'guided' ? 'affordable' : unlockState; b.hint = unlockState === 'guided';
      b.enabled = ['affordable', 'guided', 'confirm'].includes(unlockState); b.visible = true;
      if (unlockState === 'locked') { b.state = 'locked'; b.prereq = false; b.reason = 'prereq'; }
      // UNLOCK: 'poor' = the sim's real 'locked' (turn reached, cash < cost): reason 'cash', not tappable, no hand on it
      if (unlockState === 'poor') { b.state = 'locked'; b.prereq = true; b.reason = 'cash'; b.enabled = false; b.hint = false; }
      if (unlockState !== 'poor' && unlockState !== 'locked') b.reason = b.reason === 'cash' || b.reason === 'prereq' ? null : b.reason;
    };
    const one = unlockState === 'confirm'; // only one confirm can be open (PAUnlockButtonPresenter._opened)
    for (const b of c.buttons || []) if (b.kind === 'unlock' && b.visible && !(one && any)) { force(b); any = true; }
    if (!any) { const b = (c.buttons || []).find((x) => x.kind === 'unlock'); if (b) { b.visible = true; force(b); } }
    if (unlockState === 'guided') c.tutorial = { ...c.tutorial, target: (c.buttons.find((b) => b.kind === 'unlock' && b.visible) || {}).id || null };
    // the hand never sits on a dimmed launcher; its text says what to wait for (sim: tutorialSnap)
    if (unlockState === 'poor' && c.tutorial && c.tutorial.target && c.buttons.some((b) => b.id === c.tutorial.target && b.state === 'locked')) {
      const b = c.buttons.find((x) => x.id === c.tutorial.target);
      c.tutorial = { ...c.tutorial, target: null, tap: null, text: 'Need $' + Math.max(0, b.cost - (c.cash || 0)) };
    }
    return [c, ev, ctx];
  });
}
