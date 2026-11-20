// Scene3DView: the stand-alone 3D viewport of the Scene tab (canvas, gizmos, camera, selection, drop target, warning toast, hint).
// Never unmounts itself; `active` only toggles rendering/input (Viewport.setActive). Shared state stays in M / edit.js ctx.
// Key shortcuts + prefs persistence live in useSceneSession (workspace.jsx).
import { useEffect, useRef, useState } from 'preact/hooks';
import * as THREE from 'three';
import { M } from '../store.js';
import { useStore } from '../ui.jsx';
import { Viewport } from '../viewport.js';
import { assets, loadAssetsOnce } from '../assets.js';
import { routeTitle } from '../panels.jsx';
import { findRoute, routeIndex } from '../ops.js';
import { sceneModel, selNodes, nodeName } from './graph.js';
import { ctx, addAsset, fixRoute, fixAll, clearWarnings } from './edit.js';
import { ts } from './i18n.js';
import { gameplayCamera, applyCamera } from '../../games/airport/view.js'; // SHELL: game camera preview = Preview
import './scene.css';

export function ViewportPane({ active }) {
  const host = useRef(null);
  useEffect(() => {
    let v = null;
    let alive = true;
    loadAssetsOnce().then(() => {
      if (!alive) return;
      v = new Viewport(host.current, { bank: assets.bank, env: assets.env });
      ctx.vp = v;
      let tm = null;
      v.onCursor = (g) => { M.ui.cursor = g; if (!tm) tm = setTimeout(() => { tm = null; M.setUi({}); }, 150); };
      window.__vp = v;
      v.sync();
      v.fitScene();
      M.emit();
    });
    return () => {
      alive = false;
      if (v) v.dispose();
      if (window.__vp === v) window.__vp = null;
      if (ctx.vp === v) ctx.vp = null;
    };
  }, []);
  useEffect(() => { if (window.__vp) window.__vp.setActive(active); }, [active]);
  const onDrop = (e) => {
    const id = e.dataTransfer && e.dataTransfer.getData('text/lc-model');
    const v = window.__vp;
    if (!id || !v) return;
    e.preventDefault();
    const r = v.canvas.getBoundingClientRect();
    const g = v.groundAt(e.clientX - r.left, e.clientY - r.top) || v.viewCenterGround();
    const nid = addAsset(id, [g[0], 0, g[2]]);
    v.selectNode(nid);
  };
  return <div class="vx-host" ref={host} onDragOver={(e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('text/lc-model')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } }} onDrop={onDrop} />;
}


// Game-camera preview pop-up, shown while the Scene view is a free camera (not 'game'/'cam'). No second renderer: the game
// camera is drawn into a corner of the main canvas, copied to the pop-up canvas, then the main view is re-rendered.
const PV_LS = 'lcs.scene.camPreview';
// x/y and cx/cy null = anchored bottom-right (12px) until the user moves it; h = body height
const PV_DEF = { x: null, y: null, cx: null, cy: null, w: 220, h: 300, open: true };
let pvState = (() => { try { return { ...PV_DEF, ...JSON.parse(localStorage.getItem(PV_LS) || '{}') }; } catch { return { ...PV_DEF }; } })();
const pvSave = () => { try { localStorage.setItem(PV_LS, JSON.stringify(pvState)); } catch { /* ignore */ } };

function drawGamePreview(cv) {
  const v = window.__vp;
  if (!v || !v.renderer || !v.world || !cv.width) return;
  const r = v.renderer, W = v.w || 1, H = v.h || 1;
  const pr = r.getPixelRatio();
  const w = Math.max(1, Math.min(cv.clientWidth, W)), h = Math.max(1, Math.min(cv.clientHeight, H));
  const cam = new THREE.PerspectiveCamera(15, w / h, 0.3, 4000); // SHELL: the airport Preview's camera (src/games/airport/view.js)
  applyCamera(cam, gameplayCamera(M.level, v.env));
  cam.aspect = w / h; cam.updateProjectionMatrix();
  cam.layers.mask = v.persp.layers.mask; cam.updateMatrixWorld();
  r.setScissorTest(true); r.setViewport(0, 0, w, h); r.setScissor(0, 0, w, h);
  r.render(v.scene, cam);
  cv.width = Math.round(w * pr); cv.height = Math.round(h * pr);
  cv.getContext('2d').drawImage(r.domElement, 0, r.domElement.height - cv.height, cv.width, cv.height, 0, 0, cv.width, cv.height);
  r.setScissorTest(false); r.setViewport(0, 0, W, H);
  v.render(); // restore the main view in the same task (no flicker)
}

function CamPreview() {
  useStore();
  const v = window.__vp;
  const show = v && v.view !== 'game' && v.view !== 'cam';
  const [, tick] = useState(0);
  const set = (p) => { Object.assign(pvState, p); pvSave(); tick((n) => n + 1); };
  const cv = useRef(null), box = useRef(null);
  const asp = v && v.frameBox ? v.frameBox().aspect : 9 / 16;
  const fw = Math.max(1, Math.min(pvState.w, pvState.h * asp)), fh = fw / asp; // letterboxed game aspect inside the body
  const sig = show && pvState.open ? [Math.round(fw), Math.round(fh), asp, M.orientation, M.ui.aspect, JSON.stringify(M.level && M.level.view), M.sel && M.sel.id].join('|') : '';
  useEffect(() => {
    if (!sig || !cv.current) return undefined;
    const id = setTimeout(() => { try { drawGamePreview(cv.current); } catch { /* ignore */ } }, 120); // debounced: only on scene change
    return () => clearTimeout(id);
  }, [sig, v && v.dirty]);
  if (!show) return null;
  // mode: 'move' | 'chip' (move the chip, click re-opens) | 'r' | 'b' | 'rb' (resize edges / corner)
  const grab = (e, mode) => {
    if (e.target.closest && e.target.closest('button') && mode !== 'chip') return;
    e.preventDefault(); e.stopPropagation();
    const el = box.current || e.currentTarget;
    const host = el.parentNode.getBoundingClientRect(), r = el.getBoundingClientRect();
    const x0 = e.clientX, y0 = e.clientY, ox = r.left - host.left, oy = r.top - host.top, w0 = pvState.w, h0 = pvState.h;
    let moved = false;
    const mv = (ev) => {
      const dx = ev.clientX - x0, dy = ev.clientY - y0;
      if (!moved && Math.abs(dx) + Math.abs(dy) < 4) return;
      moved = true;
      if (mode === 'move') set({ x: Math.max(0, Math.min(host.width - r.width, ox + dx)), y: Math.max(0, Math.min(host.height - r.height, oy + dy)) });
      else if (mode === 'chip') set({ cx: Math.max(0, Math.min(host.width - r.width, ox + dx)), cy: Math.max(0, Math.min(host.height - r.height, oy + dy)) });
      else {
        const p = {};
        if (pvState.x == null) { p.x = ox; p.y = oy; } // leave the bottom-right anchor
        if (mode.includes('r')) p.w = Math.max(120, Math.min(host.width - ox, w0 + dx));
        if (mode.includes('b')) p.h = Math.max(80, Math.min(host.height - oy - 24, h0 + dy));
        set(p);
      }
    };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); if (mode === 'chip' && !moved) set({ open: true }); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  };
  const pos = (x, y) => (x == null ? { right: '12px', bottom: '12px' } : { left: x + 'px', top: y + 'px' });
  if (!pvState.open) return <button class="sh-btn sc-pv-chip" ref={box} style={pos(pvState.cx, pvState.cy)} onPointerDown={(e) => grab(e, 'chip')} data-scene="campreview-show">{ts('view.camPrevShow')}</button>;
  return (
    <div class="sc-pv" ref={box} style={{ ...pos(pvState.x, pvState.y), width: pvState.w + 'px' }} data-scene="campreview">
      <div class="sc-pv-h" onPointerDown={(e) => grab(e, 'move')}><span>{ts('view.camPrev')}</span><button class="sc-pv-x" title={ts('view.camPrevHide')} onClick={() => set({ open: false })} data-scene="campreview-hide">—</button></div>
      <div class="sc-pv-b" style={{ height: pvState.h + 'px' }}><canvas ref={cv} width="1" height="1" style={{ width: fw + 'px', height: fh + 'px' }} /></div>
      <div class="sc-pv-er" onPointerDown={(e) => grab(e, 'r')} data-scene="pv-er" />
      <div class="sc-pv-eb" onPointerDown={(e) => grab(e, 'b')} data-scene="pv-eb" />
      <div class="sc-pv-sz" onPointerDown={(e) => grab(e, 'rb')} data-scene="pv-sz" />
    </div>
  );
}

function WarnToast() {
  useStore();
  const ws = ctx.warnings;
  if (!ws.length) return null;
  const idx = routeIndex(M.level);
  const names = [...new Set(ws.map((w) => { const r = findRoute(M.level, w.ref.id); return r ? routeTitle(r, idx.get(r.id)) : w.ref.id; }))];
  return (
    <div class="sc-warn" role="alert" data-scene="warn">
      <span class="sc-warn-ic">⚠</span>
      <span class="sc-warn-t">{ts('w.disconnected', { list: names.slice(0, 3).join(', ') + (names.length > 3 ? ` +${names.length - 3}` : '') })}</span>
      {ws.length === 1
        ? <button class="sh-btn primary" onClick={() => fixRoute(ws[0].ref.id)} data-scene="warn-fix">{ts('w.fix')}</button>
        : <button class="sh-btn primary" onClick={() => fixAll()} data-scene="warn-fix">{ts('w.fixAll')}</button>}
      <button class="sh-btn" onClick={() => clearWarnings()}>{ts('w.dismiss')}</button>
    </div>
  );
}

function hint() {
  if (M.tool === 'route') return ts('hint.route');
  if (M.tool === 'move') return ts('hint.move');
  return ts('hint.select');
}

export function Scene3DView({ active = true }) {
  useStore();
  const ids = selNodes(sceneModel(ctx.env || assets.env), M.sel);
  return (
    <div class="sc-vp">
      <ViewportPane active={active} />
      <WarnToast />
      <CamPreview />
      <div class="vx-hint">{hint()}{ids.length ? ` · ${ids.length === 1 ? nodeName(sceneModel(ctx.env || assets.env), M.level, ids[0]) : ts('i.multi', { n: ids.length })}` : ''}</div>
    </div>
  );
}
