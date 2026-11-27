// Sequence layer of the airport ad (owner EDITOR, docs/EDITOR.md): intro/outro camera + captions from level.introOutro,
// the tutorial overlay (hand, text, dim/spot mask) and the end card / CTA / tracking rules of src/runtime/sequence_rules.js.
// Installed once on the gameplay descriptor (installSequence(gp)) by the Studio Preview and by the exported playable, so
// both run the very same code. It wraps descriptor.createGameView: before each view.update(snap) it
//   - poses view.camera (Unity PAIntroCamera follow + return, PAOutroCamera move; blocks 'follow' | 'pose' | 'gameplay'),
//   - hands the view a copy of the snapshot with intro / phase ('ended' = end card now) / tutorial (built-in hand off),
// and after it draws the overlay. ctx.command is wrapped (taps count for the rules), ctx.options.onCta is filtered
// (end card 'button only') and ctx.options.onTrack(name, data) receives the tracking events.
import * as THREE from 'three';
import { unityTRS, unityMatrix } from './world.js';
import { gameplayCamera } from '../games/airport/view.js';
import { builtinUIAssets, uiAssetsFrom, chainAssets } from '../ui/assets.js';
import { ensureFont } from '../ui/fonts.js';
import { resolvePreset, textOf } from '../shared/introoutro.js';
import { prepare, ease, firedBetween } from './sequence_core.js';
import { createAdRules, endCardRules } from './sequence_rules.js';
import { uiScale } from '../ui/scaler.js';
import { createUi } from '../playable/ui/runtime.js';
import { createFunFx } from './fun_fx.js'; // FUN: procedural clouds / confetti / fireworks of the 'fun' preset
import { docOn, docOf, docBank } from '../playable/ui/airport_doc.js';

const CSS = `
.sq{position:absolute;inset:0;pointer-events:none;z-index:40;overflow:hidden;font-family:"TM Lilita One","LC Liberation Sans","Segoe UI",Arial,sans-serif}
.sq-mask{position:absolute;inset:0;display:none}
.sq-hand{position:absolute;left:0;top:0;width:calc(76px*var(--sq-s,1));height:calc(86px*var(--sq-s,1));display:none;transform-origin:14% 10%;will-change:transform}
.sq-hand img{width:100%;height:100%;display:block;filter:drop-shadow(0 3px 4px rgba(0,0,0,.45))}
.sq-text{position:absolute;left:50%;width:max-content;max-width:92%;transform:translateX(-50%);display:none;padding:calc(10px*var(--sq-s,1)) calc(16px*var(--sq-s,1));border-radius:calc(14px*var(--sq-s,1));background:rgba(10,18,32,.78);color:#fff;font-size:calc(22px*var(--sq-s,1));line-height:1.15;text-align:center;-webkit-text-stroke:0;text-shadow:0 2px 0 #000,0 0 6px rgba(0,0,0,.6);box-shadow:0 4px 14px rgba(0,0,0,.35)}
.sq-cap{position:absolute;left:50%;transform:translateX(-50%);white-space:pre-line;text-align:center;color:#fff;font-size:34px;line-height:1.1;text-shadow:0 3px 0 #000,0 0 10px rgba(0,0,0,.7);-webkit-text-stroke:calc(1.5px*var(--sq-s,1)) #000;paint-order:stroke fill}
.sq-ribbon{padding:.06em .55em .1em;border-radius:.45em;background:linear-gradient(#ff6a5c,#c9252d);border:calc(3px*var(--sq-s,1)) solid #fff3b0;box-shadow:0 calc(5px*var(--sq-s,1)) 0 #7d1517,0 8px 18px rgba(0,0,0,.4);-webkit-text-stroke:calc(2px*var(--sq-s,1)) #7d1517;white-space:nowrap}
.sq-pill{padding:.12em .6em;border-radius:99px;background:rgba(10,18,32,.7)}
@keyframes sq-tap{0%,100%{transform:translate(0,0) scale(1)}45%{transform:translate(-4px,-6px) scale(.9)}}
@keyframes sq-bounce{0%,100%{transform:translateY(0)}50%{transform:translateY(-16px)}}
@keyframes sq-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.18)}}
.sq-doc [data-ui="money"],.sq-doc [data-ui="endcard"]{visibility:hidden!important}
.sq-on [data-ui="hand"],.sq-on [data-ui="tutorialText"]{visibility:hidden!important}
.sq-a-tap{animation:sq-tap .6s ease-in-out infinite}.sq-a-bounce{animation:sq-bounce .8s ease-in-out infinite}.sq-a-pulse{animation:sq-pulse .7s ease-in-out infinite}
`;

const V = (a) => new THREE.Vector3(a[0], a[1], -a[2]); // Unity point -> three
// Unity camera {pos, rot (quat [x,y,z,w] or euler deg), fov} -> three {p, q, fov}
function poseOf(c) {
  const m = Array.isArray(c.rot) && c.rot.length === 4 ? unityTRS(c.pos, c.rot) : unityMatrix(c.pos, c.rot || [0, 0, 0]);
  const p = new THREE.Vector3(), q = new THREE.Quaternion();
  m.decompose(p, q, new THREE.Vector3());
  return { p, q, fov: +c.fov || 40, roll: 0 };
}
const lerpPose = (a, b, k) => ({ p: a.p.clone().lerp(b.p, k), q: a.q.clone().slerp(b.q, k), fov: a.fov + (b.fov - a.fov) * k, roll: (a.roll || 0) + ((b.roll || 0) - (a.roll || 0)) * k });
const copyPose = (a) => ({ p: a.p.clone(), q: a.q.clone(), fov: a.fov, roll: a.roll || 0 });
const ZERO3 = new THREE.Vector3(), V3X = new THREE.Vector3(1, 0, 0), V3Y = new THREE.Vector3(0, 1, 0);
const ROLL = new THREE.Quaternion(), ZAX = new THREE.Vector3(0, 0, 1), YAX = new THREE.Vector3(0, 1, 0);

// the airport level's intro/outro preset (null = Map4 default camera behaviour: none)
export function airportPreset(level) {
  const io = level && level.introOutro;
  if (!io) return null;
  const p = resolvePreset(level);
  return p && (p.intro || p.outro) ? p : null;
}

export function createSequence(level, view, opts = {}) {
  const doc = opts.container.ownerDocument;
  const lang = 'en';
  const preset = airportPreset(level);
  const intro = preset ? prepare(preset, 'intro') : null;
  const handover = intro ? Math.max(0, intro.handover ?? intro.camEnd) : 0;
  const rules = createAdRules(level, { handover });
  const lay = (level.layout && level.layout.camera) || {};
  const G = poseOf(gameplayCamera(level));
  const introCamera = level.view?.camera?.intro;
  const outroCamera = level.view?.camera?.outro;
  const fovForSize = (size, fallback) => size > 0
    ? 2 * Math.atan(size / view.camera.top * Math.tan(G.fov * Math.PI / 360)) * 180 / Math.PI
    : fallback;
  const start = lay.start ? poseOf({ ...lay.start, fov: lay.intro?.introFOV ?? lay.start.fov ?? 11 }) : copyPose(G);
  if (introCamera?.startPoint) start.p.copy(V(introCamera.startPoint));
  const ref = lay.intro && lay.intro.followReference && lay.intro.followReference.pos;
  const followOff = lay.start && ref ? [start.p.x - ref[0], -start.p.z - ref[2]] : null;
  let outro = null, goalAt = null, lastTi = 0, outClk = 0; // outClk: outro clock; the sim time stops at the sim's own end (goal + outroMove + outroHold), a longer outro keeps running on frame dt
  let shift = 0; // intro time skipped by a 'follow' block cut short (Unity: the followed plane parked)
  const tutOff = new THREE.Vector3(); // gameplay camera pan the tutorial added to bring the hand's target into view
  const revealed = new Map(); // FUN2: node Object3D -> visible before the outro touched it
  function applyReveal(tl, t) { // pure in t: nodes of 'reveal' blocks already started are hidden / shown, the others are back to their own state
    const want = new Map();
    if (tl) for (const b of tl.blocks) if (b.kind === 'reveal' && t >= b.at) { for (const id of b.hide || []) want.set(id, false); for (const id of b.show || []) want.set(id, true); }
    for (const [id, v] of want) { const o = view.nodeObject && view.nodeObject(id); if (!o) continue; if (!revealed.has(o)) revealed.set(o, o.visible); o.visible = v; }
    for (const [o, v0] of revealed) { const id = [...want.keys()].find((k) => view.nodeObject(k) === o); if (id === undefined) { o.visible = v0; revealed.delete(o); } }
  }
  let skipFrom = null, cur = copyPose(G), from = null, blockId = null, followSeq = null, followCut = new Set();

  // ---- overlay DOM
  ensureFont(doc, opts.uiAssets ? uiAssetsFrom(opts.uiAssets).fonts() : builtinUIAssets().fonts()); // Liberation Sans for Vietnamese glyphs (per-glyph fallback)
  if (!doc.getElementById('sq-css')) { const st = doc.createElement('style'); st.id = 'sq-css'; st.textContent = CSS; doc.head.appendChild(st); }
  const root = doc.createElement('div'); root.className = 'sq'; root.dataset.sequence = '1';
  const mask = doc.createElement('div'); mask.className = 'sq-mask'; mask.dataset.sq = 'mask';
  const hand = doc.createElement('div'); hand.className = 'sq-hand'; hand.dataset.sq = 'hand';
  const handIn = doc.createElement('div'); handIn.style.cssText = 'width:100%;height:100%';
  const img = doc.createElement('img'); img.alt = ''; img.draggable = false;
  const A = builtinUIAssets();
  const handSrc = [A.image('hand_normal'), A.image('hand_clicked')];
  img.src = handSrc[0] || '';
  handIn.appendChild(img); hand.appendChild(handIn);
  const text = doc.createElement('div'); text.className = 'sq-text'; text.dataset.sq = 'text';
  const caps = doc.createElement('div'); caps.style.cssText = 'position:absolute;inset:0';
  root.append(mask, caps, hand, text);
  opts.container.appendChild(root);

  // ---- UI document (studio-ui/1: Map4's Canvas, edited in the UI tab): HUD money bar, tutorial hand/text look, end card.
  // The built-in src/ui money bar / end card / hand / text stay in the DOM (hidden): world pins and unlock buttons remain src/ui's.
  const A2 = opts.uiAssets ? chainAssets(uiAssetsFrom(opts.uiAssets), A) : A;
  const ecr = endCardRules(level);
  const ecSet = (level.config && level.config.ad && level.config.ad.endCard) || {};
  const dui = docOn(level) ? createUi({ container: root, doc: withCta(docOf(level), ecSet), bank: docBank(A2), onAction: (action, el, screen) => {
    if (action !== 'cta' || !opts.cta) return;
    opts.cta((screen === 'win' || screen === 'lose') && !/cta/i.test(el.id) ? 'endcard' : 'tap');
  } }) : null;
  const ro = dui && typeof ResizeObserver === 'function' ? new ResizeObserver(() => dui.layout()) : null;
  if (ro) ro.observe(root);
  opts.container.classList.add('sq-on'); // the tutorial hand / text are this layer's: the built-in ones stay hidden
  if (dui) { opts.container.classList.add('sq-doc'); dui.root.style.zIndex = '1'; dui.ready.then(() => { dui.show('hud'); if (level.ui && level.ui.docIntro) dui.show('intro'); }); }
  let cashShown = null, docEnd = null, introSkip = null; // introSkip: time a tap skipped the intro
  if (intro && intro.skippable) opts.container.addEventListener('pointerdown', () => { if (introSkip === null && lastTi < handover && goalAt === null) introSkip = lastTi; });
  const strings = (level.ui && level.ui.strings) || {};
  const ctaText = strings.cta || (level.config && level.config.ad && level.config.ad.ctaText) || 'PLAY NOW';

  // ---- camera
  // FUN: pose relative to the gameplay camera: zoom (x, <1 = higher / wider), pan [x, y] (fractions of the view half height), roll and
  // yaw (deg, yaw orbits the ground point the gameplay camera looks at)
  function relPose(b) {
    const P = copyPose(G), top = view.camera.top;
    const pan = b.pan || [0, 0];
    P.p.addScaledVector(new THREE.Vector3(1, 0, 0).applyQuaternion(G.q), (+pan[0] || 0) * top).addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(G.q), (+pan[1] || 0) * top);
    if (+b.yaw) {
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(G.q), foc = G.p.clone().addScaledVector(fwd, fwd.y < -0.05 ? G.p.y / -fwd.y : 400);
      const r = new THREE.Quaternion().setFromAxisAngle(YAX, (+b.yaw * Math.PI) / 180);
      P.p.sub(foc).applyQuaternion(r).add(foc); P.q.premultiply(r);
    }
    P.fov = 2 * Math.atan(Math.tan((G.fov * Math.PI) / 360) / Math.max(0.05, +b.zoom || 1)) * 180 / Math.PI;
    P.roll = +b.roll || 0;
    return P;
  }
  // FUN3: ground points of the whole map (slots, gates, ground-level named points of the layout) -> the pose that frames them all
  let mapPts = null;
  function fitPose(b) {
    if (!mapPts) {
      const L = level.layout || {}, pts = [];
      for (const o of [...(L.slots || []), ...(L.gates || [])]) if (o && o.pos) pts.push(o.pos);
      for (const o of Object.values(L.points || {})) if (o && Array.isArray(o.pos) && o.pos[1] < 30) pts.push(o.pos);
      mapPts = pts.map((p) => V(p));
    }
    const P = relPose({ yaw: b.yaw, roll: b.roll }), cam = view.camera;
    if (!mapPts.length || !cam) return P;
    const c = cam.clone(); c.zoom = 1; c.position.copy(P.p); c.quaternion.copy(P.q); c.updateMatrixWorld(); c.updateProjectionMatrix();
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    for (const p of mapPts) { const n = p.clone().project(c); x0 = Math.min(x0, n.x); x1 = Math.max(x1, n.x); y0 = Math.min(y0, n.y); y1 = Math.max(y1, n.y); }
    const m = 1 + (+b.margin || 0.3), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2 + 0.06; // 0.06: leave room for the banner on top
    const z = Math.max(0.15, Math.min(1.2, 1 / Math.max((x1 - x0) / 2 * m, (y1 - y0) / 2 * m, 1e-3)));
    P.p.addScaledVector(new THREE.Vector3(1, 0, 0).applyQuaternion(P.q), cx * (c.right - c.left) / 2).addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(P.q), cy * (c.top - c.bottom) / 2);
    P.fov = 2 * Math.atan(Math.tan((G.fov * Math.PI) / 360) / z) * 180 / Math.PI;
    return P;
  }
  function blockTarget(b, snap) {
    if (b.frame === 'all') return fitPose(b);
    if (b.kind === 'gameplay') return G;
    if (b.kind === 'follow') {
      let p = (snap.planes || []).find((q) => q.seq === followSeq);
      if (!p) { p = (snap.planes || []).find((q) => q.state === 'Entering'); if (p) followSeq = p.seq; }
      const base = b.pos ? poseOf({ pos: b.pos, rot: b.rot || lay.start?.rot, fov: b.fov ?? start.fov }) : { ...copyPose(start), fov: +b.fov || start.fov };
      base.fov = fovForSize(introCamera?.orthographicSize, base.fov);
      if (p && followOff) base.p.set(p.pos[0] + followOff[0], base.p.y, -(p.pos[2] + followOff[1]));
      return base;
    }
    if (b.id === 'a_out' && outroCamera?.anchorKind === 'custom') {
      return poseOf({ pos: outroCamera.point || b.pos, rot: outroCamera.rot || b.rot, fov: fovForSize(outroCamera.orthographicSize, b.fov) });
    }
    if (!Array.isArray(b.pos) && (b.zoom !== undefined || b.pan || b.roll !== undefined || b.yaw !== undefined)) return relPose(b); // FUN2: an absolute pose (pos) may carry a roll
    if (Array.isArray(b.pos)) { const P = poseOf({ pos: b.pos, rot: b.rot || [0, 0, 0], fov: b.fov ?? G.fov }); P.roll = +b.roll || 0; return P; }
    return null; // sawmill-only kinds (ortho shot/point): ignored here
  }
  function cameraAt(tl, t, snap) {
    const moves = tl.moves.filter((b) => b.at <= t + 1e-9);
    const b = moves[moves.length - 1];
    if (!b) return cur;
    if (b.id !== blockId) { blockId = b.id; from = copyPose(cur); }
    const tgt = blockTarget(b, snap);
    if (!tgt) return cur;
    if (b.kind === 'follow') {
      // follow: snap to the start pose at once (Unity sets the FOV and keeps following); cut when the plane parks
      const p = (snap.planes || []).find((q) => q.seq === followSeq);
      if (b.untilPark !== false && p && p.state === 'Waiting' && !followCut.has(b.id) && t < b.end) { followCut.add(b.id); shift += b.end - t; }
      return tgt;
    }
    const k = b.dur > 0 ? ease(b.ease || 'cos', (t - b.at) / b.dur) : 1;
    return lerpPose(from, tgt, k);
  }
  function applyPose(cam, P) {
    if (!cam) return;
    cam.position.copy(P.p); cam.quaternion.copy(P.q);
    if (P.roll) cam.quaternion.multiply(ROLL.setFromAxisAngle(ZAX, (P.roll * Math.PI) / 180));
    if (Math.abs(cam.fov - P.fov) > 1e-6) { cam.fov = P.fov;
      cam.zoom = Math.tan(G.fov * Math.PI / 360) / Math.tan(P.fov * Math.PI / 360);
      cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
  }

  // ---- overlay placement
  function rectOf(el) {
    const r = el.getBoundingClientRect(), o = root.getBoundingClientRect();
    if (!r.width && !r.height) return null;
    const cs = doc.defaultView.getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return null;
    const k = (o.width / (root.offsetWidth || 1)) || 1; // CSS scale of an ancestor (Studio preview fit): hand / overlay use layout px
    return { x: (r.left - o.left + r.width / 2) / k, y: (r.top - o.top + r.height / 2) / k, w: r.width / k, h: r.height / k };
  }
  // first VISIBLE match (src/ui keeps hidden launchers with the same data-btn as VIEW's world buttons)
  const q = (sel) => { try { for (const el of opts.container.querySelectorAll(sel)) if (!el.closest('[data-sequence]') && rectOf(el)) return el; } catch { /* bad selector */ } return null; };
  function project(u, W, H) {
    const cam = view.camera; if (!cam) return null;
    const v = V(u).project(cam);
    if (v.z > 1) return null;
    return { x: (v.x * 0.5 + 0.5) * W, y: (-v.y * 0.5 + 0.5) * H, w: 60 * scaleNow(), h: 60 * scaleNow() };
  }
  function targetRect(tg, snap, W, H) {
    if (!tg) return null;
    if (tg.kind === 'ui') { const el = q(`[data-btn="${tg.id}"]`) || q(`[data-ui="${tg.id}"]`); return el ? rectOf(el) : null; }
    if (tg.kind === 'plane') {
      const el = q(`[data-btn="truck.${tg.id}"]`); const r = el && rectOf(el);
      if (r) return r;
      const p = (snap.planes || []).find((x) => x.id === tg.id);
      return p ? project([p.pos[0], p.pos[1] + 3, p.pos[2]], W, H) : null;
    }
    const list = (tg.kind === 'gate' ? snap.gates : snap.slots) || [];
    const x = list.find((g) => g.index === tg.index);
    if (!x) return null;
    if (tg.locked) {
      const next = list.find((g) => !g.unlocked);
      const el = next && next.index === tg.index ? q(`[data-btn="unlock.${tg.kind === 'gate' ? 1 : 0}"]`) : null;
      const r = el && rectOf(el);
      if (r) return r;
    }
    return project([x.pos[0], x.pos[1] + 2, x.pos[2]], W, H);
  }
  let animKey = '';
  // the ONE canvas scale (src/ui/scaler.js, layout px: the preview's CSS fit transform is not in offsetWidth): every authored px below x sc
  let scKey = 0;
  function scaleNow() {
    const sc = uiScale(root.offsetWidth, root.offsetHeight);
    if (sc !== scKey) { scKey = sc; root.style.setProperty('--sq-s', String(sc)); }
    return sc;
  }
  function drawTutorial(st, snap, ended) {
    const W = root.clientWidth || 1, H = root.clientHeight || 1, sc = scaleNow();
    const s = st.active && !ended ? rules.steps[st.step] : null;
    const r = s ? targetRect(st.target, snap, W, H) : null;
    const hs = s && s.hand;
    const showHand = !!(s && r && hs.style !== 'none');
    const dHand = dui && dui.element('tutHand'), dText = dui && dui.element('tutText');
    hand.style.display = showHand && !dHand ? 'block' : 'none';
    if (showHand && dHand) {
      // the doc's tutHand group (pivot centre) on the target; its child image keeps the editor's offset (fingertip), per step offset/scale/rot on top
      const n = dHand.node, w = n.offsetWidth || 1, h = n.offsetHeight || 1, k = (+hs.scale || 1) * ((dHand.el.scale) || 1);
      n.style.transform = `translate(${(r.x + (+hs.offset[0] || 0) * sc - w / 2).toFixed(1)}px,${(r.y + (+hs.offset[1] || 0) * sc - h / 2).toFixed(1)}px) rotate(${(+hs.rot || 0) + (dHand.el.rot || 0)}deg) scale(${k})`;
      const a = hs.anim || 'tap';
      if (n._anim !== a) { n._anim = a; n.firstChild.style.animation = a === 'tap' || a === 'none' ? '' : `sq-${a} ${a === 'bounce' ? 0.8 : 0.7}s ease-in-out infinite`; }
    }
    if (showHand && !dHand) {
      const k = +hs.scale || 1;
      const x = r.x + (+hs.offset[0] || 0) * sc, y = r.y + (+hs.offset[1] || 0) * sc; // fingertip (sprite pivot 14%/10%, below) on the target centre
      hand.style.transform = `translate(${(x - 76 * sc * 0.14).toFixed(1)}px,${(y - 86 * sc * 0.1).toFixed(1)}px) rotate(${+hs.rot || 0}deg) scale(${k})`;
      const a = hs.anim || 'tap';
      if (animKey !== a) { animKey = a; handIn.className = a === 'none' ? '' : 'sq-a-' + a; }
      img.src = handSrc[hs.style === 'tap' && Math.floor((snap.t || 0) / 0.3) % 2 ? 1 : 0] || handSrc[0] || ''; // Unity ImageTut1: 2 frames, 0.3 s
    }
    const m = s ? s.mask : 'none';
    if (m === 'none') mask.style.display = 'none';
    else {
      mask.style.display = 'block';
      if (m === 'spot' && r) { const rad = Math.max(r.w, r.h) * 0.75 + 24 * sc; mask.style.background = `radial-gradient(circle at ${r.x.toFixed(0)}px ${r.y.toFixed(0)}px, transparent ${rad.toFixed(0)}px, rgba(0,0,0,.6) ${(rad + 18 * sc).toFixed(0)}px)`; }
      else mask.style.background = 'rgba(0,0,0,.5)';
    }
    const txt = s ? textOf(s.text, lang) : '';
    tut.show = showHand && !!dHand; tut.text = dText ? txt : '';
    if (dText && txt && s.textPos !== 'auto') { const n = dText.node, w = n.offsetWidth || 1, h = n.offsetHeight || 1; n.style.transform = `translate(${((W - w) / 2).toFixed(1)}px,${((s.textPos === 'top' ? H * 0.16 : H * 0.84) - h / 2).toFixed(1)}px)`; n._moved = true; }
    else if (dText && dText.node._moved) { dText.node._moved = false; dui.layout(); }
    text.style.display = txt && !dText ? 'block' : 'none';
    if (txt && !dText) {
      if (text.textContent !== txt) text.textContent = txt;
      const tu = level.tutorial || {}, hw = +tu.hintWidth, hz = +tu.hintSize; // tutorial-wide hint bar width / font size (px @390), 0 / empty = auto
      text.style.width = hw > 0 ? `${(hw * sc).toFixed(1)}px` : ''; text.style.maxWidth = hw > 0 ? '100%' : '';
      text.style.fontSize = hz > 0 ? `${(hz * sc).toFixed(1)}px` : '';
      const top = s.textPos === 'top';
      text.style.top = top ? `${Math.round(H * 0.16)}px` : ''; text.style.bottom = top ? '' : `${Math.round(H * 0.12)}px`;
    }
  }
  const capEls = new Map();
  const gameName = String((level.config && level.config.ad && level.config.ad.endCard && level.config.ad.endCard.name) || 'Airport');
  const funfx = createFunFx(doc, root);
  function drawCaptions(tl, t) {
    const live = new Set(), sc = scaleNow();
    if (tl) for (const b of tl.blocks) {
      if (b.track !== 'text' || b.kind !== 'caption' || t < b.at || t > b.end) continue;
      live.add(b.id);
      let el = capEls.get(b.id);
      if (!el) { el = doc.createElement('div'); el.className = 'sq-cap' + (b.bg === 'ribbon' ? ' sq-ribbon' : b.bg === 'pill' ? ' sq-pill' : ''); el.dataset.sq = 'caption'; caps.appendChild(el); capEls.set(b.id, el); }
      const txt = textOf(b.text, lang).replace(/\{game\}/g, gameName);
      if (el._tx !== txt) { // 'letters': one span per letter (bouncy title)
        el._tx = txt; el.textContent = '';
        if (b.anim === 'letters') for (const ch of txt) { const sp = doc.createElement('span'); sp.style.display = 'inline-block'; sp.textContent = ch === ' ' ? '\u00a0' : ch; el.appendChild(sp); } else el.textContent = txt;
      }
      const y = b.y != null ? +b.y : b.pos === 'bottom' ? 0.8 : b.pos === 'center' ? 0.45 : 0.18;
      const age = t - b.at, k = Math.min(1, age / 0.25, (b.end - t) / 0.25);
      el.style.top = (y * 100).toFixed(1) + '%';
      // fit: a long name (nowrap ribbon) shrinks to the stage width instead of being cut off; measured once per size/text/width
      const Wst = root.clientWidth || 1, fk = `${b.size}|${txt}|${sc.toFixed(3)}|${Wst}`;
      if (el._fk !== fk) {
        el._fk = fk; let fs = (+b.size || 34) * sc; el.style.fontSize = fs.toFixed(1) + 'px';
        const w = el.offsetWidth; if (w > Wst * 0.94) fs *= (Wst * 0.94) / w;
        el._fs = fs;
      }
      el.style.fontSize = el._fs.toFixed(1) + 'px';
      el.style.color = b.color || '#fff';
      el.style.opacity = Math.max(0, Math.min(1, (b.end - t) / 0.25, age / 0.1)).toFixed(2);
      if (b.anim === 'letters') {
        el.style.transform = 'translateX(-50%)';
        [...el.children].forEach((sp, i) => {
          const a = Math.max(0, Math.min(1, (age - i * 0.05) / 0.5)), idle = a >= 1 ? Math.sin(age * 6 - i * 0.6) * 0.1 : 0;
          sp.style.transform = `translateY(${((-(1 - a) * 46 + idle * 12) * sc).toFixed(1)}px) scale(${ease('outBack', a).toFixed(3)}) rotate(${(((1 - a) * -25) + idle * 6).toFixed(1)}deg)`;
        });
      } else if (b.anim === 'squash') { // scale-squash: elastic pop, then a breathing squash / stretch
        const e = ease('outElastic', age / 0.7), w = age > 0.7 ? Math.sin(age * 7) * 0.06 : 0;
        el.style.transform = `translateX(-50%) scale(${(e * (1 - w)).toFixed(3)},${(e * (1 + w)).toFixed(3)})`;
      } else el.style.transform = `translateX(-50%) scale(${(0.8 + 0.2 * k).toFixed(3)})`;
    }
    for (const [id, el] of capEls) if (!live.has(id)) { el.remove(); capEls.delete(id); }
  }

  // tutorial: pan the gameplay camera so a world target (plane / gate / slot, not the HUD) of a step with a hand is on screen; back to 0 otherwise
  function tutorialTarget(st, snap) {
    const s = st.active && st.target && st.target.kind !== 'ui' ? rules.steps[st.step] : null;
    if (!s || s.hand.style === 'none') return null;
    const tg = st.target;
    return tg.kind === 'plane' ? (snap.planes || []).find((x) => x.id === tg.id) || null : ((tg.kind === 'gate' ? snap.gates : snap.slots) || []).find((x) => x.index === tg.index) || null;
  }
  // o = world object to bring on screen (null = back to the gameplay camera); centre = glide it to the middle instead of just into view
  function tutorialPan(o, k, centre) {
    const cam = view.camera;
    let want = null;
    if (cam && o) {
      cam.position.sub(tutOff); cam.updateMatrixWorld();
      const n = V(o.pos).project(cam);
      cam.position.add(tutOff); cam.updateMatrixWorld();
      const ex = (v, lo, hi) => Math.max(-1, Math.min(1, v > hi ? v - hi : v < lo ? v - lo : 0));
      const dx = centre ? n.x : ex(n.x, -0.55, 0.55), dy = centre ? n.y - 0.1 : ex(n.y, -0.45, 0.4); // top: task bar, bottom: hint text
      want = ZERO3.clone().addScaledVector(V3X.clone().applyQuaternion(cam.quaternion), dx * (cam.right - cam.left) / 2 / cam.zoom).addScaledVector(V3Y.clone().applyQuaternion(cam.quaternion), dy * (cam.top - cam.bottom) / 2 / cam.zoom);
    }
    const nx = want ? tutOff.clone().lerp(want, k) : tutOff.clone().multiplyScalar(1 - k);
    if (nx.distanceToSquared(tutOff) < 1e-12) return;
    cam.position.add(nx.clone().sub(tutOff)); tutOff.copy(nx); cam.updateMatrixWorld();
  }
  // GATE CAM: when the next gate's unlock button shows (previous gate open + affordable, and the tutorial gating lets it show), glide to
  // that gate for `hold` s (sim time), then back to the gameplay camera. Once per appearance (gc.key = gate index fired for); never in the
  // intro / outro, never twice with a tutorial step that already pans to that gate, never while / after the player drags the map.
  const gcfg = level.tutorial || {};
  const gc = { key: null, until: -1 };
  let dragNow = false, downAt = null;
  const gcActive = (t) => gc.until >= 0 && t < gc.until;
  const onDown = (e) => { downAt = [e.clientX, e.clientY]; };
  const onMove = (e) => { if (downAt && !dragNow && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 8) { dragNow = true; if (gc.until >= 0) { gc.until = -1; tutOff.set(0, 0, 0); } } }; // the player's drag owns the camera: keep it where it is
  const onUp = () => { downAt = null; dragNow = false; };
  const dragEv = [['pointerdown', onDown], ['pointermove', onMove], ['pointerup', onUp], ['pointercancel', onUp]];
  for (const [n, f] of dragEv) opts.container.addEventListener(n, f);
  function gateCamTarget(st, snap, t, tutObj, busy) {
    const g = gcfg.gateCam === false ? null : (snap.gates || []).find((x) => !x.unlocked);
    const vis = !!g && g.canUnlock && (!st.unlockShow || st.unlockShow.includes('unlock.1')) && goalAt === null && !st.endCard && snap.phase === 'play';
    if (!vis) { gc.key = null; gc.until = -1; return null; }
    if (gc.key !== g.index) {
      if (busy) return null; // intro: stays armed until it is over
      gc.key = g.index;
      const same = tutObj && tutObj.index === g.index && tutObj.unlocked === false && (snap.gates || []).includes(tutObj);
      gc.until = same || dragNow ? -1 : t + Math.min(6, Math.max(0.5, +gcfg.gateCamHold || 1.75));
    }
    return gcActive(t) ? g : null;
  }

  // ---- per frame (called by the wrapped view.update)
  const log = [];
  function frame(snap, t, evs, cmds, instant, dt = 0) {
    if (instant) { cur = copyPose(G); blockId = null; } // after a seek: re-start the camera from the gameplay pose
    const st = rules.frame(snap, t, evs || [], cmds);
    for (const e of evs || []) if (e.type === 'goal' && goalAt === null) { goalAt = e.t ?? t; outClk = 0; outro = preset ? prepare(preset, 'outro', { reason: e.reason === 'Timeout' ? 'timeout' : 'completed' }) : null; blockId = null; }
    if (goalAt !== null) outClk = Math.max(t - goalAt, outClk + dt);
    const ti = t + shift; lastTi = ti;
    const introOn = !!intro && ti < handover && goalAt === null;
    let pose = null;
    if (goalAt !== null && outro) pose = cameraAt(outro, outClk, snap);
    else if (intro && introSkip !== null && ti < introSkip + 0.35) { const k = ease('outCubic', (ti - introSkip) / 0.35); pose = lerpPose(skipFrom || (skipFrom = copyPose(cur)), G, k); }
    else if (intro && introSkip === null && ti < Math.max(handover, intro.camEnd)) pose = cameraAt(intro, ti, snap);
    else if (blockId !== null || instant) { blockId = null; pose = G; }
    if (pose) { cur = pose; applyPose(view.camera, pose); tutOff.set(0, 0, 0); }
    const camBusy = goalAt !== null || (intro && (introSkip !== null ? ti < introSkip + 0.35 : ti < Math.max(handover, intro.camEnd)));
    if (!camBusy) { const to = tutorialTarget(st, snap), go = gateCamTarget(st, snap, t, to, false); tutorialPan(to || go, instant ? 1 : 1 - Math.exp(-4 * (dt || 0)), !to && !!go); }
    else gateCamTarget(st, snap, t, null, true);
    // the end card of a goal waits for the outro's endcard block (sim end = Unity outroMove + outroHold otherwise)
    const ecAt = outro && outro.endcard ? outro.endcard.at : 0;
    const endNow = st.endCard && !(st.endReason === 'goal' || st.endReason === 'fail') ? true : st.endCard && (goalAt === null || outClk >= ecAt - 1e-6);
    for (const e of st.track) { log.push({ t: +t.toFixed(2), name: e.name, data: e.data }); if (log.length > 200) log.shift(); if (opts.onTrack) try { opts.onTrack(e.name, e.data); } catch (x) { /* host hook */ } }
    const shown = { ...snap, intro: introOn && introSkip === null, outroHud: goalAt !== null && !endNow, // outro running (before the end card): src/ui HUD + task bar + buttons hidden
       endStyle: outro && outro.endcard ? outro.endcard.style : undefined, phase: endNow ? 'ended' : snap.phase === 'ended' ? 'ending' : snap.phase, tutorial: { step: snap.tutorial && snap.tutorial.step, target: viewTarget(st), done: !st.active }, unlockShow: st.unlockShow }; // the rules' target: world buttons show their guided / hint state
    return { shown, st, endNow, introOn, ti, instant };
  }
  const tut = { show: false, text: '' };
  // outro sfx blocks -> audio (the timeline's Sound track); the sim-event sounds are silenced while ownAudio (see audioSilenced)
  let sfxPrev = -1;
  function fireSfx(instant) {
    const prev = sfxPrev; sfxPrev = outClk;
    if (goalAt === null || !outro || instant || !(outClk > prev)) return;
    const a = opts.audio && opts.audio();
    if (a) for (const b of firedBetween(outro, prev, outClk)) if (b.kind === 'sfx') { if (b.clip && a.hasClip(b.clip)) a.playClip(b.clip, { volume: b.volume ?? 1 }); else if (b.event) a.trigger(b.event); }
  }
  function draw(f, snap, t, dt) {
    const ot = outClk;
    fireSfx(f.instant);
    drawTutorial(f.st, snap, f.endNow || f.introOn);
    if (dui) {
      const cash = view.walletCash ? view.walletCash(snap) : snap.cash; // INTEGRATE: FX coins still flying are not in the wallet yet
      cashShown = cashShown === null ? cash : cashShown + (cash - cashShown) * Math.min(1, (dt || 0) * 4); // Unity PAMoneyWalletUI counts up (CountDelay 1.3 s)
      if (Math.abs(cash - cashShown) < 1) cashShown = cash;
      const end = f.endNow ? (snap.endReason === 'Timeout' || f.st.endReason === 'fail' ? 'lose' : 'win') : null;
      if (end !== docEnd) { if (docEnd) dui.hide(docEnd); if (end) dui.show(end); docEnd = end; }
      dui.update(dt || 0, { cashShown: Math.round(cashShown), gems: 0, hudVisible: !f.introOn && !f.endNow && goalAt === null, tutorial: { show: tut.show, text: tut.text, target: null },
        reward: (level.params && level.params.rewardPerPlane) || 600, price: 0, texts: { cta: ctaText, title: strings['endcard.title'] || '' } });
    }
    const tl = goalAt !== null ? outro : intro, tt = goalAt !== null ? ot : f.ti;
    drawCaptions(introSkip !== null && goalAt === null ? null : tl, tt);
    applyReveal(goalAt !== null ? outro : null, ot);
    funfx.draw(tl && (introSkip === null || goalAt !== null) ? tl.blocks : [], tt, root.clientWidth || 1, root.clientHeight || 1, scaleNow());
  }
  // the host skips sim-event audio once the goal is reached (or in the batch that carries it) when the preset's outro owns its sounds
  const audioSilenced = (evs) => !!(preset && preset.outro && preset.outro.ownAudio) && (goalAt !== null || (evs || []).some((e) => e.type === 'goal'));
  return { frame, draw, audioSilenced, rules, log, root, get handover() { return handover; }, get goalAt() { return goalAt; }, get preset() { return preset; }, get ui() { return dui; }, destroy() { for (const [n, f] of dragEv) opts.container.removeEventListener(n, f); applyReveal(null, 0); funfx.destroy(); if (ro) ro.disconnect(); if (dui) dui.destroy(); opts.container.classList.remove('sq-doc', 'sq-on'); root.remove(); } };
}

// wraps the descriptor's createGameView once (idempotent). ctx.options.sequence === false turns the layer off.
export function installSequence(gp) {
  if (!gp || gp.__sequence || typeof gp.createGameView !== 'function') return gp;
  const orig = gp.createGameView;
  gp.createGameView = function sequencedView(level, ctx) {
    const o = ctx.options || {};
    if (o.sequence === false) return orig(level, ctx);
    let seq = null;
    let cmds = [];
    const command = (name, ...args) => { const r = ctx.command(name, ...args); cmds.push({ name, args, ok: !!r }); return r; };
    const onCta = (source) => {
      if (seq && !seq.rules.cta(source)) return false;
      if (seq) { seq.log.push({ t: null, name: 'cta_click', data: { source } }); if (o.onTrack) try { o.onTrack('cta_click', { source }); } catch (x) { /* host hook */ } }
      return o.onCta ? o.onCta(source) : false;
    };
    const view = orig(level, { ...ctx, command, options: { ...o, onCta } });
    const make = () => createSequence(level, view, { container: ctx.container, onTrack: o.onTrack, uiAssets: o.uiAssets, cta: onCta, audio: () => ctx.getAudio && ctx.getAudio() });
    seq = make();
    const update = view.update.bind(view);
    let lastT = -1;
    const wrapped = Object.create(view); // camera, ui, press, stats, screenshot... stay the view's
    wrapped.update = (snap, t = 0, dt = 0, evs = []) => {
      const instant = dt === 0 && (!evs || !evs.length) && t > 0;
      // restart / seek: the host re-ran the sim from t = 0 under the same view -> fresh rules, camera, overlay
      // shortcut: a seek forward replays no events into the rules (tutorial restarts at the first unfinished step); fine for the Studio timeline
      if (t < lastT - 1e-6 || instant) { seq.destroy(); seq = make(); cmds = []; }
      lastT = t;
      const f = seq.frame(snap, t, evs, cmds.splice(0), instant, dt);
      update(f.shown, t, dt, evs);
      seq.draw(f, snap, t, dt);
    };
    Object.defineProperty(wrapped, 'sequence', { get: () => seq });
    wrapped.destroy = () => { seq.destroy(); return view.destroy && view.destroy(); };
    return wrapped;
  };
  gp.__sequence = true;
  return gp;
}

// CTA look and texts of the end card from the Publish tab (level.config.ad.endCard {color, textColor, pulse}) over the doc
export function withCta(doc, ec) {
  const d = JSON.parse(JSON.stringify(doc));
  const walk = (l) => { for (const e of l || []) { visit(e); walk(e.children); } };
  const visit = (e) => {
    if (/^ctaText/.test(e.id)) { e.text = '{texts.cta}'; e.w = Math.max(e.w || 0, 440); e.wrap = false; if (ec.textColor) e.color = ec.textColor; } // ctaText: one line in the button
    if (/^ecTitle/.test(e.id) && /^Build your own airport/.test(e.text || '')) e.text = '{texts.title}';
    if (/^ecName/.test(e.id) && ec.name) e.text = ec.name; // game name from the Publish tab (config.ad.endCard.name); the doc text is the default
    if (/^ctaButton/.test(e.id)) { if (ec.color) { e.fill = ec.color; delete e.img; e.radius = e.radius || 60; } if (ec.pulse === false) e.anim = { ...(e.anim || {}), idle: 'none' }; else if (ec.pulse) e.anim = { ...(e.anim || {}), idle: 'pulse' }; }
  };
  for (const k of Object.keys(d.screens || {})) walk(d.screens[k]);
  return d;
}

// rules target -> the sim snapshot target shape the view reads (guided plane button, hinted unlock pin)
function viewTarget(st) {
  const t = st.active && st.target;
  if (!t) return null;
  if (t.kind === 'plane') return { kind: 'plane', id: t.id };
  if ((t.kind === 'gate' || t.kind === 'slot') && t.locked) return { kind: t.kind + '_unlock', index: t.index };
  return null;
}
