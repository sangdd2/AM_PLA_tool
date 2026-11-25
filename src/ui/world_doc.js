// World-space billboards from a studio-ui/1 document's `world` templates (data/ui/map4.studio-ui.json: plane bubbles,
// slot / gate unlock pin + price tag). DOM only (no three): the host projects each item's world anchor to screen px and
// gives the screen size of one metre there. Owner VIEW (docs/VIEW.md §3).
//
//   const wd = createWorldDoc({ root, doc, assets, boost })
//   wd.update(items, { t, W, H })   items: [{ key, template:'plane'|'slot'|'gate', x, y (anchor px), ppm (px per metre),
//                                            state, scope {reward, price, progress}, btn (data-btn id | null), btnState
//                                            (data-state of the tap button; default = state), guided, behind }]
//   wd.targets() -> {btn: {x, y, w, h}}  tap rects (centre + size, px of root), for the tutorial hand / tests
//   wd.measure() -> [{elementId, rect, interactive, minTouchPx, occludedBy: [], component: 'world'}]
//   wd.destroy()
// Element keys: img, text ({reward|int} / {price|int}), tint (multiply), frames + frameInterval, fillMethod 'radial360'
// (bind: scope.progress), anim.idle 'pulse' | 'tap', introMove {to, delay, dur, ease, fade} (played when the element
// appears), follow (the item anchor is the follow target), opacity, rot, scale, children. Which root elements show for a
// state: the element's `state` text (Unity indicator names, see STATE_OF). Tap area >= minHit px (generous hit).
const STATE_OF = [ // doc element `state` text -> item state
  [/^servicing/i, 'servicing'], [/a gate is free/i, 'ready'], [/^ready to leave|collect/i, 'collect'], [/all gates busy/i, 'busy'],
  [/emoji/i, 'emoji'], [/tap area/i, 'tap'], [/launcher pin/i, 'pin'], [/price tag|buy button/i, 'tag'],
];
export const stateOfElement = (e) => { for (const [re, s] of STATE_OF) if (re.test(e.state || '')) return s; return null; };
const ANCHOR = { tl: [0, 0], tc: [0.5, 0], tr: [1, 0], ml: [0, 0.5], mc: [0.5, 0.5], mr: [1, 0.5], bl: [0, 1], bc: [0.5, 1], br: [1, 1] };
const EASE = { linear: (x) => x, outCubic: (x) => 1 - (1 - x) ** 3, outBack: (x) => 1 + 2.70158 * (x - 1) ** 3 + 1.70158 * (x - 1) ** 2, inOutSine: (x) => -(Math.cos(Math.PI * x) - 1) / 2 };
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const CSS = `.wd-root{position:absolute;inset:0;pointer-events:none;overflow:hidden}
.wd-item{position:absolute;left:0;top:0;width:0;height:0;will-change:transform}
.wd-el{position:absolute;left:0;top:0;box-sizing:border-box;background-size:100% 100%;background-repeat:no-repeat;transform-origin:50% 50%}
.wd-tx{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;white-space:nowrap;line-height:1;font-weight:900;paint-order:stroke fill}
.wd-hit{position:absolute;pointer-events:auto;cursor:pointer;border-radius:50%;background:transparent;border:0;padding:0;margin:0}
@keyframes wdPulse{0%,100%{scale:1}50%{scale:1.15}} @keyframes wdTap{0%,100%{scale:1}50%{scale:.88}}
@keyframes wdPop{0%{scale:.3}70%{scale:1.12}100%{scale:1}}
.wd-pulse{animation:wdPulse .6s ease-in-out infinite alternate}.wd-tapA{animation:wdTap .6s ease-in-out infinite}
.wd-pop{animation:wdPop .25s cubic-bezier(.2,.9,.3,1.3) both}
.wd-guided .wd-pin{filter:drop-shadow(0 0 6px #ffe14d) drop-shadow(0 0 2px #fff)}`;

export function createWorldDoc({ root: host, doc: d, assets, boost = 1.5, minHit = 48, font = null, ppmRef = 40 }) {
  const doc = host.ownerDocument;
  if (!doc.getElementById('wd-css')) { const s = doc.createElement('style'); s.id = 'wd-css'; s.textContent = CSS; doc.head.appendChild(s); }
  const root = doc.createElement('div');
  root.className = 'wd-root';
  host.appendChild(root);
  const T = (d && d.world) || {};
  const tpl = (k) => (T[k] && T[k].same ? T[T[k].same] : T[k]) || null;
  const fam = font || (d && d.fonts && d.fonts.main ? `'${d.fonts.main.family}', ${d.fonts.main.fallback || 'sans-serif'}` : 'sans-serif');
  const url = (id) => (id && assets && assets.image ? assets.image(id) : null);
  const items = new Map(); // key -> rec
  let rects = [];

  function build(e, parent, rec) {
    const n = doc.createElement('div');
    n.className = 'wd-el';
    n.dataset.wd = e.id;
    const r = { e, n, kids: [], tx: null, shownAt: -1, frame: -1 };
    const u = url(e.img);
    if (e.img && u) {
      if (e.tint) n.style.cssText += `background-image:url(${u});background-color:${e.tint};background-blend-mode:multiply;-webkit-mask:url(${u}) 0 0/100% 100%;mask:url(${u}) 0 0/100% 100%`;
      else n.style.backgroundImage = `url(${u})`;
    } else if (e.img && e.tint) n.style.cssText += `background:${e.tint};border-radius:40%`; // image not shipped: tinted bubble
    if (e.img === 'pin_unlock' || /^pin_/.test(e.img || '')) n.classList.add('wd-pin');
    if (typeof e.text === 'string') { r.tx = doc.createElement('div'); r.tx.className = 'wd-tx'; n.appendChild(r.tx); }
    if (e.anim && e.anim.idle) n.classList.add(e.anim.idle === 'tap' ? 'wd-tapA' : 'wd-pulse');
    (parent ? parent.n : rec.box).appendChild(n);
    for (const c of e.children || []) r.kids.push(build(c, r, rec));
    return r;
  }
  function make(key, template) {
    const t = tpl(template);
    const box = doc.createElement('div');
    box.className = 'wd-item';
    box.dataset.wdItem = key;
    root.appendChild(box);
    const rec = { key, template, box, roots: [], hit: null, state: null };
    for (const e of (t && t.elements) || []) {
      if (e.opacity === 0 && stateOfElement(e) === 'tap') continue; // Unity's alpha-0 tap area: replaced by the generous hit below
      const r = build(e, null, rec);
      r.st = stateOfElement(e);
      rec.roots.push(r);
    }
    const hit = doc.createElement('button');
    hit.type = 'button';
    hit.className = 'wd-hit';
    hit.setAttribute('aria-label', template);
    box.appendChild(hit);
    rec.hit = hit;
    items.set(key, rec);
    return rec;
  }
  const fill = (s, scope) => s.replace(/\{(\w+)(\|int)?\}/g, (_, k, i) => { const v = scope[k]; return v == null ? '' : i ? String(Math.round(+v)) : String(v); });

  // place one element (k = px per canvas px); returns its rect relative to the item anchor when visible
  function place(r, pw, ph, k, t, scope, visible, out) {
    const e = r.e;
    const show = visible && e.visible !== false;
    r.n.style.display = show ? '' : 'none';
    if (!show) { r.shownAt = -1; return; }
    if (r.shownAt < 0) { r.shownAt = t; if (!e.introMove && !r.parentShown) { r.n.classList.remove('wd-pop'); void r.n.offsetWidth; r.n.classList.add('wd-pop'); } }
    const w = e.w * k, h = e.h * k;
    const [ax, ay] = ANCHOR[e.anchor] || (Array.isArray(e.anchor) ? e.anchor : ANCHOR.mc);
    const [px, py] = Array.isArray(e.pivot) ? e.pivot : [0.5, 0.5];
    let x = ax * pw + (e.x || 0) * k - w * px, y = ay * ph + (e.y || 0) * k - h * py;
    let op = e.opacity ?? 1;
    const im = e.introMove;
    if (im && Array.isArray(im.to)) {
      const u = clamp01((t - r.shownAt - (im.delay || 0)) / Math.max(0.01, im.dur || 1)), f = (EASE[im.ease] || EASE.outCubic)(u);
      x += (im.to[0] - (e.x || 0)) * k * f; y += (im.to[1] - (e.y || 0)) * k * f;
      if (im.fade) op *= 1 - u;
    }
    if (Array.isArray(e.frames) && e.frames.length) {
      const i = Math.floor(t / (e.frameInterval || 0.3)) % e.frames.length;
      if (i !== r.frame) { r.frame = i; const u = url(e.frames[i]); if (u) r.n.style.backgroundImage = `url(${u})`; }
    }
    if (e.fillMethod === 'radial360') {
      const p = (clamp01(+scope[e.bind || 'progress'] || 0) * 100).toFixed(1);
      const m = `conic-gradient(#000 ${p}%, transparent ${p}%)`;
      r.n.style.webkitMaskImage = m; r.n.style.maskImage = m;
    }
    r.n.style.width = w + 'px'; r.n.style.height = h + 'px';
    r.n.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${e.rot || 0}deg) scale(${e.scale ?? 1})`;
    r.n.style.opacity = String(op);
    if (r.tx) {
      const s = fill(e.text, scope);
      if (r.tx.textContent !== s) r.tx.textContent = s;
      r.tx.style.cssText = `font-family:${fam};font-size:${((e.size || 30) * k).toFixed(1)}px;color:${e.color || '#fff'};-webkit-text-stroke:${((e.stroke || 0) * k * 2).toFixed(1)}px ${e.strokeColor || '#000'}`;
    }
    for (const c of r.kids) { c.parentShown = true; place(c, w, h, k, t, scope, true, null); }
    if (out) out.push({ x: x + w / 2, y: y + h / 2, w: w * (e.scale ?? 1), h: h * (e.scale ?? 1) });
  }

  // items are placed exactly at their world anchor: no collision avoidance, bubbles may overlap
  // scale (host px per authored px, src/ui/scaler.js) given: a bubble keeps one size relative to the canvas (ppmRef px per
  // metre x scale) and only its anchor follows the camera; without it the size follows the camera zoom (item ppm)
  function update(list, { t = 0, scale = 0 } = {}) {
    const seen = new Set();
    rects = [];
    for (const it of list) {
      seen.add(it.key);
      const rec = items.get(it.key) || make(it.key, it.template);
      const on = !it.behind && it.state && it.state !== 'hidden';
      rec.box.style.display = on ? '' : 'none';
      if (!on) { for (const r of rec.roots) r.shownAt = -1; rec.state = null; continue; }
      const k = ((scale > 0 ? ppmRef * scale : it.ppm) / ((tpl(it.template) || {}).pxPerUnit || 10)) * boost * (it.scale || 1);
      const states = Array.isArray(it.state) ? it.state : [it.state];
      const vis = [];
      for (const r of rec.roots) place(r, 0, 0, k, t, it.scope || {}, states.includes(r.st), vis);
      rec.box.style.transform = `translate(${it.x.toFixed(1)}px,${it.y.toFixed(1)}px)`;
      rec.box.classList.toggle('wd-guided', !!it.guided);
      rec.box.style.zIndex = String((it.z || 0) + (it.guided ? 3 : it.btn ? 2 : 1)); // it.z = slot stack base (planes), unlock pins 0
      // union of the visible roots = the bubble; tap area: that box grown to >= minHit px, centred on it
      if (vis.length) {
        const x0 = Math.min(...vis.map((v) => v.x - v.w / 2)), x1 = Math.max(...vis.map((v) => v.x + v.w / 2));
        const y0 = Math.min(...vis.map((v) => v.y - v.h / 2)), y1 = Math.max(...vis.map((v) => v.y + v.h / 2));
        const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hw = Math.max(minHit, x1 - x0), hh = Math.max(minHit, y1 - y0);
        const hs = rec.hit.style;
        hs.left = (cx - hw / 2).toFixed(1) + 'px'; hs.top = (cy - hh / 2).toFixed(1) + 'px'; hs.width = hw.toFixed(1) + 'px'; hs.height = hh.toFixed(1) + 'px';
        if (it.btn) { rec.hit.dataset.btn = it.btn; rec.hit.style.display = ''; } else { delete rec.hit.dataset.btn; rec.hit.style.display = 'none'; }
        // DOM contract of tap targets (createUI's truck / unlock buttons; export_mobile, net_e2e, networks pick on these)
        rec.hit.dataset.state = it.btnState || states.join('+');
        if (it.guided) rec.hit.dataset.guided = '1'; else delete rec.hit.dataset.guided;
        const r = { id: it.btn || it.key, key: it.key, interactive: !!it.btn, x: it.x + cx, y: it.y + cy, w: hw, h: hh };
        rects.push(r);
      }
      rec.state = states.join('+');
      rec.box.dataset.state = rec.state;
    }
    for (const [k, rec] of items) if (!seen.has(k)) { rec.box.remove(); items.delete(k); }
  }

  return {
    root,
    update,
    rects: () => rects.slice(),
    targets() { const o = {}; for (const r of rects) if (r.interactive) o[r.id] = { x: r.x, y: r.y, w: r.w, h: r.h }; return o; },
    measure() {
      const inter = (a, b) => Math.max(0, Math.min(a.x + a.w / 2, b.x + b.w / 2) - Math.max(a.x - a.w / 2, b.x - b.w / 2)) * Math.max(0, Math.min(a.y + a.h / 2, b.y + b.h / 2) - Math.max(a.y - a.h / 2, b.y - b.h / 2));
      return rects.map((r) => ({ elementId: r.id, component: 'world.' + r.key.split(':')[0], state: (items.get(r.key) || {}).state || null, interactive: r.interactive,
        rect: { x: r.x - r.w / 2, y: r.y - r.h / 2, w: r.w, h: r.h }, minTouchPx: Math.round(Math.min(r.w, r.h)), overflow: false, tooSmall: r.interactive && Math.min(r.w, r.h) < 44, outsideSafe: false,
        occludedBy: r.interactive ? rects.filter((o) => o !== r && o.interactive && inter(r, o) > 0.04 * r.w * r.h).map((o) => o.id) : [] }));
    },
    destroy() { root.remove(); items.clear(); },
  };
}
