// Ad rules of the airport playable (owner EDITOR, docs/EDITOR.md): tutorial steps, end card / CTA timing and the
// tracking events. Pure (no DOM, no THREE): fed with the sim snapshot, the sim events and the player's commands of each
// frame, so the Preview, the exported ad and the node tests run the very same logic.
//
// level.tutorial = { enabled, steps: [Step] }   (steps empty/missing -> DEFAULT_STEPS = Map4's PATutorialStep)
// Step = { id, text, target, hand, mask, textPos, trigger, done }
//   target  {kind:'auto'}                      the sim's own Map4 target (snap.tutorial.target)
//           {kind:'plane', which:'waiting'|'ready'|'any'}   first plane in that state
//           {kind:'gate'|'slot', index:<n>|'next'}           that gate/slot (its unlock button while locked)
//           {kind:'ui', id:'money'|'cta'|...}               a HUD element ([data-ui] / [data-btn])
//           {kind:'none'}                                    text only
//   hand    {style:'tap'|'point'|'none', anim:'tap'|'bounce'|'pulse'|'none', offset:[x,y] px, scale, rot deg}
//   mask    'none' | 'dim' (whole screen) | 'spot' (dim with a hole on the target)
//   trigger {type:'start'|'after'|'delay'|'event', delay s, event:'<sim event type>'}   when the step appears
//   done    {type:'tapPlane'|'collect'|'tapGate'|'unlock'|'cash'|'anyTap'|'time'|'event', kind, index, min, sec, event, count}
//
// level.config.ad.endCard = { afterSeconds, afterTaps, tap:'card'|'button' }: the end card shows at the end of the game
// (goal = every slot and gate bought, fail = params.timeLimit ran out) or earlier after N s / N taps (earliest wins)
export const TARGET_KINDS = ['auto', 'plane', 'gate', 'slot', 'ui', 'none'];
export const DONE_TYPES = ['tapPlane', 'collect', 'tapGate', 'unlock', 'cash', 'anyTap', 'time', 'event'];
export const TRIGGER_TYPES = ['start', 'after', 'delay', 'event'];
export const HAND_STYLES = ['tap', 'point', 'none'];
export const HAND_ANIMS = ['tap', 'bounce', 'pulse', 'none'];
export const MASKS = ['none', 'dim', 'spot'];
// sim events a trigger / condition can wait for (docs/SIM.md events; importing the gameplay module here would register it
// before the studio loader attaches its view)
export const SIM_EVENTS = ['plane_spawn', 'plane_park', 'plane_emoji', 'plane_dispatch', 'plane_at_gate', 'worker_walk', 'fuel_start', 'fuel_done', 'board_done', 'cash_spawn', 'cash_collect', 'takeoff', 'plane_gone', 'unlock', 'goal'];
export const TRACK_EVENTS = ['game_start', 'first_interaction', 'tutorial_step', 'tutorial_done', 'unlock', 'goal', 'endcard', 'cta_click', 'end'];

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const num = (v, d) => (Number.isFinite(+v) ? +v : d);

// Map4 (docs/RULES.md §8): unlock gate 0 -> dispatch -> collect -> buy the next gate and slot -> 'Drag to view map' (timer step)
export const DEFAULT_STEPS = [
  { id: 'gate0', text: 'Tap to unlock the first gate', target: { kind: 'gate', index: 0 }, done: { type: 'unlock', kind: 'gate', index: 0 }, trigger: { type: 'start' }, skipIfDone: true },
  { id: 'dispatch', text: 'Tap the plane to send it to the gate', target: { kind: 'plane', which: 'waiting' }, done: { type: 'tapPlane' }, trigger: { type: 'after' } },
  { id: 'collect', text: 'Tap to collect the cash', target: { kind: 'plane', which: 'ready' }, done: { type: 'collect' }, trigger: { type: 'after' } },
  { id: 'gate1', text: 'Unlock another gate', target: { kind: 'gate', index: 'next' }, done: { type: 'unlock', kind: 'gate' }, trigger: { type: 'event', event: 'cash_collect' }, skipIfDone: true, waitAffordable: true },
  { id: 'slot1', text: 'Unlock another parking slot', target: { kind: 'slot', index: 'next' }, done: { type: 'unlock', kind: 'slot' }, trigger: { type: 'after' }, skipIfDone: true, waitAffordable: true },
  // text-only hint shown right after the previous (really last) step finished or was skipped, hides itself after done.sec
  { id: 'drag', text: 'Drag to view map', target: { kind: 'none' }, hand: { style: 'none' }, done: { type: 'time', sec: 2.5 }, trigger: { type: 'after' } },
];
const HAND0 = { style: 'tap', anim: 'tap', offset: [0, 0], scale: 1, rot: 0 };

export function normalizeStep(s, i = 0) {
  const x = isObj(s) ? s : {};
  const target = isObj(x.target) && TARGET_KINDS.includes(x.target.kind) ? { ...x.target } : { kind: 'auto' };
  const hand = { ...HAND0, ...(isObj(x.hand) ? x.hand : {}) };
  if (!Array.isArray(hand.offset) || hand.offset.length !== 2) hand.offset = [0, 0];
  const trigger = isObj(x.trigger) && TRIGGER_TYPES.includes(x.trigger.type) ? { ...x.trigger } : { type: i ? 'after' : 'start' };
  const done = isObj(x.done) && DONE_TYPES.includes(x.done.type) ? { ...x.done } : { type: 'anyTap' };
  return { ...x, id: String(x.id || `s${i + 1}`), text: typeof x.text === 'string' || isObj(x.text) ? x.text : '', target, hand,
    mask: MASKS.includes(x.mask) ? x.mask : 'none', textPos: ['auto', 'top', 'bottom'].includes(x.textPos) ? x.textPos : 'auto', trigger, done };
}
// steps the runtime plays: the level's own, else Map4's. tutorial.own + empty list (the editor deleted every step) = no tutorial
export function tutorialSteps(level) {
  const t = level && level.tutorial;
  const own = t && Array.isArray(t.steps) && (t.steps.length || t.own) ? t.steps : DEFAULT_STEPS;
  return own.map(normalizeStep);
}
export const tutorialOn = (level) => !(level && level.tutorial && level.tutorial.enabled === false) && !(level && level.config && level.config.ad && level.config.ad.showTutorial === false);

// level.tutorial.unlockGate: 'tutorial' (default: an unlock pin shows only while the active step targets it) | 'money' (Unity rule)
export const unlockGateMode = (level) => (level && level.tutorial && level.tutorial.unlockGate === 'money' ? 'money' : 'tutorial');

export function endCardRules(level) {
  const e = (level && level.config && level.config.ad && level.config.ad.endCard) || {};
  return { afterSeconds: Math.max(0, num(e.afterSeconds, 0)), afterTaps: Math.max(0, num(e.afterTaps, 0) | 0), tap: e.tap === 'button' ? 'button' : 'card' };
}

const listOf = (snap, kind) => (kind === 'gate' ? snap.gates : snap.slots) || [];
const nextLocked = (snap, kind) => { const x = listOf(snap, kind).find((g) => !g.unlocked); return x ? x.index : -1; };
// the resolved target of a step for this snapshot: {kind:'plane', id} | {kind:'gate'|'slot', index, locked} | {kind:'ui', id} | null
export function resolveTarget(step, snap) {
  const tg = step.target || { kind: 'auto' };
  if (tg.kind === 'none') return null;
  if (tg.kind === 'ui') return tg.id ? { kind: 'ui', id: String(tg.id) } : null;
  if (tg.kind === 'auto') {
    const a = snap.tutorial && snap.tutorial.target;
    if (!a) return null;
    if (a.kind === 'plane') return { kind: 'plane', id: a.id };
    const kind = a.kind === 'gate_unlock' ? 'gate' : 'slot';
    return { kind, index: a.index, locked: true };
  }
  if (tg.kind === 'plane') {
    const st = tg.which === 'ready' ? ['ReadyToLeave'] : tg.which === 'any' ? null : ['Waiting'];
    const p = (snap.planes || []).find((q) => (st ? st.includes(q.state) : q.state !== 'Inactive') && !(tg.which !== 'ready' && tg.which !== 'any' && q.indicator === 'busy'));
    // a waiting plane is a target only while a gate is free (the pin says 'Station busy' otherwise)
    return p ? { kind: 'plane', id: p.id } : null;
  }
  const idx = tg.index === 'next' || tg.index == null ? nextLocked(snap, tg.kind) : +tg.index;
  const x = listOf(snap, tg.kind).find((g) => g.index === idx);
  if (!x) return null;
  if (step.waitAffordable && !x.unlocked && !x.canUnlock) return null; // Map4: the hand waits until the button is shown
  return { kind: tg.kind, index: idx, locked: !x.unlocked };
}

// condition already true from the state alone (skipIfDone): an unlock already bought, enough cash
function satisfiedByState(done, snap) {
  if (done.type === 'unlock') {
    if (done.index != null && done.index !== 'next') { const x = listOf(snap, done.kind || 'gate').find((g) => g.index === +done.index); return !!(x && x.unlocked); }
    if (done.kind === 'gate' || done.kind === 'slot') return nextLocked(snap, done.kind) < 0;
  }
  if (done.type === 'cash') return (snap.cash || 0) >= num(done.min, 0);
  return false;
}

// one frame of progress for the active step's condition. evs = sim events, cmds = [{name, args, ok}]
function progressOf(done, snap, evs, cmds, tStep) {
  switch (done.type) {
    case 'tapPlane': return evs.filter((e) => e.type === 'plane_dispatch').length;
    case 'collect': return evs.filter((e) => e.type === 'cash_collect').length;
    case 'tapGate': return evs.filter((e) => e.type === 'cash_collect' && (done.index == null || e.gate === +done.index)).length;
    case 'unlock': return evs.filter((e) => e.type === 'unlock' && (!done.kind || done.kind === 'any' || e.kind === done.kind) && (done.index == null || done.index === 'next' || e.index === +done.index)).length;
    case 'event': return evs.filter((e) => e.type === done.event).length;
    case 'anyTap': return cmds.filter((c) => c.ok).length;
    default: return 0;
  }
}

// createAdRules(level) -> { frame(snap, t, evs, cmds) -> state, cta(source) -> bool (accepted), state }
// state = { step: index|-1, stepId, active (shown now), target (resolved), done (all finished),
//           endCard: bool, endReason, taps, track: [{name, data}] (events of THIS frame) }
export function createAdRules(level, { handover = 0 } = {}) {
  const steps = tutorialOn(level) ? tutorialSteps(level) : [];
  const ec = endCardRules(level);
  const gateMode = unlockGateMode(level);
  let i = 0, shownAt = null, waitFrom = 0, count = 0, eventSeen = false;
  let taps = 0, interacted = false, started = false, endCard = false, endReason = null, goal = false, ended = false;
  const state = { step: steps.length ? 0 : -1, stepId: steps[0] ? steps[0].id : null, active: false, target: null, done: !steps.length, endCard: false, endReason: null, taps: 0, track: [], steps };

  function finishStep(t, track) {
    track.push({ name: 'tutorial_step', data: { index: i, id: steps[i].id, of: steps.length } });
    i++; shownAt = null; waitFrom = t; count = 0; eventSeen = false;
    if (i >= steps.length) track.push({ name: 'tutorial_done', data: { steps: steps.length } });
  }
  function frame(snap, t, evs = [], cmds = []) {
    const track = [];
    if (!started) { started = true; track.push({ name: 'game_start', data: {} }); }
    for (const c of cmds) if (c.ok) { taps++; if (!interacted) { interacted = true; track.push({ name: 'first_interaction', data: { t: +t.toFixed(2), cmd: c.name } }); } }
    for (const e of evs) {
      if (e.type === 'unlock') track.push({ name: 'unlock', data: { kind: e.kind, index: e.index } });
      if (e.type === 'goal') { goal = true; track.push({ name: 'goal', data: { reason: e.reason } }); }
      if (e.type === 'end') ended = true;
    }
    if (snap.phase === 'ended') ended = true; // INTEGRATE: a fresh layer after a seek / fastForward past the end never sees the 'end' event
    // ---- tutorial
    const playing = !endCard && snap.phase === 'play' && t >= handover;
    let guard = 0;
    while (i < steps.length && guard++ < steps.length + 1) {
      const s = steps[i];
      if (shownAt === null) {
        const tr = s.trigger;
        if (tr.type === 'event' && evs.some((e) => e.type === tr.event)) eventSeen = true;
        const ready = tr.type === 'delay' ? t - waitFrom >= num(tr.delay, 0) : tr.type === 'event' ? eventSeen || (s.skipIfDone && satisfiedByState(s.done, snap)) : true;
        if (!ready || !playing) break;
        if (s.skipIfDone && satisfiedByState(s.done, snap)) { finishStep(t, track); continue; }
        shownAt = t; count = 0;
        break;
      }
      // active step: count this frame's progress
      count += progressOf(s.done, snap, evs, cmds, t - shownAt);
      const need = Math.max(1, num(s.done.count, 1) | 0);
      const ok = s.done.type === 'time' ? t - shownAt >= num(s.done.sec, 2) : s.done.type === 'cash' ? (snap.cash || 0) >= num(s.done.min, 0) : count >= need;
      if (ok) { finishStep(t, track); continue; }
      break;
    }
    const s = steps[i];
    state.step = s ? i : -1;
    state.stepId = s ? s.id : null;
    state.done = i >= steps.length;
    state.active = !!s && shownAt !== null && playing;
    state.target = state.active ? resolveTarget(s, snap) : null;
    // HUD unlock ids the view may show: array = only those (tutorial gating), null = Unity rule (previous unlocked + affordable)
    const tg = state.target, lst = tg && (tg.kind === 'gate' || tg.kind === 'slot') ? listOf(snap, tg.kind) : [];
    const gated = gateMode === 'tutorial' && !state.done;
    state.unlockShow = !gated ? null : tg && tg.locked && (lst.find((g) => !g.unlocked) || {}).index === tg.index ? [tg.kind === 'gate' ? 'unlock.1' : 'unlock.0'] : [];
    // ---- end card
    if (!endCard) {
      let why = null;
      if (ended) why = snap.endReason === 'Timeout' ? 'fail' : 'goal';
      else if (ec.afterSeconds > 0 && t >= ec.afterSeconds) why = 'time';
      else if (ec.afterTaps > 0 && taps >= ec.afterTaps) why = 'taps';
      if (why) { endCard = true; endReason = why; track.push({ name: 'endcard', data: { reason: why, t: +t.toFixed(2) } }); }
    }
    if (ended && !state._endSent) { state._endSent = true; track.push({ name: 'end', data: { reason: snap.endReason || null } }); }
    state.endCard = endCard; state.endReason = endReason; state.taps = taps; state.goal = goal; state.track = track;
    return state;
  }
  // CTA filter: 'endcard' = a tap anywhere on the card (refused when only the button opens the store)
  function cta(source) { return !(source === 'endcard' && ec.tap === 'button'); }
  return { frame, cta, state, steps, endCard: ec };
}
