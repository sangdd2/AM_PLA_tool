// DOM juice over the canvas (no three.js): floating "+$600" text (cash_collect / combo), counter roll + bump of the HUD cash
// (Unity: coinTarget DOScale 1.8 x8 yoyo at CountDelay 1.3 s, DOTween.To 0.5 s OutQuad), and the idle tutorial pulse ring.
// All elements are pooled under one layer div; CSS animations only (compositor), pointer-events none.
import { canvasUnit } from '../../ui/scaler.js';
const CSS = `.fxj{position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:6}
.fxj-t{position:absolute;left:0;top:0;font:900 40px 'TM Lilita One','Arial Rounded MT Bold',Arial,sans-serif;color:#fff;white-space:nowrap;
 -webkit-text-stroke:6px #2b1a00;paint-order:stroke fill;text-shadow:0 4px 0 rgba(0,0,0,.25);animation:fxj-rise var(--d,1s) cubic-bezier(.2,.8,.3,1) forwards}
@keyframes fxj-rise{0%{transform:translate(-50%,-50%) scale(.2);opacity:0}18%{transform:translate(-50%,-80%) scale(1.25);opacity:1}
 35%{transform:translate(-50%,-90%) scale(1)}100%{transform:translate(-50%,-260%) scale(.9);opacity:0}}
.fxj-r{position:absolute;left:0;top:0;width:120px;height:120px;margin:-60px 0 0 -60px;border-radius:50%;border:8px solid rgba(255,255,255,.9);
 box-shadow:0 0 18px rgba(255,255,255,.6);animation:fxj-ring 1.1s ease-out infinite}
@keyframes fxj-ring{0%{transform:scale(.3);opacity:1}100%{transform:scale(1.6);opacity:0}}
.fxj-b{position:absolute;left:0;top:0;width:var(--z,260px);height:var(--z,260px);margin:calc(var(--z,260px)/-2) 0 0 calc(var(--z,260px)/-2);border-radius:50%;
 background:repeating-conic-gradient(from 0deg,var(--c,#fff6c0) 0 6deg,transparent 6deg 30deg);-webkit-mask:radial-gradient(circle,transparent 12%,#000 22%,transparent 70%);
 mask:radial-gradient(circle,transparent 12%,#000 22%,transparent 70%);mix-blend-mode:screen;animation:fxj-burst .7s ease-out forwards}
.fxj-b::after{content:'';position:absolute;inset:30%;border-radius:50%;background:radial-gradient(circle,#fff 0,var(--c,#fff6c0) 35%,transparent 70%)}
@keyframes fxj-burst{0%{transform:scale(.2) rotate(0);opacity:1}60%{opacity:.9}100%{transform:scale(1.5) rotate(40deg);opacity:0}}
.fxj-f{position:absolute;inset:0;background:radial-gradient(circle at 50% 50%,transparent 35%,var(--c,#fff) 130%);animation:fxj-flash .45s ease-out forwards}
@keyframes fxj-flash{0%{opacity:.85}100%{opacity:0}}
.fxj-top{position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:1000}
.fxj-c{position:absolute;top:-4%;width:var(--w);height:calc(var(--w)*.55);background:var(--c);border-radius:2px;animation:fxj-fall var(--d) cubic-bezier(.3,.1,.6,1) var(--l) forwards;opacity:0}
@keyframes fxj-fall{0%{transform:translate(0,0) rotate(0) scaleX(1);opacity:1}50%{transform:translate(calc(var(--x)*.5),56vh) rotate(calc(var(--r)*.5)) scaleX(.35)}100%{transform:translate(var(--x),112vh) rotate(var(--r)) scaleX(1);opacity:1}}
@keyframes fxj-bump{0%,100%{transform:scale(1)}30%{transform:scale(var(--s,1.35))}60%{transform:scale(.92)}}`;

export const DEFAULTS = {
  floatColor: { value: '#7dff5a', label: { vi: 'Màu chữ +$', en: '+$ text colour' } },
  floatSize: { value: 56, min: 20, max: 120, step: 2, label: { vi: 'Cỡ chữ +$', en: '+$ text size (px at 1080 wide)' } },
  floatTime: { value: 1.1, min: 0.4, max: 3, step: 0.1, label: { vi: 'Thời gian bay chữ', en: 'Float time (s)' } },
  bumpScale: { value: 1.35, min: 1, max: 2, step: 0.05, label: { vi: 'Độ nảy ví', en: 'Wallet bump scale' } },
  countTime: { value: 0.5, min: 0, max: 2, step: 0.05, label: { vi: 'Thời gian đếm số', en: 'Count-up time (s)' } },
};

export function create(container, opts = {}) {
  const P = Object.fromEntries(Object.entries(DEFAULTS).map(([k, d]) => [k, opts[k] ?? d.value]));
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const layer = document.createElement('div'); layer.className = 'fxj'; container.appendChild(layer);
  const pool = [], counters = [];
  let ring = null;
  const unit = () => canvasUnit(layer.offsetWidth, layer.offsetHeight) || 1; // the ONE canvas scaler (src/ui/scaler.js), layout px

  /** floating text at screen px (x, y) relative to the container, e.g. '+$600' */
  function floatText(x, y, text, { color = P.floatColor, size = P.floatSize, time = P.floatTime } = {}) {
    const el = pool.pop() || document.createElement('div');
    el.className = 'fxj-t'; el.textContent = text;
    el.style.cssText = `left:${x}px;top:${y}px;color:${color};font-size:${size * unit()}px;--d:${time}s`;
    layer.appendChild(el);
    el.onanimationend = () => { el.remove(); pool.push(el); };
  }
  /** scale bump of any element (HUD coin icon / cash bar) */
  function bump(el, scale = P.bumpScale) { el.style.setProperty('--s', scale); el.style.animation = 'none'; void el.offsetWidth; el.style.animation = 'fxj-bump .32s ease-out'; }
  /** rolls a number in a text element from its shown value to `to` (call update(dt) every frame) */
  function countTo(el, to, time = P.countTime) {
    const c = counters.find((k) => k.el === el) || (counters.push({ el, v: +el.textContent || 0 }), counters[counters.length - 1]);
    Object.assign(c, { from: c.v, to, t: 0, time });
  }
  /** idle tutorial pulse ring at screen px; null hides it */
  function pulse(x, y) {
    if (x == null) { if (ring) ring.style.display = 'none'; return; }
    if (!ring) { ring = document.createElement('div'); ring.className = 'fxj-r'; layer.appendChild(ring); }
    ring.style.display = ''; ring.style.left = x + 'px'; ring.style.top = y + 'px';
  }
  // one-shot DOM element with a CSS animation, recycled on animationend
  function once(cls, css) {
    const el = document.createElement('div'); el.className = cls; el.style.cssText = css; layer.appendChild(el);
    el.onanimationend = () => el.remove();
    return el;
  }
  /** screen-space starburst (rotating rays + glow) at px (x, y): unlock / combo */
  const burst = (x, y, { color = '#fff6c0', size = 260 } = {}) => once('fxj-b', `left:${x}px;top:${y}px;--c:${color};--z:${size * unit()}px`);
  /** soft vignette flash of the whole view (goal / big unlock) */
  const flash = (color = '#ffffff') => once('fxj-f', `--c:${color}`);
  /** DOM confetti rain ABOVE every HUD layer (the end card is opaque: the 3D celebration is behind it) */
  let top = null;
  function rain(n = 60, { colors = ['#ff4d6d', '#ffc93c', '#3ccfff', '#7cff6b', '#b06bff', '#ffffff'], time = 2.6 } = {}) {
    if (!top) { top = document.createElement('div'); top.className = 'fxj-top'; container.appendChild(top); }
    for (let i = 0; i < n; i++) {
      const el = document.createElement('i'); el.className = 'fxj-c';
      const r = (k) => { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };   // deterministic hash
      el.style.cssText = `left:${(r(1) * 100).toFixed(1)}%;--w:${(8 + r(2) * 8) * unit() * 1.6}px;--c:${colors[i % colors.length]};--d:${(time * (0.7 + r(3) * 0.6)).toFixed(2)}s;--l:${(r(4) * time * 0.35).toFixed(2)}s;--x:${((r(5) - 0.5) * 30).toFixed(0)}vw;--r:${(r(6) * 1080 - 540).toFixed(0)}deg`;
      el.onanimationend = () => el.remove();
      top.appendChild(el);
    }
  }
  function update(dt) {
    for (const c of counters) {
      if (c.t >= c.time && c.v === c.to) continue;
      c.t += dt; const k = c.time ? Math.min(1, c.t / c.time) : 1;
      c.v = Math.round(c.from + (c.to - c.from) * (k * (2 - k)));
      c.el.textContent = String(c.v);
    }
  }
  return { floatText, bump, countTo, pulse, burst, flash, rain, update, layer, params: P, dispose() { layer.remove(); style.remove(); if (top) top.remove(); } };
}
