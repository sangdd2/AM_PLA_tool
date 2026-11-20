// attachAirportFx(fxHost, level) (owner FXAUDIO, docs/FX.md): drives the fx_airport modules from the airport sim events in the
// real Map_1 view. Hook contract: docs/VIEW.md §1 (fxHost fields; the view calls onSimEvents / update / cameraOffset / dispose).
// View only: never touches the sim, so timing and digests are the same with effects on or off.
//
// Scale: Map_1's gameplay camera is ~440 m from the apron (planes ~30 px tall on a phone), the modules were tuned for a
// camera ~40 m away. All 3D modules live under one group scaled by S = camDist / (60 x PLANE_SCALE) x level.fx.size, so they read at the
// same screen size as in the demo; positions are passed in that group's local units (world / S). The celebration is
// camera-relative and stays unscaled.
import * as THREE from 'three';
import * as coinBurst from './coin_burst.js';
import * as fuelStream from './fuel_stream.js';
import * as takeoffFx from './takeoff.js';
import * as unlockReveal from './unlock_reveal.js';
import * as boardHop from './board_hop.js';
import * as celebration from './celebration.js';
import * as uiJuice from './ui_juice.js';
import { createSparks, EASE } from './core.js';
import { resolveFx } from './settings.js';

const MAX_GATES = 8;
// SCENE pass 2 applied Plane_01's Unity globalScale 1.7 (planes 1.7x bigger): effects shrink by the same factor to stay proportional
export const PLANE_SCALE = 1.7;

export function attachAirportFx(host, level = {}) {
  const { scene, hud } = host;
  const layoutGates = (level.layout && level.layout.gates) || [];
  const group = new THREE.Group();
  group.name = 'fx-airport';
  scene.add(group);
  let R = resolveFx(level.fx), M = null, S = 7;

  // ---- shared scratch (no allocation per frame) -------------------------------------------------------------------
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), fwd = new THREE.Vector3(), right = new THREE.Vector3(), upv = new THREE.Vector3();
  const wallet = new THREE.Vector3(), cameraOffset = new THREE.Vector3(), scaleM = new THREE.Matrix4();
  const proxy = new THREE.Object3D();          // take-off target (local units), follows the plane's matrix
  let proxyPlane = null, camDist = 440, trauma = 0, punchT = 9, punchAt = new THREE.Vector3(), time = 0;
  let combo = 0, lastCollect = -99, pending = 0, glintT = 0, lastSnap = null, demoFuel = null;
  const bounces = [];                          // {kind:'plane'|'worker', id, t, amp}

  function build() {
    const on = R.on, p = R.p;
    M = {
      coins: on.coinBurst ? coinBurst.create(group, p.coinBurst) : null,
      takeoff: on.takeoff ? takeoffFx.create(group, { ...p.takeoff, shake: 0 }) : null,
      unlock: on.unlockReveal ? unlockReveal.create(group, p.unlockReveal) : null,
      cele: on.celebration ? celebration.create(scene, p.celebration) : null,
      juice: on.uiJuice && hud ? uiJuice.create(hud, p.uiJuice) : null,
      misc: createSparks(group, { max: 96, gravity: -3, seed: 51 }),
      dust: createSparks(group, { max: 64, additive: false, gravity: 0.5, drag: 2.2, seed: 53 }),
      fuel: [], board: [],
    };
    // the view passes ctx.fxCoins = settings.on.coinBurst to src/ui, which then skips its own DOM coins (FX R1)
  }
  function teardown() {
    if (!M) return;
    for (const k of ['coins', 'takeoff', 'unlock', 'cele', 'juice', 'misc', 'dust']) if (M[k]) M[k].dispose();
    for (const f of M.fuel) if (f) f.dispose();
    for (const b of M.board) if (b) b.dispose();
    M = null;
  }
  build();

  // ---- helpers ----------------------------------------------------------------------------------------------------
  const X = () => R.p.extra;
  const local = (w, out = v1) => out.copy(w).multiplyScalar(1 / S);
  function planeWorld(id, out = v2) {
    const o = host.plane(id);
    if (o) return out.setFromMatrixPosition(o.matrix);
    const p = lastSnap && (lastSnap.planes || []).find((q) => q.id === id);
    return p ? out.set(p.pos[0], p.pos[1], -p.pos[2]) : null;
  }
  function workerWorld(gate, out) {
    const o = host.worker(gate);
    if (o) return out.setFromMatrixPosition(o.matrix);
    const g = layoutGates[gate];
    return g && g.station ? out.set(g.station[0], g.station[1], -g.station[2]) : null;
  }
  function px(world) {
    const cam = host.camera, p = v1.copy(world).project(cam), r = host.root;
    return { x: (p.x * 0.5 + 0.5) * r.clientWidth, y: (-p.y * 0.5 + 0.5) * r.clientHeight, ok: p.z < 1 };
  }
  // the visible wallet coin (view: UI doc `data-fx="coin"` in the sequence overlay, else the src/ui HUD money)
  const coinEl = () => (host.hudEl ? host.hudEl('coin') : hud && (hud.querySelector('[data-fx="coin"]') || hud.querySelector('[data-ui="money"]')));
  function walletPx() {
    const el = coinEl();
    if (!el) return null;
    const a = el.getBoundingClientRect(), b = host.root.getBoundingClientRect();
    if (!a.width) return null;
    return { x: a.left - b.left + a.width / 2, y: a.top - b.top + a.height / 2 };
  }
  const kick = (amount) => { trauma = Math.min(1, trauma + amount * X().shake); };
  const fuelOf = (gate) => {
    if (!R.on.fuelStream || gate < 0 || gate >= MAX_GATES) return null;
    return M.fuel[gate] || (M.fuel[gate] = fuelStream.create(group, R.p.fuelStream));
  };
  const boardOf = (gate) => {
    if (!R.on.boardHop || gate < 0 || gate >= MAX_GATES) return null;
    return M.board[gate] || (M.board[gate] = boardHop.create(group, { ...R.p.boardHop, size: R.p.boardHop.size * 0.45 }));   // people stay smaller than the plane
  };

  // ---- effects per event ------------------------------------------------------------------------------------------
  function collect(ev) {
    const w = planeWorld(ev.plane, new THREE.Vector3()) || (ev.pos ? new THREE.Vector3(ev.pos[0], ev.pos[1], -ev.pos[2]) : null);
    if (!w) return;
    const x = X(), amount = Math.round(ev.amount || 0);
    combo = x.combo && time - lastCollect <= x.comboWindow ? combo + 1 : 1;
    lastCollect = time;
    const s = px(v2.copy(w).setY(w.y + 4));
    if (M.juice && x.floatText && amount && s.ok) M.juice.floatText(s.x, s.y, '+$' + amount);
    if (M.juice && combo >= 2 && s.ok) {
      M.juice.floatText(s.x + 40, s.y - 50, 'x' + combo + '!', { color: '#ffd43b', size: R.p.uiJuice.floatSize * (1.2 + Math.min(4, combo) * 0.15) });
      if (x.screenBurst) M.juice.burst(s.x, s.y, { color: '#ffd43b', size: 180 + combo * 30 });
    }
    if (M.coins) {
      const n = Math.min(30, R.p.coinBurst.count + (combo - 1) * 2);
      const share = x.walletRoll ? amount / n : 0;
      if (x.walletRoll) pending += amount;
      let landed = 0;
      M.coins.burst(local(w, new THREE.Vector3()).setY(w.y / S + 0.6), {
        count: n, target: () => wallet,
        onArrive: () => {
          landed++;
          pending = Math.max(0, pending - (landed === n ? amount - share * (n - 1) : share));
          const el = coinEl();
          if (el && M.juice && (landed % 3 === 1 || landed === n)) M.juice.bump(el);
        },
      });
    }
  }
  function unlock(ev) {
    const list = ev.kind === 'gate' ? layoutGates : (level.layout && level.layout.slots) || [];
    const snapList = lastSnap ? (ev.kind === 'gate' ? lastSnap.gates : lastSnap.slots) || [] : [];
    const at = (snapList.find((q) => q.index === ev.index) || list[ev.index] || {}).pos;
    if (!at) return;
    const w = new THREE.Vector3(at[0], at[1] || 0, -at[2]);
    if (M.unlock) M.unlock.play(local(w, new THREE.Vector3()));
    const x = X();
    if (M.juice && x.screenBurst) { const s = px(w); if (s.ok) M.juice.burst(s.x, s.y, { color: x.burstColor, size: 320 }); }
    if (x.punch > 0) { punchT = 0; punchAt.copy(w); }
    kick(0.45);
    if (ev.kind === 'gate') bounces.push({ kind: 'worker', id: ev.index, t: -0.15, amp: 0.6 });
  }
  function takeoff(ev) {
    if (!M.takeoff) { kick(0.35); return; }
    const w = planeWorld(ev.plane);
    if (!w) return;
    proxyPlane = ev.plane; local(w, proxy.position);
    M.takeoff.follow(proxy);
    kick(0.35);
  }
  function park(ev) {
    if (!X().arrive) return;
    const w = planeWorld(ev.plane);
    if (!w) return;
    M.dust.emit(14, local(w), { speed: [1.5, 3.5], spread: 1.45, size: [0.7, 1.3], grow: 2.2, life: [0.5, 0.9], color: R.p.takeoff.dustColor, jitter: 1.6 });
    bounces.push({ kind: 'plane', id: ev.plane, t: 0, amp: 1 });
  }
  function fuelStart(ev) {
    const f = fuelOf(ev.gate);
    const pw = planeWorld(ev.plane, new THREE.Vector3());
    if (!f || !pw) return;
    const nozzle = workerWorld(ev.gate, new THREE.Vector3()) || pw.clone().add(v1.set(4, 0, 0));
    nozzle.y += 1.1;
    const tank = pw.clone(); tank.y += 1.6;
    tank.lerp(nozzle, 0.25);                            // wing root on the attendant's side, not the fuselage centre
    f.start(local(nozzle, new THREE.Vector3()), local(tank, new THREE.Vector3()), local(pw, new THREE.Vector3()));
  }
  function boardStart(ev) {
    const b = boardOf(ev.gate), pw = planeWorld(ev.plane, new THREE.Vector3());
    if (!b || !pw) return;
    const g = layoutGates[ev.gate], st = g && g.station ? new THREE.Vector3(g.station[0], 0, -g.station[2]) : pw.clone().add(v1.set(5, 0, 5));
    const dir = st.sub(v1.set(pw.x, 0, pw.z)).normalize();
    const queue = pw.clone().addScaledVector(dir, 14); queue.y = pw.y;
    const door = pw.clone().addScaledVector(dir, 2); door.y += 1.6;
    b.board(local(queue, new THREE.Vector3()), local(door, new THREE.Vector3()));
  }
  function goal() {
    if (M.cele) { M.cele.play(host.camera); }
    if (M.juice) M.juice.flash('#fff6d0');
    kick(0.3);
  }
  function end() { if (M.cele) M.cele.play(host.camera); if (M.juice && R.on.celebration) M.juice.rain(Math.round(R.p.celebration.confettiPerSec * 0.8)); }
  const ON = { cash_collect: collect, unlock, takeoff, plane_park: park, fuel_start: fuelStart, board_start: boardStart, goal, end,
    fuel_done: (ev) => { const f = M.fuel[ev.gate]; if (f) f.stop(); },
    cash_spawn: (ev) => { if (!X().glint) return; const w = planeWorld(ev.plane); if (w) M.misc.emit(16, local(w).setY(w.y / S + 1.2), { speed: [1.5, 3.5], size: [0.25, 0.45], life: [0.4, 0.8], colors: [0xfff3a0, 0xffd34d, 0xffffff] }); },
    plane_gone: (ev) => { if (proxyPlane === ev.plane) proxyPlane = null; } };

  // ---- per frame --------------------------------------------------------------------------------------------------
  function onSimEvents(events, snap) {
    lastSnap = snap;
    for (const ev of events) { const fn = ON[ev.type]; if (fn) fn(ev); }
  }
  function update(dt, snap) {
    if (snap) lastSnap = snap;
    time += dt;
    const cam = host.camera;
    // camera distance to the ground point under the view centre (scale + shake amplitude)
    cam.getWorldDirection(fwd);
    camDist = fwd.y < -0.05 ? Math.min(3000, cam.position.y / -fwd.y) : 440;
    S = Math.max(0.5, (camDist / (60 * PLANE_SCALE)) * R.size);
    group.scale.setScalar(S);
    group.updateMatrixWorld();
    // wallet target for the coins: HUD coin unprojected half way to the apron (local units)
    const wp = walletPx();
    if (wp) local(host.screenToWorld(wp.x, wp.y, camDist * 0.5), wallet);
    else local(v2.copy(cam.position).addScaledVector(fwd, camDist * 0.5), wallet);
    // take-off proxy rides with the plane
    if (proxyPlane != null) { const w = planeWorld(proxyPlane); if (w) local(w, proxy.position); }
    // fuel gauges follow the gate progress
    if (snap) for (const g of snap.gates || []) { const f = M.fuel[g.index]; if (f && g.progress != null) f.setProgress(g.progress); }
    if (demoFuel) { demoFuel.t += dt; demoFuel.f.setProgress(demoFuel.t / 2); if (demoFuel.t > 2) { demoFuel.f.stop(); demoFuel = null; } }
    // glint over planes waiting for a collect tap
    glintT += dt;
    if (X().glint && glintT > 0.7 && snap) {
      glintT = 0;
      for (const p of snap.planes || []) if (p.indicator === 'collect') M.misc.emit(3, v1.set(p.pos[0] / S, p.pos[1] / S + 1.4, -p.pos[2] / S), { speed: [0.6, 1.6], size: [0.3, 0.5], life: [0.5, 0.8], colors: [0xfff3a0, 0xffffff], gravity: 0.5, jitter: 1.2 });
    }
    // squash & stretch bounces on the view's actors (their matrix is re-posed by the view every frame)
    for (let i = bounces.length - 1; i >= 0; i--) {
      const b = bounces[i]; b.t += dt;
      const o = b.kind === 'plane' ? host.plane(b.id) : host.worker(b.id);
      const k = b.t / 0.55;
      if (k >= 1 || !o) { bounces.splice(i, 1); continue; }
      if (k < 0) continue;
      const s = b.kind === 'worker' ? 0.2 + 0.8 * EASE.outElastic(k) : 1;
      const sq = Math.sin(k * Math.PI * 2) * Math.exp(-k * 3) * 0.12 * b.amp;
      o.matrix.multiply(scaleM.makeScale(s * (1 + sq * 0.6), s * (1 - sq), s * (1 + sq * 0.6)));
      o.matrixWorldNeedsUpdate = true;
    }
    for (const k of ['coins', 'unlock', 'misc', 'dust']) if (M[k]) M[k].update(dt);
    if (M.takeoff) M.takeoff.update(dt);
    for (const f of M.fuel) if (f) f.update(dt, cam);
    for (const b of M.board) if (b) b.update(dt);
    if (M.cele) M.cele.update(dt);
    if (M.juice) M.juice.update(dt);
    // camera: trauma shake (take-off, unlock, goal) + punch-in toward the unlocked spot
    cameraOffset.set(0, 0, 0);
    trauma = Math.max(0, trauma - dt * 1.4);
    if (trauma > 0 && X().shake > 0) {
      const a = trauma * trauma * camDist * 0.006;
      right.set(1, 0, 0).applyQuaternion(cam.quaternion); upv.set(0, 1, 0).applyQuaternion(cam.quaternion);
      cameraOffset.addScaledVector(right, Math.sin(time * 53) * a).addScaledVector(upv, Math.sin(time * 41 + 1.3) * a * 0.8);
    }
    punchT += dt;
    if (punchT < 0.8 && X().punch > 0) {
      const k = punchT / 0.8, e = k < 0.25 ? EASE.outBack(k / 0.25) : 1 - EASE.inQuad((k - 0.25) / 0.75);
      cameraOffset.addScaledVector(v2.subVectors(punchAt, cam.position).normalize(), camDist * 0.06 * X().punch * e);
    }
  }

  // ---- studio: live params + "try" buttons (view only) ------------------------------------------------------------
  function set(fx) { teardown(); R = resolveFx(fx); pending = 0; bounces.length = 0; demoFuel = null; build(); }
  function preview(kind) {
    const s = lastSnap || {};
    const plane = (s.planes || [])[0];
    const pid = plane ? plane.id : null;
    if (kind === 'coins' || kind === 'combo') {
      if (pid == null) return false;
      const n = kind === 'combo' ? 3 : 1;
      for (let i = 0; i < n; i++) collect({ plane: pid, amount: 600 });
      return true;
    }
    if (kind === 'unlock') { const sl = (s.slots || []).find((q) => !q.unlocked) || (s.slots || [])[0]; if (!sl) return false; unlock({ kind: 'slot', index: sl.index }); return true; }
    if (kind === 'takeoff') { if (pid == null) return false; takeoff({ plane: pid }); return true; }
    if (kind === 'park') { if (pid == null) return false; park({ plane: pid }); return true; }
    if (kind === 'fuel') {
      const g = (s.gates || []).find((q) => q.unlocked) || (s.gates || [])[0];
      if (!g || pid == null) return false;
      const f = fuelOf(g.index); if (!f) return false;
      fuelStart({ gate: g.index, plane: pid }); demoFuel = { f, t: 0 }; return true;
    }
    if (kind === 'board') { const g = (s.gates || [])[0]; if (!g || pid == null) return false; boardStart({ gate: g.index, plane: pid }); return true; }
    if (kind === 'goal') { goal(); return true; }
    if (kind === 'end') { end(); return true; }
    return false;
  }
  function stats() {
    let fx = 0;
    group.traverse((o) => { if (o.visible && (o.isMesh || o.isPoints)) fx++; });
    return { scale: +S.toFixed(2), camDist: Math.round(camDist), objects: fx, pending, combo, preset: R.preset };
  }
  const api = {
    onSimEvents, update, cameraOffset, set, preview, stats, get settings() { return R; },
    // wallet value to show: the sim pays at once, the wallet fills as the coins land (= snap.cash at rest)
    walletCash: (snap) => Math.max(0, Math.round((snap ? snap.cash : 0) - pending)),
    dispose() { teardown(); group.removeFromParent(); if (host.root && host.root.__fx === api) delete host.root.__fx; },
  };
  if (host.root) host.root.__fx = api;           // studio panel / tests: container.firstChild.__fx
  return api;
}
