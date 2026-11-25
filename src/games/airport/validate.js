// validateAirportLevel(level) -> Issue[] (pure). Issue = {id, severity:'error'|'warn', code, message, message_vi, ref}
// Same shape as the reference validateRiverLevel. Codes are stable (docs/SIM.md §Validator).
import { normalizeAirportLevel, layoutUsable, isPt, routeToSlot, routeSlotToGate, routeGateToExit } from './level.js';

export function validateAirportLevel(levelIn) {
  const L = normalizeAirportLevel(levelIn), P = L.params, LO = L.layout;
  const out = [];
  const add = (severity, code, en, vi, ref = null) => out.push({ id: `${code}:${ref ? `${ref.kind}:${ref.id}` : en}`, severity, code, message: en, message_vi: vi, ref });
  if (levelIn && levelIn.layout && !layoutUsable(levelIn.layout)) add('warn', 'airport.layout.fallback', 'layout unusable: the built-in Map4 fallback is used', 'layout hỏng: dùng layout Map4 dự phòng');
  for (const k of ['planeSpawnInterval', 'planeMoveSpeed', 'fuelWorkerMoveSpeed', 'moveTimeout', 'serviceAlignSpeed']) if (!(P[k] > 0)) add('error', 'airport.param.positive', `${k} must be > 0`, `${k} phải > 0`, { kind: 'param', id: k });
  for (const k of ['refuelDuration', 'startingCash', 'spawnClearDistance', 'planeSpacing', 'timeLimit', 'outroMove', 'outroHold']) if (!(P[k] >= 0)) add('error', 'airport.param.negative', `${k} must be >= 0`, `${k} phải >= 0`, { kind: 'param', id: k });
  if (!(P.entryBoostMul >= 1)) add('error', 'airport.param.boost', 'entryBoostMul must be >= 1', 'entryBoostMul phải >= 1', { kind: 'param', id: 'entryBoostMul' });
  if (!(P.entryBoostDecay > 0)) add('error', 'airport.param.positive', 'entryBoostDecay must be > 0', 'entryBoostDecay phải > 0', { kind: 'param', id: 'entryBoostDecay' });
  if (!(P.maxActivePlanes >= 1 && P.maxActivePlanes <= 8)) add('error', 'airport.param.max_planes', 'maxActivePlanes must be 1..8', 'số máy bay tối đa phải 1..8', { kind: 'param', id: 'maxActivePlanes' });
  if (!(P.rewardPerPlane >= 1)) add('error', 'airport.param.reward', 'rewardPerPlane must be >= 1', 'tiền mỗi máy bay phải >= 1', { kind: 'param', id: 'rewardPerPlane' });
  for (const k of ['slotUnlockCosts', 'gateUnlockCosts']) if (!Array.isArray(P[k]) || P[k].some((c) => !(c >= 0))) add('error', 'airport.param.costs', `${k} must be a list of costs >= 0`, `${k} phải là danh sách giá >= 0`, { kind: 'param', id: k });
  if (P.timeLimit > 0 && P.timeLimit < 20) add('warn', 'airport.param.time_short', 'timeLimit under 20 s: a player cannot finish', 'giới hạn thời gian dưới 20 s: không kịp chơi xong', { kind: 'param', id: 'timeLimit' });
  if (L.taskBar) { // TASKBAR (docs/TASKBAR.md): checked only when the key is present
    const T = L.taskBar, tasks = T.tasks, ref = { kind: 'config', id: 'taskBar' };
    if (!(Number.isFinite(T.totalSlots) && T.totalSlots > tasks.length)) add('warn', 'taskBar.slots', `taskBar.totalSlots (${T.totalSlots}) must be > the number of tasks (${tasks.length}); the bar shows ${tasks.length + 1}`, `totalSlots (${T.totalSlots}) phải > số nhiệm vụ (${tasks.length}); thanh hiện ${tasks.length + 1}`, ref);
    for (const m of T.milestones) {
      if (!(Number.isInteger(m.at) && m.at >= 1)) add('error', 'taskBar.range', `taskBar milestone at must be an integer >= 1 (got ${m.at})`, `mốc nhiệm vụ phải là số nguyên >= 1 (nhận ${m.at})`, ref);
      else if (m.at > T.totalSlots) add('warn', 'taskBar.milestone_slots', `taskBar milestone at ${m.at} is beyond totalSlots (${T.totalSlots}): no marker on the bar`, `mốc ${m.at} vượt totalSlots (${T.totalSlots}): không có dấu trên thanh`, ref);
      if (!(Number.isFinite(m.reward) && m.reward >= 0)) add('error', 'taskBar.range', `taskBar milestone ${m.at}: reward must be >= 0`, `mốc ${m.at}: thưởng phải >= 0`, ref);
    }
    for (const k of ['targetMult', 'rewardMult']) if (!(Number.isFinite(T.repeat[k]) && T.repeat[k] >= 1)) add('error', 'taskBar.range', `taskBar.repeat.${k} must be >= 1`, `taskBar.repeat.${k} phải >= 1`, ref);
    const avail = L.layout.slots.length + L.layout.gates.length - [...L.layout.slots.map((_, i) => P.slotUnlockedByDefault?.[i] ?? i === 0), ...L.layout.gates.map((_, i) => !!P.gateUnlockedByDefault?.[i])].filter(Boolean).length;
    const need = tasks.filter((t) => t.kind === 'unlock').reduce((a, t) => a + (t.target || 0), 0);
    if (need > avail) add('warn', 'taskBar.unlock_impossible', `taskBar unlock tasks need ${need} unlocks but the level has only ${avail}: the last unlock task cannot complete`, `nhiệm vụ mở khóa cần ${need} lần mở nhưng chỉ còn ${avail}: nhiệm vụ cuối không hoàn thành được`, ref);
  }
  const trunkOk = (t) => Array.isArray(t) && t.every(isPt);
  if (!trunkOk(LO.entryTrunk)) add('error', 'airport.route.bad_point', 'entryTrunk has a bad point', 'entryTrunk có điểm hỏng', { kind: 'route', id: 'entryTrunk' });
  if (!trunkOk(LO.serviceTrunk)) add('error', 'airport.route.bad_point', 'serviceTrunk has a bad point', 'serviceTrunk có điểm hỏng', { kind: 'route', id: 'serviceTrunk' });
  if (!isPt(LO.exit)) add('warn', 'airport.route.no_exit', 'no exit point: planes vanish at the end of the service trunk', 'thiếu điểm Exit', { kind: 'route', id: 'exit' });
  if (out.some((x) => x.severity === 'error')) return out;
  LO.slots.forEach((s, i) => {
    if (!routeToSlot(LO, s)) add('warn', 'airport.route.slot_entry', `slot ${i}: no entry branch (plane flies straight)`, `chỗ đỗ ${i}: thiếu nhánh vào`, { kind: 'slot', id: s.id ?? i });
    LO.gates.forEach((g, j) => { if (!routeSlotToGate(LO, s, g)) add('warn', 'airport.route.slot_gate', `slot ${i} -> gate ${j}: no route (plane goes straight)`, `chỗ đỗ ${i} -> cổng ${j}: thiếu đường`, { kind: 'slot', id: s.id ?? i }); });
  });
  LO.gates.forEach((g, j) => {
    if (!routeGateToExit(LO, g)) add('warn', 'airport.route.gate_exit', `gate ${j}: no exit route`, `cổng ${j}: thiếu đường ra`, { kind: 'gate', id: g.id ?? j });
    if (g.hasWorker !== false && !isPt(g.idle)) add('warn', 'airport.gate.no_idle', `gate ${j}: no attendant idle point (uses the fuel point)`, `cổng ${j}: thiếu chỗ chờ nhân viên`, { kind: 'gate', id: g.id ?? j });
  });
  return out;
}
