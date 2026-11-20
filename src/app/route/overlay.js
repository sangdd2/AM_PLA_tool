// "Đường đi" viewport overlay: every plane route as a polyline in the Cảnh viewport, draggable waypoints + Bezier handles of the
// selected route. Attached by the panel to window.__vp; all edits go through M.drag / M.commit on level.layout (undo/redo, saved
// with the project or variant) and rebuildLayout(), so the sim, Preview and export read the same routesSampled.
import * as THREE from 'three';
import { M } from '../store.js';
import { routeIds, routeLayout, routeSampled, movePoint, moveHandle, addPoint } from '../../games/airport/routes.js';

export const rtState = () => ({ route: 'toSlot:0', pt: null, add: false, ...(M.ui.rt || {}) });
export const setRt = (p) => M.setUi({ rt: { ...rtState(), ...p } });
const COLOR = { trunk: 0xff9f43, toSlot: 0x46e6ff, slotToGate: 0x38e58f, gateToExit: 0xffb41f, bypass: 0xf27bd6 };
const toV = (p) => new THREE.Vector3(p[0], (p[1] || 0) + 0.6, -p[2]);
const PICK_PX = 16;

export function attachRouteEditor(vp) {
  const group = new THREE.Group();
  group.name = 'route-editor';
  vp.scene.add(group);
  let dirty = true, drag = null, off = false;
  const clear = () => { for (const o of group.children) { o.geometry?.dispose(); o.material?.dispose(); } group.clear(); };

  function build() {
    clear();
    const lo = M.level.layout;
    if (!lo?.routesSampled || !lo.points || vp.view === 'game') return;
    const st = rtState();
    const line = (pts, color, op) => { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map(toV)), new THREE.LineBasicMaterial({ color, transparent: true, opacity: op, depthTest: false })); l.renderOrder = 8; group.add(l); };
    for (const id of routeIds(lo)) {
      if (id === st.route) continue;
      const pts = routeSampled(lo, id);
      if (pts) line(pts, COLOR[id.split(':')[0]], 0.28);
    }
    const g = st.route.split(':')[0], sel = hasRoute(lo, st.route) ? routeSampled(lo, st.route) : null;
    if (sel) line(sel, 0xffffff, 1);
    const rl = hasRoute(lo, st.route) ? routeLayout(lo, st.route) : null;
    if (!rl) return;
    const pos = [], col = [];
    const push = (p, c) => { const v = toV(p); pos.push(v.x, v.y, v.z); const cc = new THREE.Color(c); col.push(cc.r, cc.g, cc.b); };
    for (const it of rl.items) { const pt = lo.points[it.name]; push(pt.pos, it.fixed ? 0x8a93a6 : it.name === st.pt ? 0xffffff : COLOR[g]); }
    const pts = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ size: 13, sizeAttenuation: false, vertexColors: true, depthTest: false }));
    pts.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); pts.geometry.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    pts.renderOrder = 9; group.add(pts);
    const sp = lo.points[st.pt];
    if (sp?.curve) {
      for (const c of [sp.curve.inControl, sp.curve.outControl]) line([sp.pos, c], 0xffe066, 0.9);
      const hp = new THREE.Points(new THREE.BufferGeometry().setFromPoints([toV(sp.curve.inControl), toV(sp.curve.outControl)]), new THREE.PointsMaterial({ size: 10, sizeAttenuation: false, color: 0xffe066, depthTest: false }));
      hp.renderOrder = 10; group.add(hp);
    }
  }
  const hasRoute = (lo, id) => routeIds(lo).includes(id);

  // screen-space pick: waypoints of the selected route, then the handles of the selected point
  function pick(x, y) {
    const lo = M.level.layout, st = rtState();
    if (!hasRoute(lo, st.route)) return null;
    const best = { d: PICK_PX, h: null };
    const test = (p, h) => { const s = vp.project(p), d = Math.hypot(s[0] - x, s[1] - y); if (d < best.d) { best.d = d; best.h = h; } };
    const sp = lo.points[st.pt];
    if (sp?.curve) { test(sp.curve.inControl, { kind: 'handle', which: 'in', name: st.pt }); test(sp.curve.outControl, { kind: 'handle', which: 'out', name: st.pt }); }
    for (const it of routeLayout(lo, st.route).items) test(lo.points[it.name].pos, { kind: 'pt', name: it.name, fixed: it.fixed });
    return best.h;
  }
  // nearest gap of the selected route to a ground point (distance to the control polyline)
  function nearestGap(lo, st, g) {
    const rl = routeLayout(lo, st.route);
    let best = { d: Infinity, k: -1 };
    for (let k = 0; k < rl.items.length - 1; k++) {
      if (!rl.gaps[k]) continue;
      const a = lo.points[rl.items[k].name].pos, b = lo.points[rl.items[k + 1].name].pos;
      const vx = b[0] - a[0], vz = b[2] - a[2], L2 = vx * vx + vz * vz || 1;
      const t = Math.max(0, Math.min(1, ((g[0] - a[0]) * vx + (g[2] - a[2]) * vz) / L2));
      const d = Math.hypot(g[0] - (a[0] + vx * t), g[2] - (a[2] + vz * t));
      if (d < best.d) best = { d, k };
    }
    return best.k;
  }

  const local = (e) => { const r = vp.canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function onDown(e) {
    if (off || e.button !== 0 || e.altKey || vp.view === 'game' || !M.level.layout?.points) return;
    const [x, y] = local(e), st = rtState(), lo = M.level.layout;
    if (st.add) {
      const g = vp.groundAt(x, y), k = g ? nearestGap(lo, st, g) : -1;
      e.stopImmediatePropagation(); e.preventDefault();
      if (k < 0) return;
      let name = null;
      M.commit('Thêm điểm đường đi', (l) => { name = addPoint(l.layout, st.route, k, g); });
      setRt({ add: false, pt: name });
      return;
    }
    const h = pick(x, y);
    if (!h) return;
    e.stopImmediatePropagation(); e.preventDefault();
    if (h.kind === 'pt') setRt({ pt: h.name });
    if (h.fixed) return; // terminals (slot / gate / exit) move in the 'Sân bay' tab
    drag = { h, id: e.pointerId, session: null, y: lo.points[h.name].pos[1] };
    vp.canvas.setPointerCapture(e.pointerId);
  }
  function onMove(e) {
    if (!drag || drag.id !== e.pointerId) return;
    const [x, y] = local(e), g = vp.groundAt(x, y);
    if (!g) return;
    e.stopImmediatePropagation();
    if (!drag.session) drag.session = M.drag('Kéo điểm đường đi');
    const { h } = drag, p = M.level.layout.points[h.name];
    const yy = h.kind === 'pt' ? drag.y : (h.which === 'in' ? p.curve.inControl[1] : p.curve.outControl[1]);
    drag.session.update((l) => (h.kind === 'pt' ? movePoint(l.layout, h.name, [g[0], yy, g[2]]) : moveHandle(l.layout, h.name, h.which, [g[0], yy, g[2]])));
  }
  function onUp(e) {
    if (!drag || drag.id !== e.pointerId) return;
    if (drag.session) drag.session.end();
    drag = null;
  }
  const opts = { capture: true };
  vp.canvas.addEventListener('pointerdown', onDown, opts);
  vp.canvas.addEventListener('pointermove', onMove, opts);
  vp.canvas.addEventListener('pointerup', onUp, opts);
  vp.canvas.addEventListener('pointercancel', onUp, opts);
  const unsub = M.subscribe(() => { dirty = true; });
  let raf = 0;
  const tick = () => { raf = requestAnimationFrame(tick); if (dirty) { dirty = false; build(); vp.dirty = true; } };
  tick();
  return function detach() {
    off = true; cancelAnimationFrame(raf); unsub();
    for (const [t, f] of [['pointerdown', onDown], ['pointermove', onMove], ['pointerup', onUp], ['pointercancel', onUp]]) vp.canvas.removeEventListener(t, f, opts);
    clear(); group.removeFromParent(); vp.dirty = true;
  };
}
