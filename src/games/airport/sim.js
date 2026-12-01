// createSim(level, {seed}) -> Sim for the 'airport' gameplay (Map4.unity, Assets/Script/Map4Flow). Pure, deterministic, DOM-free.
// Fixed step DT = 0.02 s, seeded RNG only (the plane pool pick, PAPlaneManager.cs:254), t = n*DT.
// Tick order = PAPlayableController.Tick: gates (fuel attendant move, refuel timers, ready) -> planes (move, align, timeouts)
// -> spawn timer. Input = sim.cmd.* applied at once between steps (Unity reads the tap in Update before Tick).
// Rules and numbers: docs/RULES.md, docs/ECONOMY.md. API, events, layout schema: docs/SIM.md.
import { routeSpeedOf } from './routes.js';
import { PLANE_MODELS } from './plane_models.js';
import { normalizeAirportLevel, pickCost, routeToSlot, routeSlotToGate, routeGateToExit, bypassRoute, yawOfQuat } from './level.js';

export const DT = 0.02;
const EPS = 1e-9;
const POOL_MAX = 8; // PAPlaneManager.MaxPlaneBufferSize
const r4 = (v) => Math.round(v * 1e4) / 1e4;
const v3 = (p) => [r4(p[0]), r4(p[1]), r4(p[2])];
const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const yawOf = (a, b) => (Math.atan2(b[0] - a[0], b[2] - a[2]) * 180) / Math.PI; // Unity yaw: 0 = +z, 90 = +x
const angDiff = (a, b) => { let d = (b - a) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; return d; };

// mulberry32 (same generator as the reference studio's src/shared/sim.js)
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashString(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

// ---- PAWaypointMover: follow a polyline (the layout's Bezier-sampled routes, 48 samples per curved leg, as Unity builds them)
// at `speed` (x mult once past boostFrom). Facing (yaw only, lockYRotationOnly): the current segment's direction (reversed while
// wp < reverseUntil), approached like Unity: Slerp by 1 - exp(-14 dt), then at most turnSpeed*dt deg (PAWaypointMover.Tick).
// boostFrom / reverseUntil are indexes in `pts`; leading points on the actor (< 0.01 m, DuplicatePointEpsilonSqr) are dropped.
const RESPONSIVENESS = 14; // PAWaypointMover.rotationResponsiveness default (no mover is serialized in Map4)
function moveAlong(a, pts, speed, { boostFrom = -1, mult = 1, launchTo = -1, launchMul = 1, launchDecay = 2, reverseUntil = -1, turnSpeed = 360, onArrive = null, faceStart = false } = {}) {
  const path = [];
  let prev = a.pos, boostAt = -1, revAt = 0, launchAt = 0, lTot = 0, lp = a.pos;
  for (let i = 0; i < pts.length; i++) {
    if (d3(prev, pts[i]) > 0.01) { path.push(pts[i]); prev = pts[i]; }
    if (i <= launchTo) { lTot += d3(lp, pts[i]); lp = pts[i]; }
    if (i === launchTo) launchAt = path.length; // launch boost while targeting a waypoint before this count
    if (i === boostFrom) boostAt = path.length;  // speed x mult once the actor targets a waypoint after this one
    if (i === reverseUntil) revAt = path.length; // the first leg is driven backwards (reverseOutOfSlot)
  }
  if (!path.length) { a.moving = false; return false; }
  if (faceStart && Math.hypot(path[0][0] - a.pos[0], path[0][2] - a.pos[2]) > 1e-6) a.yaw = yawOf(a.pos, path[0]); // spawn already pointing down the road (no swing from the SpawnPoint rotation)
  Object.assign(a, { path, wp: 0, seg0: [...a.pos], speed, mult, boostAt, reverseUntil: revAt, turnSpeed, onArrive, moving: true, launchAt: launchMul > 1 ? launchAt : 0, lTot, lDone: 0, launchMul, launchDecay });
  return true;
}
function speedOf(a) {
  let sp = a.boostAt >= 0 && a.wp >= a.boostAt ? a.speed * a.mult : a.speed;
  // launch boost: ease-out from launchMul down to 1 over the launch distance (u = share travelled; pure function of position -> deterministic)
  if (a.wp < a.launchAt && a.lTot > 0) sp *= 1 + (a.launchMul - 1) * Math.pow(Math.max(0, 1 - a.lDone / a.lTot), a.launchDecay);
  return sp;
}
function tickMover(a, dt) {
  if (!a.moving) { a.curSpeed = 0; return; }
  const sp = speedOf(a);
  let rem = sp * dt;
  const rem0 = rem;
  let dir = null, rev = false;
  while (rem > 0 && a.wp < a.path.length) {
    const tg = a.path[a.wp], d = d3(a.pos, tg);
    if (Math.hypot(tg[0] - a.seg0[0], tg[2] - a.seg0[2]) > 1e-6) { dir = yawOf(a.seg0, tg); rev = a.wp < a.reverseUntil; }
    if (rem >= d) { a.pos = [...tg]; a.seg0 = [...tg]; rem -= d; a.wp++; } else { const k = rem / d; a.pos = a.pos.map((v, i) => v + (tg[i] - v) * k); rem = 0; }
  }
  if (a.wp < a.path.length) { const tg = a.path[a.wp]; if (Math.hypot(tg[0] - a.seg0[0], tg[2] - a.seg0[2]) > 1e-6) { dir = yawOf(a.seg0, tg); rev = a.wp < a.reverseUntil; } }
  a.lDone += rem0 - rem;
  if (dir != null) {
    const want = dir + (rev ? 180 : 0), diff = angDiff(a.yaw, want), lim = a.turnSpeed * dt;
    a.yaw += Math.max(-lim, Math.min(lim, diff * (1 - Math.exp(-RESPONSIVENESS * dt))));
  }
  a.curSpeed = sp;
  if (a.wp >= a.path.length) { a.moving = false; a.curSpeed = 0; const cb = a.onArrive; a.onArrive = null; if (cb) cb(); }
}

export function createSim(levelIn, { seed = 1 } = {}) {
  const L = normalizeAirportLevel(levelIn);
  const P = L.params, LO = L.layout;
  const rand = rng(seed);
  const spd = (g) => P.planeMoveSpeed * routeSpeedOf(LO, g); // layout.routeSpeed[group]: per-route speed multiplier (Đường đi tab)
  const events = [];
  let n = 0;
  const S = { t: 0, phase: 'play', endReason: null, endAt: 0, revealed: false, cash: Math.max(0, P.startingCash | 0), done: false, result: null };
  S.earned = S.cash; // PAEconomyController.ResetWallet: totalEarned starts at the start cash
  const ledger = { rewards: 0, spent: 0, collected: 0, spawned: 0, bypassed: 0, taskRewards: 0 };
  const emit = (type, data = {}) => events.push({ t: r4(S.t), type, ...data });

  const WORKER_TURN = 540; // PAWaypointMover.turnSpeed default (added at runtime on MC_Worker)
  function stationYaw(d) { return yawOfQuat(d.fuelWorkerStation?.rot) ?? d.yaw ?? 0; }
  // ---- slots and gates (PAPlaneParkingSlot / PABoardingGate)
  const slots = LO.slots.map((d, i) => ({ i, d, unlocked: P.slotUnlockedByDefault?.[i] ?? i === 0, plane: null }));
  if (!slots.some((s) => s.unlocked)) slots[0].unlocked = true; // PAPlaneManager.ResetPlanes: slot 0 opens when none is
  const gates = LO.gates.map((d, i) => ({
    i, d, unlocked: !!P.gateUnlockedByDefault?.[i], reserved: 0, plane: null, fuelDone: false, refueling: false, timer: 0, ready: false, liftT: 0, liftDir: 0, retWorker: false, paintCnt: [0, 0, 0, 0, 0, 0],
    worker: d.hasWorker === false ? null : { pos: [...(d.station || d.idle || d.pos)], yaw: stationYaw(d), moving: false, curSpeed: 0, token: 0, at: 'station' },
  }));
  const fuelPoint = (g) => g.d.fuelPoint || g.d.pos;
  const idlePoint = (g) => g.d.idle || fuelPoint(g);

  const walkWorker = (g, target, label, onArrived) => {
    const w = g.worker, token = ++w.token;
    emit('worker_walk', { gate: g.i, to: label });
    const arrived = () => {
      if (token !== w.token) return;
      w.at = label;
      const look = g.plane ? g.plane.pos : g.d.pos;
      if (Math.hypot(look[0] - w.pos[0], look[2] - w.pos[2]) > 0.01) w.yaw = yawOf(w.pos, look);
      if (onArrived) onArrived();
    };
    w.at = 'walking';
    if (!moveAlong(w, [target], P.fuelWorkerMoveSpeed, { turnSpeed: WORKER_TURN, onArrive: arrived })) arrived();
  };
  const spawnWorker = (g) => { // PABoardingGate.SpawnWorker: appears at the station, runs to the idle spot
    if (!g.worker) return;
    g.worker.pos = [...(g.d.station || idlePoint(g))]; g.worker.yaw = stationYaw(g.d); g.worker.moving = false; g.worker.token++;
    if (g.unlocked) walkWorker(g, idlePoint(g), 'idle', null);
  };
  // PaintShop (docs/SIM.md): a gate with layout paint = {liftNode, liftPos, liftRise, smokeNodes, materials, paintDuration}. The worker rides the
  // lift up (liftT 0..1 over PAINT_LIFT_TIME), paints (refueling flag + timer reused as the progress ring), the plane gets a material, the lift lowers, then the worker walks back.
  const liftTime = (g) => g.d.paint?.liftDuration > 0 ? g.d.paint.liftDuration : P.paintLiftTime > 0 ? P.paintLiftTime : 1.5;
  const durOf = (g) => g.d.paint?.paintDuration ?? P.refuelDuration;
  const typeOf = (p) => (p.id - 1) % PLANE_MODELS.length;
  const startRefuel = (g) => {
    if (!g.plane || g.fuelDone) return;
    g.refueling = true; g.timer = 0;
    emit(g.d.paint ? 'paint_start' : 'fuel_start', { gate: g.i, plane: g.plane.id });
  };
  const lowerLift = (g) => { g.liftDir = -1; g.retWorker = true; };
  const tickLift = (g, dt) => {
    if (!g.d.paint || !g.liftDir) return;
    g.liftT = Math.min(1, Math.max(0, g.liftT + g.liftDir * dt / liftTime(g)));
    if (g.liftDir > 0 && g.liftT >= 1) { g.liftDir = 0; startRefuel(g); }
    else if (g.liftDir < 0 && g.liftT <= 0) {
      g.liftDir = 0;
      if (g.retWorker && g.worker) { g.retWorker = false; walkWorker(g, idlePoint(g), 'idle', null); }
    }
  };
  const startLift = (g) => { if (!g.plane || g.fuelDone) return; g.liftDir = 1; g.retWorker = false; emit('lift_up', { gate: g.i, plane: g.plane.id }); };
  const onLift = (g) => !!(g.d.paint && g.worker && g.worker.at === 'fuel' && !g.worker.moving);
  const beginService = (g, plane) => {
    Object.assign(g, { plane, fuelDone: false, refueling: false, timer: 0, ready: false });
    emit('board_start', { gate: g.i, plane: plane.id });
    if (!g.worker) { g.fuelDone = true; return; }
    if (g.d.paint) { if (onLift(g)) startLift(g); else walkWorker(g, fuelPoint(g), 'fuel', () => startLift(g)); return; }
    walkWorker(g, fuelPoint(g), 'fuel', () => startRefuel(g));
  };
  const clearService = (g) => Object.assign(g, { plane: null, fuelDone: false, refueling: false, timer: 0, ready: false });
  const releasePlane = (g, planeId) => {
    const was = g.plane && g.plane.id === planeId;
    if (g.reserved === planeId) g.reserved = 0;
    if (!was) return;
    const busy = !g.fuelDone;
    clearService(g);
    if (onLift(g)) { if (g.liftT > 0 || busy) lowerLift(g); }
    else if (busy && g.worker) walkWorker(g, idlePoint(g), 'idle', null);
  };
  const gateAvailable = (g) => g.unlocked && !(g.reserved > 0 || g.plane);
  const tickGate = (g, dt) => {
    if (!g.unlocked) return;
    if (g.worker) tickMover(g.worker, dt);
    tickLift(g, dt);
    if (!g.plane) return;
    if (g.refueling) {
      g.timer += dt;
      if (g.timer >= durOf(g) - EPS) {
        g.refueling = false; g.fuelDone = true;
        if (g.d.paint) {
          const t = typeOf(g.plane), mats = g.d.paint.materials?.[t] || [], n = g.paintCnt[t]++;
          g.plane.paintMat = mats.length ? mats[n % mats.length] : null;
          emit('paint_done', { gate: g.i, plane: g.plane.id, material: g.plane.paintMat });
          lowerLift(g);
        } else {
          emit('fuel_done', { gate: g.i, plane: g.plane.id });
          walkWorker(g, idlePoint(g), 'idle', null);
        }
      }
    }
    if (!g.ready && g.fuelDone) {
      g.ready = true;
      if (g.plane.state === 'Servicing') {
        g.plane.state = 'ReadyToLeave';
        emit('board_done', { gate: g.i, plane: g.plane.id });
        emit('cash_spawn', { gate: g.i, plane: g.plane.id, amount: P.rewardPerPlane, pos: v3(g.d.pos) });
      }
    }
  };

  // ---- planes (PAPlaneController) + pool (PAPlaneManager)
  const pool = [];
  let nextPlaneId = 1, seq = 0, spawnTimer = 0, spawning = false;
  const active = [];
  const makePlane = () => { if (pool.length >= POOL_MAX) return null; const p = { id: nextPlaneId++, state: 'Inactive', pos: [0, 0, 0], yaw: 0, moving: false }; pool.push(p); return p; };
  for (let i = 0; i < Math.min(POOL_MAX, Math.max(1, P.poolSize | 0)); i++) makePlane();
  const fromPool = () => {
    const free = pool.filter((p) => p.state === 'Inactive');
    return free.length ? free[Math.floor(rand() * free.length)] : makePlane();
  };
  const returnToPool = (p) => {
    if (p.slot) { if (p.slot.plane === p) p.slot.plane = null; }
    if (p.gate && !p.gateReleased) {
      if (p.state === 'MovingToGate') { if (p.gate.reserved === p.id && !p.gate.plane) p.gate.reserved = 0; }
      else if (['Servicing', 'ReadyToLeave', 'Leaving'].includes(p.state)) releasePlane(p.gate, p.id);
    }
    emit('plane_gone', { plane: p.id, seq: p.seq });
    Object.assign(p, { state: 'Inactive', slot: null, gate: null, moving: false, paintMat: null });
    const k = active.indexOf(p); if (k >= 0) active.splice(k, 1);
  };
  const activate = (p) => Object.assign(p, { seq: ++seq, pos: [...LO.entryTrunk[0] || LO.finalExit], yaw: LO.spawnYaw ?? 0, slot: null, gate: null, leg: null, gateReleased: false, aligning: null, emojiT: 0, timeout: P.moveTimeout, moving: false });
  // PAPlaneManager.HasPlaneOnSpawnRoad: ANY Entering / bypass / emoji plane blocks a spawn, wherever it is (so the real spawn rate is
// the entry trip time, not planeSpawnInterval). Studio param spawnClearDistance (m, 0 = Unity): only such planes within that distance of the SpawnPoint block.
const onRoadAtSpawn = () => active.some((p) => (p.state === 'Entering' || p.state === 'BypassingToEmoji' || p.state === 'ShowingEmoji') && !(P.spawnClearDistance > 0 && d3(p.pos, LO.entryTrunk[0] || LO.finalExit) >= P.spawnClearDistance));

  const enterWaiting = (p) => { p.state = 'Waiting'; p.alignTo = p.slot ? p.slot.d.yaw ?? null : null; emit('plane_park', { plane: p.id, slot: p.slot ? p.slot.i : null }); markFirstPark(); };
  const arriveGate = (p) => { // PAPlaneController.OnArrivedAtGate: turn to the service yaw, then start service
    if (p.state !== 'MovingToGate') return;
    p.aligning = p.gate.d.yaw ?? p.yaw;
  };
  const byp = bypassRoute(LO);

  const trySpawn = () => {
    if (!spawning || !slots.length) return false;
    const maxA = Math.min(POOL_MAX, Math.max(1, P.maxActivePlanes | 0));
    if (active.length >= maxA || onRoadAtSpawn()) return false;
    const slot = slots.find((s) => s.unlocked && !s.plane) || null;
    if (!slot && !byp.pts.length) return false;
    const p = fromPool();
    if (!p) return false;
    activate(p);
    if (slot) {
      const r = routeToSlot(LO, slot.d);
      p.slot = slot; slot.plane = p; p.state = 'Entering';
      const ok = moveAlong(p, r ? r.pts : [slot.d.pos], spd('toSlot'), { boostFrom: r ? r.boostFrom : -1, mult: P.entryBoost, launchTo: r ? r.launchTo : -1, launchMul: P.entryBoostMul, launchDecay: P.entryBoostDecay, turnSpeed: P.planeTurnSpeed, faceStart: true, onArrive: () => { if (p.state === 'Entering') enterWaiting(p); } });
      active.push(p);
      if (!ok) { returnToPool(p); return false; }
      ledger.spawned++;
      emit('plane_spawn', { plane: p.id, seq: p.seq, slot: slot.i, bypass: false });
      return true;
    }
    // no free slot: bypass the entry trunk, stop at the emoji point, then leave (PAPlaneController.SpawnBypassNoSlot)
    active.push(p);
    let ok;
    if (byp.stop >= 0) {
      p.state = 'BypassingToEmoji';
      ok = moveAlong(p, byp.pts.slice(0, byp.stop + 1), spd('bypass'), { boostFrom: byp.boostFrom <= byp.stop ? byp.boostFrom : -1, mult: P.entryBoost, launchTo: byp.stop, launchMul: P.entryBoostMul, launchDecay: P.entryBoostDecay, turnSpeed: P.planeTurnSpeed, faceStart: true, onArrive: () => { if (p.state === 'BypassingToEmoji') showEmoji(p); } });
    } else { p.state = 'Leaving'; ok = moveAlong(p, byp.pts, spd('bypass'), { boostFrom: byp.boostFrom, mult: P.entryBoost, launchTo: byp.pts.length - 1, launchMul: P.entryBoostMul, launchDecay: P.entryBoostDecay, turnSpeed: P.planeTurnSpeed, onArrive: () => { if (p.state === 'Leaving') returnToPool(p); } }); }
    if (!ok) { returnToPool(p); return false; }
    ledger.spawned++; ledger.bypassed++;
    emit('plane_spawn', { plane: p.id, seq: p.seq, slot: null, bypass: true });
    return true;
  };
  const showEmoji = (p) => { p.state = 'ShowingEmoji'; p.emojiT = P.emojiPauseDuration > 0.05 ? P.emojiPauseDuration : 1; emit('plane_emoji', { plane: p.id }); };
  const afterEmoji = (p) => {
    p.state = 'Leaving'; p.timeout = P.moveTimeout;
    const rest = byp.pts.slice(byp.stop + 1);
    const bf = byp.boostFrom > byp.stop ? byp.boostFrom - byp.stop - 1 : -1;
    if (!moveAlong(p, rest, spd('bypass'), { boostFrom: bf, mult: P.entryBoost, turnSpeed: P.planeTurnSpeed, onArrive: () => { if (p.state === 'Leaving') returnToPool(p); } })) returnToPool(p);
  };

  // ---- following distance (studio-only, params.planeSpacing; Unity has no plane-to-plane avoidance). A moving slot->gate / gate->exit plane
  // holds this tick when another moving plane on those legs is within spacing (+ both steps this tick) and sits in the corridor
  // (spacing either side) of the next spacing metres of ITS OWN remaining path: the plane behind never passes. When each is in the other's
  // corridor (merge / head-on / junction) the plane tapped later yields (prio, then id). A plane that waited more than SPACING_MAX_WAIT s on its
  // leg is released (no deadlock). Pure positions, no RNG.
  const SPACING_MAX_WAIT = 3;
  let prioSeq = 0;
  const onPathAhead = (a, pt, len, gap = P.planeSpacing) => { // is pt within gap of the next len metres of a's path?
    let x = a.pos[0], z = a.pos[2], s = 0;
    for (let i = a.wp; i < a.path.length && s <= len; i++) {
      const t = a.path[i], dx = t[0] - x, dz = t[2] - z, l2 = dx * dx + dz * dz, l = Math.sqrt(l2);
      const k = l2 > 1e-12 ? Math.max(0, Math.min(1, ((pt[0] - x) * dx + (pt[2] - z) * dz) / l2)) : 0;
      if (Math.hypot(pt[0] - x - dx * k, pt[2] - z - dz * k) <= gap && s + l * k <= len) return true;
      s += l; x = t[0]; z = t[2];
    }
    return false;
  };
  const holdForSpacing = (p, dt) => {
    const gap = P.planeSpacing;
    if (!(gap > 0) || !p.leg || p.waited > SPACING_MAX_WAIT) return false;
    for (const q of active) {
      if (q === p || !q.moving || !q.leg) continue;
      const len = gap + (speedOf(p) + (q.curSpeed || 0)) * dt;
      if (d3(p.pos, q.pos) >= len || !onPathAhead(p, q.pos, len)) continue;
      if (!onPathAhead(q, p.pos, len) || q.prio < p.prio || (q.prio === p.prio && q.id < p.id)) return true;
    }
    return false;
  };

  const dispatch = (p) => { // PAPlaneManager.TryDispatchWaitingPlane
    if (p.state !== 'Waiting') return false;
    const g = gates.find(gateAvailable);
    if (!g) return false;
    g.reserved = p.id;
    const slot = p.slot, r = routeSlotToGate(LO, slot.d, g.d);
    p.gate = g; slot.plane = null; p.slot = null;
    p.state = 'MovingToGate'; p.timeout = P.moveTimeout; p.aligning = null; p.leg = 'slotToGate'; p.prio = ++prioSeq; p.waited = 0;
    if (!moveAlong(p, r ? r.pts : [g.d.pos], spd('slotToGate'), { boostFrom: r ? r.boostFrom : -1, mult: P.serviceBoost, reverseUntil: r && slot.d.reverseOut !== false ? r.firstLeg : -1, turnSpeed: P.planeTurnSpeed, onArrive: () => arriveGate(p) })) {
      g.reserved = 0; returnToPool(p); return false;
    }
    if (spawning && spawnTimer > P.dispatchSpawnCap) spawnTimer = P.dispatchSpawnCap;
    emit('plane_dispatch', { plane: p.id, slot: slot.i, gate: g.i });
    return true;
  };
  const collect = (p) => { // PAGateController.TryCollect + PAPlaneController.BeginExit
    if (p.state !== 'ReadyToLeave' || !p.gate || p.gate.plane !== p) return false;
    const g = p.gate, amount = Math.max(0, P.rewardPerPlane | 0);
    if (amount > 0) { S.cash += amount; S.earned += amount; ledger.rewards += amount; }
    ledger.collected++;
    emit('cash_collect', { gate: g.i, plane: p.id, amount, cash: S.cash, pos: v3(g.d.pos) });
    p.state = 'Leaving'; p.timeout = P.moveTimeout; p.leg = 'gateToExit'; p.prio = ++prioSeq; p.waited = 0;
    p.gateReleased = true; releasePlane(g, p.id);
    emit('takeoff', { plane: p.id, gate: g.i });
    const r = routeGateToExit(LO, g.d);
    if (!r || !moveAlong(p, r.pts, spd('gateToExit'), { boostFrom: r.boostFrom, mult: P.serviceBoost, turnSpeed: P.planeTurnSpeed, onArrive: () => { if (p.state === 'Leaving') returnToPool(p); } })) returnToPool(p);
    tutorialOn('collect');
    return true;
  };

  const tickPlane = (p, dt) => {
    switch (p.state) {
      case 'Waiting': // visual turn to the slot yaw (does not block a tap)
        if (p.alignTo != null) { const d = angDiff(p.yaw, p.alignTo), st = P.serviceAlignSpeed * dt; if (Math.abs(d) <= st) { p.yaw = p.alignTo; p.alignTo = null; } else p.yaw += Math.sign(d) * st; }
        return;
      case 'ShowingEmoji': p.emojiT -= dt; if (p.emojiT <= 0) afterEmoji(p); return;
      case 'Servicing': case 'ReadyToLeave': return;
    }
    if (p.state === 'MovingToGate' && p.aligning != null) {
      const d = angDiff(p.yaw, p.aligning), st = P.serviceAlignSpeed * dt;
      if (Math.abs(d) > Math.max(st, 0.1)) { p.yaw += Math.sign(d) * st; return; }
      p.yaw = p.aligning; p.aligning = null;
      p.state = 'Servicing';
      emit('plane_at_gate', { plane: p.id, gate: p.gate.i });
      beginService(p.gate, p);
      return;
    }
    const before = p.state;
    if (p.moving) { if (holdForSpacing(p, dt)) { p.curSpeed = 0; p.waited += dt; return; } tickMover(p, dt); }
    if (p.state !== before || p.aligning != null) return;
    p.timeout -= dt; // safety timeout (PAPlaneController.Tick): the leg ends where the plane is
    if (p.timeout > 0) return;
    p.moving = false;
    emit('plane_timeout', { plane: p.id, state: p.state });
    if (p.state === 'Entering') enterWaiting(p);
    else if (p.state === 'BypassingToEmoji') showEmoji(p);
    else if (p.state === 'MovingToGate') arriveGate(p);
    else returnToPool(p);
  };

  // ---- unlocks (PAPlaneParkingSlot / PABoardingGate.TryPurchaseUnlock) and the end rule (PAPlayableController.HandleSomethingUnlocked)
  const listOf = (kind) => (kind === 'slot' ? slots : kind === 'gate' ? gates : null);
  const costOf = (kind, i) => pickCost(kind === 'slot' ? P.slotUnlockCosts : P.gateUnlockCosts, i);
  const prevOpen = (kind, i) => i <= 0 || !!listOf(kind)[i - 1]?.unlocked;
  // the unlock button shows only when locked, the previous one is open and the wallet covers the cost (PAUnlockButtonPresenter.CanShow)
  const canUnlock = (kind, i) => { const it = listOf(kind)?.[i]; return !!it && !it.unlocked && prevOpen(kind, i) && S.cash >= costOf(kind, i); };
  const nextLocked = (kind) => listOf(kind).findIndex((x) => !x.unlocked);
  const unlock = (kind, i) => {
    if (S.phase !== 'play' || !canUnlock(kind, i)) return false;
    const it = listOf(kind)[i], cost = costOf(kind, i);
    S.cash -= cost; ledger.spent += cost;
    it.unlocked = true; tb.unlocks++;
    emit('unlock', { kind, index: i, id: it.d.id, cost, cash: S.cash });
    if (kind === 'gate') spawnWorker(it);
    tutorialOn(kind);
    if (kind === 'slot' && spawning) trySpawn();
    if (nextLocked('gate') < 0 && nextLocked('slot') < 0) beginEnding('Completed');
    return true;
  };
  const beginEnding = (reason) => {
    if (S.phase !== 'play') return;
    S.phase = 'ending'; S.endReason = reason; spawning = false;
    S.endAt = S.t + Math.max(0, P.outroMove) + Math.max(0, P.outroHold);
    emit('goal', { reason, cash: S.cash, earned: S.earned, planes: ledger.collected });
  };

  // ---- TASKBAR (port of the LumberCity studio's level.taskBar): level.taskBar (enabled only). ONE task is active at a time (`slots`;
  // the 2nd card is static text, `secondText`). Progress = counter now - counter when it became active. Airport counters: earn = money from plane
  // payouts (ledger.rewards: start cash and task / milestone rewards excluded), trucks = planes serviced (collected), unlock = slots + gates bought.
  // A finished task is READY (frozen, no reward) until claimTask(index); the claim pays the reward and the next queue entry takes the slot.
  // `done` counts claimed tasks. repeat.enabled: endless queue (task i = base i % n, cycle floor(i / n), scaled by the multipliers). Milestones pay once at N claimed tasks.
  const TB = L.taskBar && L.taskBar.enabled && L.taskBar.tasks.length ? L.taskBar : null;
  const tb = { unlocks: 0, done: 0, next: 0, slots: [null], claimed: new Set(), handDone: false };
  const tbCount = (kind) => (kind === 'earn' ? ledger.rewards : kind === 'trucks' ? ledger.collected : tb.unlocks);
  function tbDef(i) { // task number i of the queue, or null when the queue has ended
    const n = TB.tasks.length, k = i % n, cy = Math.floor(i / n), t = TB.tasks[k], R = TB.repeat;
    if (cy > 0 && !(R && R.enabled)) return null;
    if (cy === 0) return { ...t, index: i, cycle: 0 };
    return { ...t, id: `${t.id}_c${cy}`, index: i, cycle: cy, target: Math.max(t.target + cy, Math.ceil(t.target * R.targetMult ** cy - 1e-9)), reward: Math.max(t.reward, Math.round(t.reward * R.rewardMult ** cy)) };
  }
  function tbFill() {
    for (let k = 0; k < tb.slots.length; k++) {
      if (tb.slots[k]) continue;
      const d = tbDef(tb.next);
      if (!d) return;
      tb.next += 1; tb.slots[k] = { d, base: tbCount(d.kind), ready: false };
    }
  }
  const tbProg = (sl) => Math.min(sl.d.target, Math.max(0, tbCount(sl.d.kind) - sl.base));
  const tbVis = (sl) => ({ id: sl.d.id, index: sl.d.index, cycle: sl.d.cycle, kind: sl.d.kind, target: sl.d.target, reward: sl.d.reward, progress: r4(tbProg(sl)), completed: sl.ready, claimed: false, cta: sl.d.cta, text: sl.d.text });
  const tbPay = (amount, source) => { if (amount > 0) { S.cash += amount; ledger.taskRewards += amount; emit('task.pay', { amount, source, cash: S.cash }); } };
  function tickTaskBar() {
    if (!TB) return;
    tbFill();
    for (const sl of tb.slots) {
      if (!sl || sl.ready || tbCount(sl.d.kind) - sl.base < sl.d.target - EPS) continue;
      sl.ready = true;
      emit('task.ready', { taskId: sl.d.id, index: sl.d.index });
    }
  }
  function claimTask(index) {
    if (!TB) return { ok: false, action: 'task.claim', reason: 'no_taskbar' };
    const k = tb.slots.findIndex((sl) => sl && sl.ready && sl.d.index === Number(index));
    if (k < 0) return { ok: false, action: 'task.claim', reason: 'not_ready', index: Number(index) };
    const d = tb.slots[k].d, reward = Math.round(d.reward);
    tb.slots[k] = null; tb.done += 1; tb.handDone = true;
    emit('task.complete', { taskId: d.id, index: d.index, cycle: d.cycle, kind: d.kind, reward, cta: d.cta });
    tbPay(reward, 'task');
    for (const [mi, m] of TB.milestones.entries()) {
      if (tb.done >= m.at && !tb.claimed.has(mi)) { tb.claimed.add(mi); emit('task.milestone', { at: m.at, reward: Math.round(m.reward) }); tbPay(Math.round(m.reward), 'milestone'); }
    }
    if (d.cta) emit('task.cta', { taskId: d.id, index: d.index });
    tickTaskBar(); // the refilled slot may already be done
    return { ok: true, action: 'task.claim', index: d.index, reward };
  }
  const tbSnap = () => ({
    totalSlots: Math.max(TB.totalSlots, TB.tasks.length + 1), done: tb.done, active: (tb.slots.find(Boolean) || { d: { index: tb.next } }).d.index,
    // base tasks (first cycle): claimed once taken from the queue and not in a slot any more; a ready one is completed, not claimed
    tasks: TB.tasks.map((t, k) => { const sl = tb.slots.find((x) => x && x.d.index === k), cl = k < tb.next && !sl; return { ...t, progress: r4(cl ? t.target : sl ? tbProg(sl) : 0), completed: cl || !!(sl && sl.ready), claimed: cl }; }),
    visible: tb.slots.filter(Boolean).map(tbVis), secondText: TB.secondText || '', secondDone: slots.filter((x) => x.unlocked).length + gates.filter((x) => x.unlocked).length, secondTotal: slots.length + gates.length, // 2nd card: slots + gates opened so far
    milestones: TB.milestones.map((m, i) => ({ at: m.at, reward: m.reward, claimed: tb.claimed.has(i) })),
    hand: tb.handDone ? null : (tb.slots.filter(Boolean).findIndex((sl) => sl.ready) >= 0 ? tb.slots.filter(Boolean).findIndex((sl) => sl.ready) : null), // first-time hand: index in `visible` of a ready card until the first claim
  });

  // ---- tutorial (PATutorialStep): dispatch -> collect -> unlock (one gate and one slot) -> done
  const TUT = ['dispatch', 'collect', 'unlock', 'done'];
  const tut = { step: 0, gate: false, slot: false };
  const setStep = (k) => { if (k > tut.step) { tut.step = k; emit('tutorial.step', { step: TUT[k] }); } };
  function tutorialOn(what) {
    if (what === 'collect' && tut.step < 2) setStep(2);
    if ((what === 'gate' || what === 'slot') && tut.step === 2) {
      tut[what] = true;
      if ((tut.gate || nextLocked('gate') < 0) && (tut.slot || nextLocked('slot') < 0)) setStep(3);
    }
  }
  const firstIn = (st) => active.find((p) => p.state === st) || null;
  const tutorialTarget = () => { // PATutorialStep.ResolveTarget (also advances dispatch -> collect)
    if (tut.step === 0) {
      if (nextLocked('gate') === 0) return { kind: 'gate_unlock', index: 0 };
      if (firstIn('MovingToGate') || firstIn('Servicing') || firstIn('ReadyToLeave')) setStep(1);
      else { const w = firstIn('Waiting'); return w ? { kind: 'plane', id: w.id } : null; }
    }
    if (tut.step === 1) { const r = firstIn('ReadyToLeave'); return r ? { kind: 'plane', id: r.id } : null; }
    if (tut.step === 2) {
      const g = tut.gate ? -1 : nextLocked('gate');
      if (g >= 0 && canUnlock('gate', g)) return { kind: 'gate_unlock', index: g };
      const s = tut.slot ? -1 : nextLocked('slot');
      if (s >= 0 && canUnlock('slot', s)) return { kind: 'slot_unlock', index: s };
    }
    return null;
  };
  // intro camera (PAIntroCamera): follows the first plane until introTime or it parks, then 1 s back; the hand hides meanwhile
  let introEnd = P.introTime + P.introMoveBack;
  function markFirstPark() { if (S.t < P.introTime && introEnd === P.introTime + P.introMoveBack) introEnd = S.t + P.introMoveBack; }

  // ---- start (PAPlayableController.Initialize + StartPlayable)
  for (const g of gates) spawnWorker(g);
  spawning = true; spawnTimer = 0; trySpawn(); tickTaskBar();
  let tgt = tutorialTarget();

  const planeView = (p) => {
    const ind = p.state === 'Waiting' ? (gates.some(gateAvailable) ? 'ready' : 'busy') : p.state === 'ReadyToLeave' ? 'collect' : null;
    return { id: p.id, seq: p.seq, state: p.state, pos: v3(p.pos), yaw: r4(p.yaw), speed: r4(p.moving ? p.curSpeed || 0 : 0), reversing: !!(p.moving && p.wp < p.reverseUntil), slot: p.slot ? p.slot.i : null, gate: p.gate ? p.gate.i : null,
      indicator: ind, tappable: ind != null, emoji: p.state === 'ShowingEmoji', progress: p.state === 'Servicing' && p.gate?.refueling ? r4(Math.min(1, p.gate.timer / Math.max(EPS, durOf(p.gate)))) : null,
      ...(p.paintMat ? { paintMat: p.paintMat } : {}) };
  };

  const sim = {
    level: L,
    get t() { return S.t; },
    get done() { return S.done; },
    get result() { return S.result; },
    get phase() { return S.done ? 'ended' : S.phase; },
    get cash() { return S.cash; },
    step(dt = DT) {
      if (dt !== DT) throw new Error(`airport sim: fixed step ${DT} only`);
      if (S.done) return;
      n++; S.t = n * DT;
      if (S.phase === 'play') {
        for (const g of gates) tickGate(g, DT);
        for (const p of [...active].reverse()) if (p.state !== 'Inactive') tickPlane(p, DT);
        if (spawning) { spawnTimer -= DT; if (spawnTimer <= 0) spawnTimer = trySpawn() ? P.planeSpawnInterval : P.spawnRetry; }
        tickTaskBar();
        if (TB && L.goal && L.goal.kind === 'taskBar' && tb.done >= TB.tasks.length) beginEnding('Completed'); // outro goal: every base task claimed
        if (P.timeLimit > 0 && S.t >= P.timeLimit - EPS) beginEnding('Timeout');
        tgt = tutorialTarget();
      } else if (S.phase === 'ending') { // the world freezes (Tick runs only while Playing); the outro camera runs
        if (!S.revealed && S.t >= S.endAt - Math.max(0, P.outroHold) - EPS) { S.revealed = true; emit('outro_reveal', {}); }
        if (S.t >= S.endAt - EPS) {
          S.done = true; S.phase = 'ended';
          S.result = { reason: S.endReason, cash: S.cash, earned: S.earned, planes: ledger.collected, t: r4(S.t) };
          emit('end', { reason: S.endReason, cta: true });
        }
      }
    },
    run(seconds) { const k = Math.round(seconds / DT); for (let i = 0; i < k && !S.done; i++) sim.step(DT); },
    cmd: {
      // tap a plane (3D raycast on PAPlaneController, PAPlayableController.ProcessPointerInput): Waiting -> dispatch, ReadyToLeave -> collect
      tapPlane(id) {
        if (S.phase !== 'play') return false;
        const p = active.find((x) => x.id === id);
        if (!p) return false;
        return p.state === 'Waiting' ? dispatch(p) : p.state === 'ReadyToLeave' ? collect(p) : false;
      },
      // tap a gate = tap its servicing plane
      tapGate(i) { const g = gates[i]; return !!(g && g.plane) && sim.cmd.tapPlane(g.plane.id); },
      unlock(kind, i) { return unlock(kind, i); },
      // claim a READY task card (HUD data-btn taskclaim.<index>)
      claimTask(index) { return S.phase === 'play' ? claimTask(index) : { ok: false, action: 'task.claim', reason: 'ended' }; },
    },
    drainEvents() { return events.splice(0); },
    snapshot() {
      return {
        t: r4(S.t), phase: sim.phase, cash: S.cash, earned: S.earned, planesServed: ledger.collected, endReason: S.endReason,
        intro: S.t < introEnd - EPS,
        planes: active.map(planeView),
        slots: slots.map((s) => ({ index: s.i, id: s.d.id, pos: v3(s.d.pos), yaw: s.d.yaw ?? 0, unlocked: s.unlocked, cost: costOf('slot', s.i), canUnlock: canUnlock('slot', s.i), plane: s.plane ? s.plane.id : null })),
        gates: gates.map((g) => ({
          index: g.i, id: g.d.id, pos: v3(g.d.pos), yaw: g.d.yaw ?? 0, unlocked: g.unlocked, cost: costOf('gate', g.i), canUnlock: canUnlock('gate', g.i),
          busy: !!(g.reserved || g.plane), plane: g.plane ? g.plane.id : null, refueling: g.refueling, fuelDone: g.fuelDone,
          progress: g.plane ? (g.fuelDone ? 1 : r4(Math.min(1, g.timer / Math.max(EPS, durOf(g))))) : 0,
          ...(g.d.paint ? { liftT: r4(g.liftT), painting: g.refueling } : {}),
          worker: g.worker && g.unlocked ? { pos: v3(onLift(g) ? [g.worker.pos[0], g.worker.pos[1] + g.d.paint.liftRise * g.liftT, g.worker.pos[2]] : g.worker.pos), yaw: r4(g.worker.yaw), speed: r4(g.worker.moving ? g.worker.curSpeed || 0 : 0), moving: g.worker.moving,
            state: g.refueling ? (g.d.paint ? 'painting' : 'refueling') : g.worker.moving ? 'walking' : 'idle', anim: g.refueling && !g.d.paint ? 'Refueling' : g.worker.moving ? 'Walking' : 'Idle', at: g.worker.at, hose: g.refueling && !g.d.paint } : null,
        })),
        ...(TB ? { taskBar: tbSnap() } : {}),
        tutorial: { step: TUT[tut.step], target: S.phase === 'play' && !(S.t < introEnd - EPS) ? tgt : null, done: tut.step >= 3 },
        hud: { cash: S.cash, goal: { unlocked: slots.filter((s) => s.unlocked).length + gates.filter((g) => g.unlocked).length, total: slots.length + gates.length } },
      };
    },
    digest() { return hashString(JSON.stringify(sim.snapshot())); },
    // invariants for tests: cash identity and counts
    audit() {
      return { cash: S.cash, startCash: Math.max(0, P.startingCash | 0), rewards: ledger.rewards, spent: ledger.spent, earned: S.earned,
        taskRewards: ledger.taskRewards, cashBalance: S.cash - (Math.max(0, P.startingCash | 0) + ledger.rewards + ledger.taskRewards - ledger.spent), collected: ledger.collected, spawned: ledger.spawned, bypassed: ledger.bypassed,
        active: active.length, pool: pool.length };
    },
  };
  return sim;
}
