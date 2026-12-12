// Airport game view (owner VIEW, docs/VIEW.md; the sim/rules are SIM's: src/games/airport/sim.js). descriptor.createGameView(level, ctx).
// Draws the Map4 scene graph (src/runtime/world.js), the actors of the sim snapshot (planes, fuel attendants with their
// Unity clips, locked / unlocked slot and gate visuals), the world-space bubbles of data/ui/map4.studio-ui.json (plane
// waiting / busy / servicing radial / collect / angry, unlock pin + price tag; src/ui/world_doc.js) and the HUD (src/ui
// createUI: cash, wait hint, end card). Reads snapshots only; player input goes to the sim through ctx.command (recorded
// by the host for seek/replay):
//   'truck.<planeId>' bubble or a 3D tap on a plane -> command('tapPlane', id); 'unlock.0' (next slot) / 'unlock.1' (next
//   gate) -> command('unlock', kind, i); a tap on a locked slot / gate in 3D = its unlock; the CTA / end card -> ctx.options.onCta.
// Camera: level.view.camera.gameplay; the sequence layer (src/runtime/sequence_play.js, EDITOR) poses view.camera for the
// intro / outro before update(): update() and resize() never re-apply the gameplay pose.
import { planeModel, liftPlane } from './plane_models.js';
import * as THREE from 'three';
import { noelConfig, decoratePlane, santaWorker, blink } from '../../runtime/noel.js';
import { createWorld, unityMatrix, unityTRS } from '../../runtime/world.js';
import { createUI, uiAssetsFromBank, uiAssetsFrom, chainAssets, mergeTheme, resolveTheme, overridesFor } from '../../ui/index.js';
import { createWorldDoc } from '../../ui/world_doc.js';
import { slotStackZ } from '../../ui/truck_pin.js';
import { dragPanDelta, dragYaw, clampRotatedPan } from '../../shared/camera_drag.js';
import { uiScale } from '../../ui/scaler.js';
import { getGameplay } from '../../shared/gameplay.js';
import { createWingTrails } from './wing_trails.js';
import { worldPose, placeholder } from './world.js';
import { createWorkerView } from './view_worker.js';
import { createProps } from './world_props.js';
import { createPaintShop } from './view_paint.js';
import { attachAirportFx } from '../../runtime/fx_airport/attach.js'; // FXAUDIO
import { docOf, docOn } from '../../playable/ui/airport_doc.js'; // level.ui.doc (UI tab edits) or the Map4 default

const D2R = Math.PI / 180;
const FAN_AXIS = new THREE.Vector3(0, 0, 1); // propeller spin axis in the fan node's frame (plane_01.glb)
// Unlock buttons sit at fixed world anchors (Map4.unity world canvases): the ParkingSlot canvas origin is the slot pos, each gate's
// Canvas (1..3) is raised 6.2 m (RectTransform anchoredPosition y) over the gate pos; the template offsets (pin 11.4 m ...) add on top.
const UNLOCK_CANVAS_LIFT = { slot: 0, gate: 6.2 };

function themeFor(level, options, orient = 'portrait') {
  const t = options.theme || level.ui?.theme || 'lumber_classic';
  const base = typeof t === 'string' ? (options.themes?.[t] || t) : t;
  const ov = overridesFor(level.ui, orient);
  return ov ? mergeTheme(resolveTheme(base), ov) : base;
}
const stringsFor = (level) => ({ ...(level.config?.ad?.ctaText ? { cta: level.config.ad.ctaText } : {}), ...(level.ui?.strings || {}) });

// gameplay camera (Unity): level.view.camera.gameplay, else the scene's Main Camera
export function gameplayCamera(level, env) {
  const c = level?.view?.camera?.gameplay;
  if (c && Array.isArray(c.pos)) return { pos: c.pos, rot: c.rot || [0, 0, 0], fov: c.fov || 15, quat: Array.isArray(c.rot) && c.rot.length === 4 };
  return { pos: [-250, 323, -110], rot: [0.39044833, 0.34682897, -0.161729, 0.8373192], fov: 40, quat: true }; // Map4.unity PAIntroCamera.gameplayPoint + gameplayFOV
}
export function setAirportFrustum(camera, level, aspect, orientation = aspect >= 1 ? 'landscape' : 'portrait') {
  const half = level.view?.layouts?.[orientation]?.orthoSize || level.view?.camera?.gameplay?.orthographicSize || 150;
  camera.top = half;
  camera.bottom = -half;
  camera.right = half * aspect;
  camera.left = -camera.right;
  camera.updateProjectionMatrix();
}

export function airportCamera(level, aspect, orientation) {
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.3, 4000);
  applyCamera(camera, gameplayCamera(level));
  setAirportFrustum(camera, level, aspect, orientation);
  camera.updateMatrixWorld();
  return camera;
}

export function applyCamera(camera, cam) {
  const m = cam.quat ? unityTRS(cam.pos, cam.rot) : unityMatrix(cam.pos, cam.rot);
  m.decompose(camera.position, camera.quaternion, new THREE.Vector3());
  camera.fov = cam.fov;
  camera.updateProjectionMatrix();
}

// sim snapshot -> the snapshot shape src/ui reads (money, trucks with button modes, unlock buttons, tutorial target)
export function uiSnapshot(s, reward = 0) {
  const tt = s.tutorial && s.tutorial.target;
  const ttTarget = tt && /_unlock$/.test(tt.kind) ? `${tt.kind.replace('_unlock', '')}${tt.index}` : null;
  let unlockTarget = null;
  const buttons = [];
  // HUD ids unlock.0 (next parking slot) and unlock.1 (next gate): the UI editor's elements and the layout know them;
  // targetId = 'slot<i>' / 'gate<i>' is the world anchor and what a tap buys
  for (const [k, kind] of [[0, 'slot'], [1, 'gate']]) {
    const list = kind === 'slot' ? s.slots || [] : s.gates || [];
    const next = list.find((x) => !x.unlocked); // one launcher per kind: the next locked one (PAAirportConfig order)
    if (!next) continue;
    const id = `unlock.${k}`, targetId = `${kind}${next.index}`;
    if (s.unlockShow !== undefined && (s.unlockShow ? !s.unlockShow.includes(id) : !next.canUnlock)) continue; // TUTORIAL: sequence layer gating (array = allowed ids, null = Unity rule), docs/TUTORIAL_GATING.md
    if (ttTarget === targetId) unlockTarget = id;
    buttons.push({ id, kind: 'unlock', targetId, cost: next.cost, visible: true, enabled: !!next.canUnlock,
      state: next.canUnlock ? 'affordable' : 'locked', prereq: true, hint: ttTarget === targetId });
  }
  return {
    t: s.t, phase: s.intro ? 'intro' : s.phase, cash: s.cash,
    trucks: (s.planes || []).map((p) => ({ id: String(p.id), slot: p.slot, gate: p.gate, state: p.emoji ? 'emoji' : p.state === 'Servicing' ? 'servicing' : 'moving', pos: p.pos,
      button: { mode: p.state === 'Servicing' && p.progress != null ? 'processFill' : p.indicator || 'hidden', enabled: !!p.tappable, guided: !!(tt && tt.kind === 'plane' && tt.id === p.id), progress: p.progress, reward,
        anchor: [p.pos[0], p.pos[1] + 6, p.pos[2]] } })), // pin tip 6 m above the plane (Unity world)
    buttons,
    ...(s.taskBar ? { taskBar: s.taskBar } : {}),
    tutorial: { target: tt ? (tt.kind === 'plane' ? `truck.${tt.id}` : unlockTarget) : null, done: !!(s.tutorial && s.tutorial.done) },
  };
}

// plane snapshot -> world bubble state (Bot_1 indicators: SlotP_mes = ready, SlotP_mes_Busy = busy, InWork = servicing
// radial fill, Done = collect, BillboardUI emoji = no free slot)
export function planeBubble(p) {
  if (p.emoji || p.state === 'ShowingEmoji') return 'emoji';
  if (p.state === 'Servicing' && p.progress != null && p.indicator !== 'collect') return 'servicing';
  if (p.indicator === 'ready' || p.indicator === 'busy' || p.indicator === 'collect') return p.indicator;
  return 'hidden';
}

export function createAirportView(level, ctx) {
  const { container, bank, env, options = {} } = ctx;
  const doc = container.ownerDocument;
  const root = doc.createElement('div');
  root.style.cssText = 'position:absolute;inset:0;overflow:hidden;touch-action:none;user-select:none';
  container.appendChild(root);
  const canvas = doc.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  root.appendChild(canvas);
  const hud = doc.createElement('div');
  hud.style.cssText = 'position:absolute;inset:0;pointer-events:none';
  root.appendChild(hud);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  const envCam = env?.graph?.environment?.camera;
  scene.background = new THREE.Color().setRGB(...(envCam?.background || [0.19, 0.3, 0.47]));
  const camera = airportCamera(level, 1);
  const renderCamera = camera.clone();
  const world = createWorld({ scene, level, bank, mode: 'play', env });
  const noelCfg = noelConfig(level); // null unless level.noel (Map_02_Noel)
  const paintNodes = new Set((level.layout?.gates || []).map((g) => g.paint?.liftNode).filter(Boolean));
  const props = createProps(world, scene, paintNodes); // the idle scissor loop skips the paint lifts (the sim drives them)
  const actors = new THREE.Group();
  actors.name = 'airport-actors';
  scene.add(actors);
  const layout = level.layout || {};

  // ---- slot / gate visuals: Unity toggles lockedVisual / unlockedVisual per slot and gate; the scene shows both ----
  const nodeObj = (id) => (id ? world.getNodeObject(id) : null);
  const visuals = { slot: (layout.slots || []).map((s) => [nodeObj(s.lockedVisual), nodeObj(s.unlockedVisual)]),
    gate: (layout.gates || []).map((g) => [nodeObj(g.lockedVisual), nodeObj(g.unlockedVisual)]) };
  const lockState = new Map();
  // the scene's static attendants' gas cans: shown on the animated attendant only while refueling (fuelHose path)
  const gasCans = (layout.gates || []).map((g) => {
    // no `g.fuelHose` guard: Map_02/03 layouts have fuelHose null (gate has no hose ref) but the scene still has the can under the worker
    for (const id of world.nodeIds()) { const i = world.nodeInfo(id); if (i && (i.name === 'Gas_Can' || i.name === 'Spray_color') && g.fuelWorker && i.parentId && world.nodeInfo(i.parentId)?.parentId === world.nodeInfo(g.fuelWorker.node)?.parentId) { const o = world.getNodeObject(id); o.userData.unityLocal = i.local; return o; } }
    return null;
  });

  // ---- actors ----------------------------------------------------------------------------------------------------
  const model = (id, size, color) => {
    const rig = bank && bank.cloneScene ? bank.cloneScene(id) : null;
    const g = new THREE.Group();
    g.matrixAutoUpdate = false;
    if (rig && id.startsWith('plane_')) liftPlane(rig);
    if (rig) g.add(rig); // plane_01.glb: nose (fan node) at -z = Unity +z, so NO extra flip (a 180 deg flip flew planes tail first) else g.add(placeholder(size, color));
    actors.add(g);
    return g;
  };
  const planes = new Map(); // seq -> {o, id, fan, roll, pitch, prev, born}
  const workers = new Map(); // gate index -> worker view | placeholder
  const anchors = new Map(); // ui world anchors (three Vector3) by id
  const tmpQ = new THREE.Quaternion(), tmpM = new THREE.Matrix4(), tmpE = new THREE.Euler(0, 0, 0, 'YXZ'), tmpS = new THREE.Matrix4();
  const paintShop = createPaintShop({ layout: level.layout || {}, world, bank, scene, THREE, liftPlane });
  let last = null, lastT = 0, endAt = null, clock = 0;

  const fxHost = {
    scene, root, hud, THREE,
    get camera() { return camera; },
    plane: (id) => { for (const p of planes.values()) if (p.id === id) return p.o; return null; }, // Object3D of an active plane (sim pool id)
    worker: (gate) => { const w = workers.get(gate); return w ? w.obj || w : null; },
    anchor: (id) => anchors.get(id) || null, // 'truck.<id>' | 'slot<i>' | 'gate<i>' -> three Vector3 (world)
    unity: (p) => new THREE.Vector3(p[0], p[1] || 0, -p[2]), // Unity point -> three
    hudTarget: (key = 'coin') => hudTarget(key), // HUD element centre in px of root ({x, y}) or null
    hudEl: (key = 'coin') => hudEl(key), // the VISIBLE element of that target (UI doc overlay first, then the src/ui HUD)
    screenToWorld: (x, y, dist = 60) => screenToWorld(x, y, dist),
  };
  // ---- FX hook (docs/VIEW.md §1, owner FXAUDIO): replace `null` by `attachAirportFx(fxHost)` (one line + its import).
  // fx = { onSimEvents(events, snap), update(dt, snap), cameraOffset?: THREE.Vector3, dispose() }
  let fx = attachAirportFx(fxHost, level); // FXAUDIO (docs/FX.md)

  function posePlane(P, p, dt) {
    // bank into turns (yaw rate) and pitch along the climb / descent (the sim moves y on the take-off leg): view only
    const dy = P.prev ? p.pos[1] - P.prev[1] : 0, dh = P.prev ? Math.hypot(p.pos[0] - P.prev[0], p.pos[2] - P.prev[2]) : 0;
    let dyaw = P.prevYaw == null ? 0 : p.yaw - P.prevYaw;
    dyaw = ((dyaw + 540) % 360) - 180;
    if (dt > 0) {
      const k = 1 - Math.exp(-dt / 0.15);
      const rollT = Math.max(-22, Math.min(22, -(dyaw / dt) * 0.12)) * (p.reversing ? 0 : 1);
      const pitchT = dh > 1e-4 ? Math.max(-15, Math.min(18, Math.atan2(dy, dh) / D2R)) : 0;
      P.roll += (rollT - P.roll) * k;
      P.pitch += (pitchT - P.pitch) * k;
      P.fan += dt * (8 + (p.speed || 0) * 1.5);
    }
    P.prev = p.pos; P.prevYaw = p.yaw;
    const age = clock - P.born, pop = age < 0.35 ? 1 + 0.12 * Math.sin((age / 0.35) * Math.PI) : 1; // spawn pop
    tmpE.set(P.pitch * D2R, 0, P.roll * D2R);
    P.o.matrix.copy(worldPose(p.pos, p.yaw)).multiply(tmpM.makeRotationFromEuler(tmpE)).multiply(tmpS.makeScale(pop, pop, pop));
    P.o.matrixWorldNeedsUpdate = true;
    if (P.fanObj) P.fanObj.quaternion.copy(P.fanBase).multiply(tmpQ.setFromAxisAngle(FAN_AXIS, P.fan));
  }

  function update(snap, t = 0, dt = 0, events = []) {
    if (last && t + 1e-6 < lastT) { endAt = null; for (const P of planes.values()) { P.prev = null; P.prevYaw = null; } } // seek back
    last = snap; lastT = t;
    clock += Math.max(0, dt);
    if (fx && events.length) fx.onSimEvents(events, snap);
    for (const ev of events) if (ev.type === 'task.cta') options.onCta && options.onCta('task'); // TASKBAR: task with cta:true -> store hook
    const seen = new Set();
    for (const p of snap.planes || []) {
      const key = p.seq ?? p.id;
      seen.add(key);
      let P = planes.get(key);
      if (!P) {
        const id = planeModel(p.id);
        const o = model(id, [10, 3, 10], 0xf2f2f2);
        o.userData.model = id;
        // Bot_2 and Bot_3 use a 1.5x model child under the unscaled actor root.
        if (id !== 'plane_01' && o.children[0]) o.children[0].scale.multiplyScalar(1.5);
        o.userData.plane = p.id;
        decoratePlane(o, noelCfg); // Map_02_Noel: Santa hat + blinking wing bulbs (null cfg = no-op)
        let fanObj = null;
        o.traverse((n) => { if (!fanObj && /^fan/i.test(n.name)) fanObj = n; });
        P = { o, id: p.id, fanObj, fanBase: fanObj ? fanObj.quaternion.clone() : null, fan: 0, roll: 0, pitch: 0, prev: null, prevYaw: null, born: dt > 0 ? clock : -9 };
        planes.set(key, P);
      }
      P.id = p.id; P.o.userData.plane = p.id;
      paintShop.paintPlane(P.o, p.paintMat || null);
      posePlane(P, p, dt);
      P.trails ??= createWingTrails(actors, P.o);
      P.trails.update(camera, t, dt);
      anchors.set(`truck.${p.id}`, new THREE.Vector3(p.pos[0], p.pos[1] + 6, -p.pos[2]));
    }
    for (const [k, P] of planes) if (!seen.has(k)) { P.trails.dispose(); P.o.removeFromParent(); planes.delete(k); }
    for (const g of snap.gates || []) {
      let w = workers.get(g.index);
      if (g.worker) {
        if (!w) {
          w = createWorkerView(bank) || { obj: model('worker', [0.8, 1.8, 0.8], 0x2f7de1), update() {} };
          if (!w.obj.parent) actors.add(w.obj);
          santaWorker(w.rig, noelCfg); // Map_02_Noel: Santa costume (no-op otherwise)
          workers.set(g.index, w);
        }
        w.obj.matrix.copy(worldPose(g.worker.pos, g.worker.yaw));
        w.obj.matrixWorldNeedsUpdate = true;
        w.obj.updateMatrixWorld(true);
        w.update(g.worker, dt);
      } else if (w) { w.obj.removeFromParent(); workers.delete(g.index); }
      const can = gasCans[g.index];
      if (can) {
        can.visible = !!(g.worker && g.worker.hose);
        // Unity: the can is a child of the worker's right-hand equipment; the scene's copy stays at the static worker, so carry it on the animated one
        if (can.visible && w && w.hand && can.parent !== w.hand) {
          const L = can.userData.unityLocal, hs = new THREE.Vector3();
          w.hand.updateWorldMatrix(true, false);
          w.hand.add(can);
          can.matrixAutoUpdate = true;
          can.position.set(L.pos[0], L.pos[1], -L.pos[2]); // Unity -> three (z flip), offset in hand-bone units
          can.quaternion.set(-L.rot[0], -L.rot[1], L.rot[2], L.rot[3]);
          can.scale.setScalar(1 / (hs.setFromMatrixScale(w.hand.matrixWorld).x || 1)); // the hand bone is 0.055 m per unit: keep the can at its scene size
        }
      }
    }
    paintShop.update(snap.gates || [], clock);
    for (const [kind, list] of [['slot', snap.slots || []], ['gate', snap.gates || []]]) {
      for (const x of list) {
        const id = `${kind}${x.index}`;
        anchors.set(id, new THREE.Vector3(x.pos[0], x.pos[1] + 2, -x.pos[2]));
        if (lockState.get(id) !== x.unlocked) {
          lockState.set(id, x.unlocked);
          const [lk, un] = visuals[kind][x.index] || [];
          if (lk) lk.visible = !x.unlocked;
          if (un) un.visible = !!x.unlocked;
        }
      }
    }
    props.update(clock);
    if (noelCfg) blink(clock);
    const ended = snap.phase === 'ended';
    // end card age from the view clock: the sim time stops at the end (Unity PAEndCardAnimation pop 0.5 s)
    if (ended && endAt === null) endAt = dt > 0 ? clock : clock - 1;
    if (!ended) endAt = null;
    // one coin-fly target: FX 3D coins (fxCoins) or src/ui DOM coins (coinTarget) land on the visible wallet; cashDisplay =
    // cash minus the FX coins still flying (= sim cash at rest)
    const fxCoins = !!(fx && fx.settings && fx.settings.on.coinBurst);
    fx?.update(dt, snap);
    // Render and project every world anchor from the same pose in this frame.
    renderCamera.copy(camera, false);
    if (fx?.cameraOffset) renderCamera.position.add(fx.cameraOffset);
    renderCamera.updateMatrixWorld();
    // endCard.name: the UI tab's endcard.title is the one name line; the Publish name is only the fallback
    ui.update({ ...uiSnapshot(snap, level.params?.rewardPerPlane ?? 0), ...(fxCoins ? { cashDisplay: walletCash(snap) } : {}) }, events, { t, ended, hudVisible: !snap.intro && !snap.outroHud, fxCoins, coinTarget: hudTarget('coin'), endCard: ended ? { show: true, t: clock - endAt, reason: snap.endReason || 'Completed', cash: snap.cash, name: level.ui?.strings?.['endcard.title'] ? '' : (level.config?.ad?.endCard?.name || ''), fun: snap.endStyle === 'fun' } : null });
    updateBubbles(snap);
    render();
  }

  // ---- world bubbles (data/ui/map4.studio-ui.json world templates) -------------------------------------------------
  const v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), camUp = new THREE.Vector3();
  function screenOf(p, lift) { // Unity point + lift (m) -> {x, y, ppm, behind}
    v3.set(p[0], (p[1] || 0) + lift, -p[2]);
    camUp.set(0, 1, 0).applyQuaternion(renderCamera.quaternion);
    v4.copy(v3).add(camUp);
    v3.project(renderCamera); v4.project(renderCamera);
    const x = (v3.x * 0.5 + 0.5) * W, y = (-v3.y * 0.5 + 0.5) * H;
    return { x, y, ppm: Math.abs((-v4.y * 0.5 + 0.5) * H - y), behind: v3.z > 1 };
  }
  const worldUi = docOn(level) && level.ui?.worldBubbles !== false; // Map4 doc bubbles only with the doc flag; default = built-in theme pins
  const wd = worldUi ? createWorldDoc({ root: hud, doc: docOf(level), assets: uiAssets(), boost: level.ui?.worldScale ?? 1.5 }) : null;
  function updateBubbles(snap) {
    if (!wd) return;
    const hidden = snap.intro || snap.outroHud || snap.phase === 'ended';
    const tt = snap.tutorial && snap.tutorial.target;
    const items = [];
    if (!hidden) {
      for (const p of snap.planes || []) {
        const st = planeBubble(p);
        if (st === 'hidden') continue;
        const s = screenOf(p.pos, 0);
        items.push({ key: 'plane:' + (p.seq ?? p.id), template: 'plane', ...s, z: slotStackZ(p), state: st, btn: p.tappable ? `truck.${p.id}` : null,
          guided: !!(tt && tt.kind === 'plane' && tt.id === p.id), scope: { reward: level.params?.rewardPerPlane ?? 600, progress: p.progress ?? 0 } });
      }
      const ub = uiSnapshot(snap).buttons;
      for (const b of ub) {
        const m = /^(slot|gate)(\d+)$/.exec(b.targetId);
        const x = m && (m[1] === 'slot' ? snap.slots : snap.gates)[+m[2]];
        if (!x) continue;
        const s = screenOf(x.pos, UNLOCK_CANVAS_LIFT[m[1]]);
        items.push({ key: 'unlock:' + b.targetId, template: m[1], ...s, z: 200, state: b.enabled ? 'pin' : 'tag', btn: b.id, btnState: b.hint ? 'guided' : b.state,
          guided: !!b.hint, scope: { price: b.cost } });
      }
    }
    wd.update(items, { t: clock, scale: uiScale(W, H) });
  }

  // ---- HUD ---------------------------------------------------------------------------------------------------------
  let W = 1, H = 1;
  const projectPx = (v) => {
    const p = v.clone().project(renderCamera);
    return { x: (p.x * 0.5 + 0.5) * W, y: (-p.y * 0.5 + 0.5) * H, behind: p.z > 1 };
  };
  function uiAssets() { return options.uiAssets ? chainAssets(uiAssetsFrom(options.uiAssets), uiAssetsFromBank(bank)) : uiAssetsFromBank(bank); }
  const ui = createUI({
    root: hud, theme: themeFor(level, options), themeLandscape: themeFor(level, options, 'landscape'), layout: level.view?.layouts, strings: stringsFor(level), lang: 'en',
    assets: uiAssets(), orientation: 'portrait', project: projectPx, worldAnchor: (id) => anchors.get(id) || null,
    unlockBelowTruck: () => level.ui?.unlockBelowTruck !== false, // an unaffordable launcher never covers a plane pin
    scaler: true, worldDoc: worldUi, extraMeasure: () => (wd ? wd.measure() : []),
  });
  if (wd) hud.appendChild(wd.root); // bubbles above the HUD bars, under nothing else (the end card hides them)

  function resize() {
    W = Math.max(1, root.clientWidth || container.clientWidth || 1);
    H = Math.max(1, root.clientHeight || container.clientHeight || 1);
    renderer.setSize(W, H, false);
    setAirportFrustum(camera, level, W / H);
    ui.setTheme && ui.setTheme(themeFor(level, options), themeFor(level, options, 'landscape')); // only the end card reads the landscape theme
  }
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { resize(); if (last) update(last, lastT); }) : null;
  if (ro) ro.observe(root);
  resize();
  function render() { renderer.render(scene, renderCamera); }
  const walletCash = (snap) => (fx && fx.walletCash ? fx.walletCash(snap) : snap.cash);
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && el.ownerDocument.defaultView.getComputedStyle(el).visibility !== 'hidden'; };
  function hudEl(key) {
    // the UI doc's money bar lives in the sequence overlay (sibling of root, EDITOR R3): search the container first
    for (const sel of [`[data-fx="${key}"]`, '[data-ui="money"] img', '[data-ui="money"]']) {
      for (const el of (root.parentNode || hud).querySelectorAll(sel)) if (shown(el)) return el;
    }
    return null;
  }
  function hudTarget(key) {
    const el = hudEl(key);
    if (!el) return null;
    const a = el.getBoundingClientRect(), b = root.getBoundingClientRect();
    const f = b.width / (root.offsetWidth || b.width || 1); // the Preview frame is CSS-scaled: rects -> layout px
    return { x: (a.left - b.left + a.width / 2) / f, y: (a.top - b.top + a.height / 2) / f };
  }
  function screenToWorld(x, y, dist) {
    return new THREE.Vector3((x / W - 0.5) * (camera.right - camera.left) / camera.zoom,
      (0.5 - y / H) * (camera.top - camera.bottom) / camera.zoom, -dist).applyMatrix4(camera.matrixWorld);
  }

  // ---- input -------------------------------------------------------------------------------------------------------
  const ray = new THREE.Raycaster();
  let down = null;
  const onDown = (e) => {
    if (down || e.button !== 0) return;
    down = { id: e.pointerId, x: e.clientX, y: e.clientY, pos: camera.position.clone(), btn: e.target.closest('[data-btn]'), dragged: false };
    if (!down.btn) root.setPointerCapture(e.pointerId);
  };
  const onMove = (e) => {
    if (!down || down.id !== e.pointerId || down.btn || !last || last.intro || last.phase !== 'play') return;
    const dx = e.clientX - down.x, dy = e.clientY - down.y;
    if (!down.dragged && Math.hypot(dx, dy) < 8) return;
    down.dragged = true;
    const g = gameplayCamera(level), d = level.view?.camera?.drag || {};
    const delta = dragPanDelta(d, dx, dy, root.getBoundingClientRect().width || W, 80);
    const forward = camera.getWorldDirection(new THREE.Vector3());
    const yaw = Math.atan2(forward.x, -forward.z);
    const x = down.pos.x - g.pos[0] + delta.dx * Math.cos(yaw) + delta.dz * Math.sin(yaw);
    const z = -down.pos.z - g.pos[2] - delta.dx * Math.sin(yaw) + delta.dz * Math.cos(yaw);
    const pan = clampRotatedPan(d, d.rotated ? dragYaw(d, yaw * 180 / Math.PI) : 0, g.pos[0], g.pos[2], x, z);
    camera.position.x = g.pos[0] + pan.x;
    camera.position.z = -(g.pos[2] + pan.z);
    camera.updateMatrixWorld();
    update(last, lastT);
  };
  const onCancel = (e) => { if (down?.id === e.pointerId) down = null; };
  const onUp = (e) => {
    if (!down || down.id !== e.pointerId) return;
    if (down.dragged || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12) { down = null; return; }
    const btn = down.btn ? down.btn.dataset.btn : null, down0 = down;
    down = null;
    if (last && last.phase === 'ended') { options.onCta && options.onCta(btn === 'cta' ? 'tap' : 'endcard'); return; }
    if (btn) return press(btn === 'taskclaim' ? `taskclaim.${down0.btn.dataset.taskIndex}` : btn);
    const r = root.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / (r.width || W)) * 2 - 1, -((e.clientY - r.top) / (r.height || H)) * 2 + 1), renderCamera);
    const hit = ray.intersectObjects([...planes.values()].map((P) => P.o), true)[0];
    let o = hit && hit.object;
    while (o && o.userData.plane === undefined) o = o.parent;
    if (o) return ctx.command('tapPlane', o.userData.plane);
    // 3D tap near the next locked slot / gate (within 8 m on the ground) = its unlock button
    if (last && ray.ray.direction.y < 0) {
      const g = ray.ray.origin.clone().addScaledVector(ray.ray.direction, -ray.ray.origin.y / ray.ray.direction.y);
      for (const b of uiSnapshot(last).buttons) {
        const a = anchors.get(b.targetId);
        if (a && b.enabled && Math.hypot(a.x - g.x, a.z - g.z) < 8) return press(b.id);
      }
    }
    return false;
  };
  function press(btn) {
    if (btn === 'cta') return options.onCta && options.onCta('tap');
    if (/^taskclaim\.\d+$/.test(btn)) return ctx.command('claimTask', +btn.slice(10)); // TASKBAR: completed card
    if (btn.startsWith('truck.')) {
      const p = last && (last.planes || []).find((x) => String(x.id) === btn.slice(6));
      return p ? ctx.command('tapPlane', p.id) : false;
    }
    const b = btn.startsWith('unlock.') && last ? uiSnapshot(last).buttons.find((x) => x.id === btn) : null;
    const m = b && /^(slot|gate)(\d+)$/.exec(b.targetId);
    if (m) return ctx.command('unlock', m[1], +m[2]);
    return false;
  }
  root.addEventListener('pointerdown', onDown);
  root.addEventListener('pointerup', onUp);
  root.addEventListener('pointermove', onMove);
  root.addEventListener('lostpointercapture', onCancel);
  root.addEventListener('pointercancel', onCancel);

  return {
    update,
    resize,
    press, // tests: press('truck.<id>') like a tap
    stats: () => ({ planes: planes.size, workers: workers.size, nodes: world.nodeIds().length, lifts: props.lifts, flags: props.flags,
      workerClips: Object.fromEntries([...workers].map(([g, w]) => [g, w.clip || null])), workerRates: Object.fromEntries([...workers].map(([g, w]) => [g, +(w.rate || 0).toFixed(3)])),
      bubbles: wd ? wd.rects().map((r) => r.id) : [],
      locked: Object.fromEntries([...lockState].map(([k, v]) => [k, !v])) }),
    screenshot: () => { render(); return canvas.toDataURL('image/png'); },
    debugCans: () => gasCans.map((c, i) => ({ can: c, hand: workers.get(i)?.hand || null })),
    get camera() { return camera; },
    get scene() { return scene; },
    get ui() { return ui; },
    get bubbles() { return wd; },
    nodeObject: (id) => world.getNodeObject(id), // FUN2: the sequence layer's PAOutroCamera hide / show
    walletCash, // the wallet number to show (sim cash minus the FX coins in flight): the sequence layer's doc money bar
    fxHost,
    destroy() {
      if (ro) ro.disconnect();
      root.removeEventListener('pointerdown', onDown);
      root.removeEventListener('pointerup', onUp);
      root.removeEventListener('pointermove', onMove);
      root.removeEventListener('lostpointercapture', onCancel);
      root.removeEventListener('pointercancel', onCancel);
      ui.destroy && ui.destroy();
      wd && wd.destroy();
      fx && fx.dispose && fx.dispose();
      for (const p of planes.values()) p.trails.dispose();
      paintShop.dispose();
      for (const w of workers.values()) w.dispose && w.dispose();
      world.dispose();
      renderer.dispose();
      root.remove();
    },
  };
}

// The SIM's descriptor (index.js) has no view hook; the loader imports this module after it and attaches the view here.
export function attachAirportView() {
  const d = getGameplay({ gameplay: 'airport' });
  if (!d.createGameView) d.createGameView = createAirportView;
  return d;
}
