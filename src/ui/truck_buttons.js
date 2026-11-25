// UIBTN (CONTRACTS_V4): per-truck world buttons, pure helpers shared by createUI, the runtime (taps, camera guide), the UI
// editor preview and the tests. No DOM.
//
// truckButtonsOf(snapshot) -> [{id, mode, enabled, guided, cargo, required, machineId, reward, anchor, legacy, state}]
//   mode: 'ready' | 'busy' | 'collect' | 'loading' | 'emoji' | 'hidden' ('emoji' = truck state 'emoji': the no-slot angry emoji, not tappable)
//   - V4 snapshot: snapshot.trucks[i].button (owner TRUCKBTN) is used as is; a servicing truck with mode 'hidden' is
//     reported as 'loading' (Unity shows NO button then; the theme decides whether the optional ring marker is drawn,
//     it is never tappable).
//   - Older snapshot (no trucks[].button, a global 'dispatch' entry in snapshot.buttons): derived so the studio keeps
//     working until the new sim lands. Only the truck the legacy command would act on is 'ready' (tap('dispatch') can only
//     dispatch that one, so showing other trucks as ready would make a tap command the wrong truck); other parked trucks
//     are 'busy'; a truck at the sawmill with state 'ready'/'readyToCollect' is 'collect'.
// Unity reference: PATruckController.UpdateVisuals() buttonMode 0 hidden / 1 busy / 2 ready / 3 collect.
export const TRUCK_MODES = ['ready', 'busy', 'collect', 'processFill', 'loading', 'emoji'];
export const TRUCK_TAP_PREFIX = 'truck.';
export const truckButtonId = (truckId) => TRUCK_TAP_PREFIX + truckId;
export const truckIdOf = (btnId) => (typeof btnId === 'string' && btnId.startsWith(TRUCK_TAP_PREFIX) ? btnId.slice(TRUCK_TAP_PREFIX.length) : null);

const SERVICING = new Set(['servicing', 'loading', 'finalizing']);
const COLLECT = new Set(['ready', 'readyToCollect']);

export function isV4Snapshot(snap) {
  return !!(snap && (snap.trucks || []).some((t) => t && t.button && typeof t.button === 'object'));
}

export function truckButtonsOf(snap) {
  if (!snap) return [];
  const trucks = snap.trucks || [];
  const v4 = isV4Snapshot(snap) || !(snap.buttons || []).some((b) => b.id === 'dispatch');
  const legacy = (snap.buttons || []).find((b) => b.id === 'dispatch') || null;
  const tut = snap.tutorial || {};
  const out = [];
  for (const t of trucks) {
    const base = { id: t.id, state: t.state, cargo: t.cargo ?? 0, required: t.required ?? 0, machineId: t.machineId ?? null, reward: 0, anchor: null, guided: false, enabled: false };
    if (v4) {
      const b = t.button || {};
      let mode = ['ready', 'busy', 'collect', 'processFill'].includes(b.mode) ? b.mode : 'hidden';
      if (mode === 'hidden' && !('progress' in b) && SERVICING.has(t.state)) mode = 'loading';
      if (mode === 'hidden' && t.state === 'emoji') mode = 'emoji';
      out.push({ ...base, ...b, id: t.id, mode, enabled: mode === 'ready' || mode === 'collect' ? b.enabled !== false : false,
        guided: !!b.guided && (mode === 'ready' || mode === 'collect'), cargo: b.cargo ?? base.cargo, required: b.required ?? base.required,
        reward: +b.reward || 0, anchor: Array.isArray(b.anchor) ? b.anchor : null, legacy: false });
      continue;
    }
    let mode = 'hidden';
    const isTarget = !!legacy && legacy.targetId === t.id && legacy.enabled !== false && !!legacy.mode;
    if (COLLECT.has(t.state)) mode = 'collect';
    else if (t.state === 'waiting') mode = isTarget && legacy.mode !== 'collect' ? 'ready' : 'busy';
    else if (SERVICING.has(t.state)) mode = 'loading';
    else if (t.state === 'emoji') mode = 'emoji';
    const guided = isTarget && (legacy.state === 'guided' || legacy.hint || tut.target === 'dispatch') && (mode === 'ready' || mode === 'collect');
    out.push({ ...base, mode, enabled: (mode === 'ready' && isTarget) || (mode === 'collect' && isTarget), guided, legacy: true });
  }
  return out;
}

// The truck button the tutorial / bot should act on (contract alias 'dispatch' / 'truck.auto'): guided first, then a
// collect, then a ready one. -> button or null
export function autoTruckButton(snap) {
  const list = truckButtonsOf(snap).filter((b) => b.enabled);
  return list.find((b) => b.guided) || list.find((b) => b.mode === 'collect') || list.find((b) => b.mode === 'ready') || null;
}

// Resolve a tutorial target to a UI element id: 'dispatch' | 'truck.auto' -> the guided (else auto) truck button,
// 'truck.<id>' as is, an unlock id with its confirm open -> '<id>.confirm'.
export function tutorialElementId(snap, target) {
  if (!target) return null;
  // V4 sim: tutorial.tap = the exact command the hand asks for ('unlock.N.confirm' once open, 'truck.<id>')
  const tap = snap && snap.tutorial && snap.tutorial.target === target ? snap.tutorial.tap : null;
  if (typeof tap === 'string' && (tap.startsWith('truck.') || /^unlock\.\d+(\.confirm)?$/.test(tap))) return tap;
  if (target === 'dispatch' || target === 'truck.auto') {
    const g = truckButtonsOf(snap).find((b) => b.guided) || autoTruckButton(snap);
    return g ? truckButtonId(g.id) : null;
  }
  const ub = (snap.buttons || []).find((b) => b.id === target);
  if (ub && ub.state === 'confirm') return target + '.confirm';
  return target;
}
