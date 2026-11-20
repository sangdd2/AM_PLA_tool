// studio-ui/1 DOM runtime: one renderer for the studio's UI stage, the studio playtest and the exported ad (same code, same document).
//   const ui = createUi({ container, doc, bank, onAction(action, el, screen), editable })
//   await ui.ready; ui.show('hud'); ui.update(dt, scope); ui.layout(); ui.setDoc(doc); ui.element(id) -> { el, node, u }; ui.destroy()
// Elements are absolutely positioned divs (CSS transforms); no canvas text, no eval, no network (bank paths become object / data URLs of the bank).
// From the Jelly Cat Sort runtime (jelly-ui/1) without its game parts (tutorial hand, praise, timer warning).
// EDITOR (ThoMoc, copied from the studio-ui-editor skill scripts/): + `frames`/`frameInterval` flip-book (Map4 tutorial hand),
// `wrap` (white-space normal), `tint` (multiply colour), data-id/data-ui attributes for tests and the tutorial target picker.
import { normalizeDoc, walkElements, isColor, bindText, readPath } from './doc.mjs';

const CSS = `
.su-ui{position:absolute;inset:0;pointer-events:none;overflow:hidden;user-select:none;-webkit-user-select:none;z-index:5}
.su-screen{position:absolute;inset:0}
.su-el{position:absolute;left:0;top:0;transform-origin:50% 50%;box-sizing:border-box}
.su-el.su-hit{pointer-events:auto;cursor:pointer}
.su-in{position:absolute;inset:0;transform-origin:50% 50%;background-size:100% 100%;background-repeat:no-repeat}
.su-text{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;white-space:nowrap;line-height:1;paint-order:stroke fill}
.su-fill{position:absolute;left:0;top:0;bottom:0;background-size:100% 100%;overflow:hidden}
.su-9{position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none}
@keyframes su-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.08)}}
@keyframes su-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-6%)}}
@keyframes su-wiggle{0%,100%{transform:rotate(0)}25%{transform:rotate(-8deg)}75%{transform:rotate(8deg)}}
@keyframes su-tap{0%{transform:scale(1)}66%{transform:scale(1.2)}100%{transform:scale(1)}}
@keyframes su-shine{0%,100%{filter:brightness(1)}50%{filter:brightness(1.25)}}
@keyframes su-in-pop{0%{transform:scale(0)}70%{transform:scale(1.12)}100%{transform:scale(1)}}
@keyframes su-in-zoom{0%{transform:scale(2.2);opacity:0}100%{transform:scale(1);opacity:1}}
@keyframes su-in-fade{0%{opacity:0}100%{opacity:1}}
@keyframes su-in-slideDown{0%{transform:translateY(-120%);opacity:0}100%{transform:none;opacity:1}}
@keyframes su-in-slideUp{0%{transform:translateY(120%);opacity:0}100%{transform:none;opacity:1}}
.su-idle-pulse{animation:su-pulse 1.2s ease-in-out infinite}.su-idle-float{animation:su-float 2s ease-in-out infinite}.su-idle-wiggle{animation:su-wiggle 1.4s ease-in-out infinite}
.su-idle-tap{animation:su-tap 1.05s ease-in-out infinite}.su-idle-shine{animation:su-shine 1.6s ease-in-out infinite}
.su-ed .su-el{pointer-events:auto}
`;

const ANCHOR = { tl: [0, 0], tc: [0.5, 0], tr: [1, 0], ml: [0, 0.5], mc: [0.5, 0.5], mr: [1, 0.5], bl: [0, 1], bc: [0.5, 1], br: [1, 1] };
export const anchorOf = (a) => (Array.isArray(a) ? a : ANCHOR[a] || ANCHOR.mc);
const pivotOf = (p) => (Array.isArray(p) ? p : [0.5, 0.5]);
const SCALE_FN = { fit: (s, d) => Math.min(s.w / d.w, s.h / d.h), fill: (s, d) => Math.max(s.w / d.w, s.h / d.h), width: (s, d) => s.w / d.w, height: (s, d) => s.h / d.h };
// Unity CanvasScaler (ScaleWithScreenSize): uniform scale 2^lerp(log2(w/refW), log2(h/refH), match); docs without unity.canvas.match fit the canvas (min)
const unitOf = (doc, w, h) => { const m = doc.unity && doc.unity.canvas && doc.unity.canvas.match; return typeof m === 'number' ? 2 ** ((1 - m) * Math.log2(w / doc.design.w) + m * Math.log2(h / doc.design.h)) : Math.min(w / doc.design.w, h / doc.design.h); };
const shownOf = (v) => v !== undefined && v !== null && v !== false;

export function createUi({ container, doc: rawDoc, bank, onAction = () => {}, editable = false }) {
  let doc = normalizeDoc(rawDoc);
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const root = document.createElement('div'); root.className = 'su-ui' + (editable ? ' su-ed' : ''); container.appendChild(root);
  const urls = {}, imgs = {};          // imgs: decoded 9-slice sources
  const nodes = new Map();            // element id -> { el, node, inner, text, fill, screen, u, value }
  const screens = {};                 // screen -> div
  let size = { w: 1, h: 1, u: 1 }, scope = {}, shown = new Set(), gen = 0, clock = 0;

  async function loadAssets() {
    const get = async (v) => {
      if (!v) return null;
      if (/^(data:|blob:|https?:)/.test(v)) return v;
      try { return bank ? await bank.url(v) : null; } catch { return null; }
    };
    await Promise.all(Object.entries(doc.assets || {}).map(async ([id, v]) => { urls[id] = await get(v); }));
    await Promise.all(Object.keys(doc.nineSlice || {}).map((id) => urls[id] && new Promise((ok) => { const im = new Image(); im.onload = () => { imgs[id] = im; ok(); }; im.onerror = ok; im.src = urls[id]; })));
    await Promise.all(Object.values(doc.fonts || {}).map(async (f) => {
      if (!f || !f.src || typeof FontFace === 'undefined') return;
      try {
        const src = /^data:/.test(f.src) ? f.src : await get(f.src);
        if (!src) return;
        const face = new FontFace(f.family, `url(${src})`); await face.load(); document.fonts.add(face);
      } catch { /* the fallback font stays */ }
    }));
  }
  const fontOf = (k) => { const f = (doc.fonts || {})[k] || Object.values(doc.fonts || {})[0]; return f ? `'${f.family}', ${f.fallback || 'sans-serif'}` : 'sans-serif'; };
  const isSliced = (id) => !!(id && (doc.nineSlice || {})[id] && urls[id]);
  const imgCss = (id) => {
    if (!id) return '';
    if (isColor(id)) return `background:${id};`;
    const u = urls[id]; if (!u) return '';
    return isSliced(id) ? '' : `background-image:url(${u});`;   // sliced images are drawn by nine()
  };
  // 9-slice on a canvas with whole-pixel slice edges: CSS border-image leaves hairline seams between slices at fractional sizes / under transforms.
  // Borders keep slice * 0.5 CSS px; an axis shorter than the whole image at that scale is scaled uniformly, so the middle never collapses.
  // byH (progress frame + fill): borders scale with the box height, so round caps stay round at any w / h.
  function nine(host, id, w, h, byH) {
    let cv = host.querySelector(':scope>canvas.su-9');
    const im = imgs[id], s = doc.nineSlice[id];
    if (!im || !s || w < 1 || h < 1) { if (cv) cv.remove(); return; }
    if (!cv) { cv = document.createElement('canvas'); cv.className = 'su-9'; host.prepend(cv); }
    const r = Math.min(3, (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1), W = Math.round(w * r), H = Math.round(h * r);
    if (cv.width === W && cv.height === H && cv.dataset.k === id + (byH ? '|h' : '')) return;
    cv.dataset.k = id + (byH ? '|h' : '');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d'); if (!g) return;
    g.clearRect(0, 0, W, H); g.imageSmoothingQuality = 'high';
    const [t, rt, b, l] = s, iw = im.naturalWidth, ih = im.naturalHeight, base = byH ? H / ih : 0.5 * r;
    const cut = (D, a, c, n) => (D < n * base ? [0, Math.round(a * D / n), Math.round((n - c) * D / n), D] : [0, Math.round(a * base), D - Math.round(c * base), D]);
    const sx = [0, l, iw - rt, iw], sy = [0, t, ih - b, ih], dx = cut(W, l, rt, iw), dy = cut(H, t, b, ih);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const sw = sx[i + 1] - sx[i], sh = sy[j + 1] - sy[j], dw = dx[i + 1] - dx[i], dh = dy[j + 1] - dy[j];
      if (sw > 0 && sh > 0 && dw > 0 && dh > 0) g.drawImage(im, sx[i], sy[j], sw, sh, dx[i], dy[j], dw, dh);
    }
  }

  function build() {
    nodes.clear();
    for (const s of Object.keys(screens)) { screens[s].remove(); delete screens[s]; }
    for (const [name, list] of Object.entries(doc.screens)) {
      const sc = document.createElement('div'); sc.className = 'su-screen'; sc.dataset.screen = name; sc.style.display = shown.has(name) ? '' : 'none';
      root.appendChild(sc);
      screens[name] = sc;
      const make = (e, parent) => {
        const node = document.createElement('div'); node.className = 'su-el'; node.dataset.id = e.id; node.dataset.ui = 'doc.' + e.id; if (e.fx) node.dataset.fx = e.fx; if (e.action === 'cta' && !editable && (e.w || 0) < 2000) node.dataset.btn = 'cta'; // the network/test DOM contract of the CTA button
        const inner = document.createElement('div'); inner.className = 'su-in'; node.appendChild(inner);
        const rec = { el: e, node, inner, screen: name, value: 0 };
        if (e.type === 'progress') {
          inner.style.cssText += imgCss(e.frame); if (isSliced(e.frame)) rec.slice = e.frame;
          const fill = document.createElement('div'); fill.className = 'su-fill'; inner.appendChild(fill); rec.fill = fill;
        } else if (e.type !== 'group' && (e.img || e.fill)) { inner.style.cssText += imgCss(e.img || e.fill); if (isSliced(e.img || e.fill)) rec.slice = e.img || e.fill; }
        if (e.text !== undefined) { const t = document.createElement('div'); t.className = 'su-text'; inner.appendChild(t); rec.text = t; }
        if ((e.action && e.action !== 'none') || editable) {
          node.classList.add('su-hit');
          if (!editable) node.addEventListener('click', (ev) => { ev.stopPropagation(); onAction(e.action, e, name); });   // click, not pointerdown: a touch pointerdown is no user gesture (store popup blocked)
        }
        nodes.set(e.id, rec);
        (parent ? nodes.get(parent.id).inner : sc).appendChild(node);
        for (const c of e.children || []) make(c, e);
      };
      for (const e of list) make(e, null);
    }
    layout();
    paint();
  }

  // the pivot sits at anchor point + (x, y) * u; u: the screen's fit unit, the element's own scaleMode, or the parent's
  function place(rec, parentRec) {
    const e = rec.el, n = rec.node;
    const u = rec.u = e.scaleMode && SCALE_FN[e.scaleMode] ? SCALE_FN[e.scaleMode](size, doc.design) : parentRec ? parentRec.u : size.u;
    const w = e.w * u, h = e.h * u, [ax, ay] = anchorOf(e.anchor), [px, py] = pivotOf(e.pivot);
    let cx, cy;
    if (parentRec) { const pe = parentRec.el; cx = ax * pe.w * parentRec.u + (e.x || 0) * u; cy = ay * pe.h * parentRec.u + (e.y || 0) * u; }
    else { cx = ax * size.w + (e.x || 0) * u; cy = ay * size.h + (e.y || 0) * u; }
    n.style.width = w + 'px'; n.style.height = h + 'px'; n.style.transformOrigin = `${px * 100}% ${py * 100}%`;
    n.style.transform = `translate(${cx - w * px}px,${cy - h * py}px) rotate(${e.rot || 0}deg) scale(${e.scaleX ?? e.scale ?? 1},${e.scaleY ?? e.scale ?? 1})`;
    if (rec.slice) nine(rec.inner, rec.slice, w, h, e.type === 'progress');
    rec.inner.style.borderRadius = e.radius ? e.radius * u + 'px' : '';
    if (!rec.text || e.type === 'button') { // UI-EDITOR: Viền (border) and Bóng (shadow) of image / button boxes
      rec.inner.style.boxShadow = e.border ? `inset 0 0 0 ${e.border * u}px ${e.borderColor || '#000'}` : '';
      rec.inner.style.filter = e.shadow && e.type !== 'text' ? `drop-shadow(0 ${4 * u}px ${6 * u}px rgba(0,0,0,.4))` : '';
    }
    if (rec.fill) rec.fill.style.borderRadius = rec.inner.style.borderRadius;
    n.style.opacity = e.opacity ?? 1;
    if (rec.text) {
      const t = rec.text;
      t.style.fontFamily = fontOf(e.font); t.style.fontSize = (e.size || 40) * u + 'px'; t.style.color = e.color || '#fff';
      t.style.fontWeight = e.bold === false ? '400' : '900';
      t.style.webkitTextStroke = e.stroke ? `${e.stroke * u * 2}px ${e.strokeColor || '#000'}` : '';
      t.style.textShadow = e.shadow ? `0 ${3 * u}px ${6 * u}px rgba(0,0,0,.35)` : '';
      t.style.whiteSpace = e.wrap ? 'normal' : 'nowrap';
    }
    if (e.tint && !rec.slice) { rec.inner.style.backgroundColor = e.tint; rec.inner.style.backgroundBlendMode = 'multiply'; rec.inner.style.webkitMaskImage = urls[e.img] ? `url(${urls[e.img]})` : ''; rec.inner.style.webkitMaskSize = '100% 100%'; }
    const anim = e.anim || {};
    rec.inner.className = 'su-in' + (anim.idle && anim.idle !== 'none' && !editable ? ' su-idle-' + anim.idle : '');
  }
  function layout() {
    // layout px, not the rect: the Preview frame is CSS-scaled and a rect would shrink the canvas twice
    const w = container.offsetWidth || container.getBoundingClientRect().width;
    const h = container.offsetHeight || container.getBoundingClientRect().height;
    size = { w: Math.max(1, w), h: Math.max(1, h) };
    size.u = unitOf(doc, size.w, size.h);
    for (const list of Object.values(doc.screens)) walkElements(list, (e, parent) => { const rec = nodes.get(e.id); if (rec) place(rec, parent && nodes.get(parent.id)); });
    paint();
  }
  // texts, bars and `when` visibility from the scope (cheap: writes the DOM only on change)
  function paint() {
    for (const rec of nodes.values()) {
      const e = rec.el;
      if (rec.text) { const v = bindText(e.text, scope); if (rec.text.textContent !== v) rec.text.textContent = v; }
      if (rec.fill) {
        const re = e, u = rec.u || size.u, p = Math.max(0, Math.min(1, rec.value)), ins = re.inset || [0, 0, 0, 0];
        const fw = Math.max(0, re.w * u - (ins[1] + ins[3]) * u), fh = Math.max(0, re.h * u - (ins[0] + ins[2]) * u);
        const css = imgCss(re.fill) + `left:${ins[3] * u}px;top:${ins[0] * u}px;bottom:auto;width:${fw * p}px;height:${fh}px;border-radius:${rec.inner.style.borderRadius || 0}`;
        if (rec.fill._css !== css) { rec.fill._css = css; rec.fill.style.cssText = css; }
        if (isSliced(re.fill)) {
          const im = imgs[re.fill], s9 = doc.nineSlice[re.fill], dw = Math.max(fw * p, im ? (s9[1] + s9[3]) * fh / im.naturalHeight : 0);   // never narrower than its caps; the box clips
          nine(rec.fill, re.fill, dw, fh, true);
          const cv = rec.fill.querySelector(':scope>canvas.su-9'); if (cv) cv.style.width = dw + 'px';
        }
      }
      const disp = e.visible === false || (e.when && !editable && !shownOf(readPath(scope, e.when))) ? 'none' : '';
      if (rec.node.style.display !== disp) rec.node.style.display = disp;
    }
  }

  function playIn(name) {
    if (editable) return;
    for (const rec of nodes.values()) {
      if (rec.screen !== name) continue;
      const a = rec.el.anim || {};
      if (!a.in || a.in === 'none') continue;
      const inner = rec.inner, idle = inner.className;
      inner.className = 'su-in'; inner.style.animation = 'none'; void inner.offsetWidth;   // restart
      inner.style.animation = `su-in-${a.in} ${a.dur || 0.45}s cubic-bezier(.2,.9,.3,1.2) ${a.delay || 0}s both`;
      const g = gen;
      setTimeout(() => { if (g === gen) { inner.style.animation = ''; inner.className = idle; } }, ((a.delay || 0) + (a.dur || 0.45)) * 1000 + 30);
    }
  }
  function show(name) { shown.add(name); if (screens[name]) { screens[name].style.display = ''; playIn(name); } }
  function hide(name) { shown.delete(name); if (screens[name]) screens[name].style.display = 'none'; }

  const api = {
    root, get doc() { return doc; }, get size() { return size; }, nodes,
    ready: null,
    layout, show, hide, isShown: (n) => shown.has(n), screens: () => Object.keys(doc.screens),
    /** replace the document (editor, live drag): keeps the shown screens */
    async setDoc(d) { doc = normalizeDoc(d); gen++; await loadAssets(); build(); },
    /** every frame: scope = { texts, time, phase, ...GameAdapter.ui.hud(snapshot) }; bars tween to their value in 0.2 s */
    update(dt, s) {
      if (s) scope = s;
      clock += dt >= 1 ? 0 : dt;
      for (const rec of nodes.values()) {   // EDITOR: flip-book images (frames: [asset ids], frameInterval s)
        const fr = rec.el.frames;
        if (!Array.isArray(fr) || fr.length < 2 || editable) continue;
        const id = fr[Math.floor(clock / (rec.el.frameInterval || 0.3)) % fr.length];
        const u = urls[id];
        if (u && rec._frame !== id) { rec._frame = id; rec.inner.style.backgroundImage = `url(${u})`; }
      }
      for (const rec of nodes.values()) if (rec.fill) {
        const v = +readPath(scope, rec.el.bind || 'progress') || 0;
        rec.value = dt >= 1 ? v : rec.value + (v - rec.value) * Math.min(1, dt / 0.2);
      }
      paint();
    },
    element: (id) => nodes.get(id),
    destroy() { gen++; root.remove(); style.remove(); },
  };
  api.ready = loadAssets().then(build);
  return api;
}
