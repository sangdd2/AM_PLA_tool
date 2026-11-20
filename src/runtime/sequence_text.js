// Sequencer captions (owner INTROOUTRO, docs/INTROOUTRO.md): DOM texts in the over layer (pointer-events none), one
// pooled node per caption block, animated by a pure function of the block age (seek == play). Font = the UI theme's font
// (src/ui familyFor: a text the bundled font cannot draw, e.g. Vietnamese, uses the fallback stack as a whole).
import { ease } from './sequence_core.js';
import { familyFor } from '../ui/fonts.js';
import { textOf } from '../shared/introoutro.js';

const c01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const BASE = 'position:absolute;left:0;top:0;white-space:pre-line;text-align:center;will-change:transform,opacity;pointer-events:none;line-height:1.08;max-width:92%;box-sizing:border-box;text-wrap:balance';
const BG = {
  none: '',
  pill: 'background:rgba(12,18,32,.72);border-radius:999px;padding:.32em .9em;box-shadow:0 4px 14px rgba(0,0,0,.35)',
  board: 'background:linear-gradient(#d48a42,#9a5a22);border:3px solid #5a2e0c;border-radius:12px;padding:.38em .8em .42em;box-shadow:inset 0 2px 0 rgba(255,255,255,.35),0 6px 0 #4a250a,0 10px 18px rgba(0,0,0,.4)',
  burst: 'background:radial-gradient(circle at 50% 50%,#fff79a 0,#ffcf2e 45%,#ff8a1e 100%);border:3px solid #7a3500;border-radius:18px;padding:.3em .8em;box-shadow:0 6px 0 #7a3500,0 10px 20px rgba(0,0,0,.35)',
  ribbon: 'background:linear-gradient(#ff5a5a,#c6282b);padding:.3em 1.4em;clip-path:polygon(0 0,100% 0,94% 50%,100% 100%,0 100%,6% 50%);box-shadow:0 6px 0 #7d1517',
};
export const CAPTION_BGS = Object.keys(BG);
export const CAPTION_ANIMS = ['pop', 'stamp', 'slide', 'drop', 'type', 'wobble', 'fade'];
export const CAPTION_POS = ['top', 'center', 'bottom', 'target'];

export function fillTokens(s, vars) { return String(s).replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? String(vars[k]) : m)); }

// host: {layer (div), font (css family), lang}
export function createCaptions(host) {
  const nodes = new Map(); // block id -> {el, text, key}
  function nodeFor(b) {
    let n = nodes.get(b.id);
    if (!n) {
      const el = document.createElement('div');
      el.dataset.seqText = b.id;
      el.style.cssText = BASE;
      host.layer.appendChild(el);
      n = { el, key: '', text: null, shown: true };
      nodes.set(b.id, n);
    }
    return n;
  }
  function style(n, b, k) {
    const key = `${b.size}|${b.color}|${b.stroke}|${b.bg}|${k.toFixed(3)}|${host.font}|${n.full}`;
    if (n.key === key) return;
    n.key = key;
    const sz = (b.size ?? 34) * k, st = b.stroke ?? '#3a1d00', bw = Math.max(2, sz * 0.09);
    const bg = BG[b.bg || 'none'] ?? '';
    const sh = b.bg && b.bg !== 'none' ? '' : `;-webkit-text-stroke:${bw.toFixed(1)}px ${st};paint-order:stroke fill;text-shadow:0 ${(sz * 0.08).toFixed(1)}px 0 ${st},0 ${(sz * 0.14).toFixed(1)}px ${(sz * 0.2).toFixed(1)}px rgba(0,0,0,.35)`;
    const strokeOnBg = b.bg && b.bg !== 'none' ? `;-webkit-text-stroke:${(bw * 0.7).toFixed(1)}px ${st};paint-order:stroke fill` : '';
    n.el.style.cssText = BASE + `;font:900 ${sz.toFixed(1)}px ${familyFor(n.full || '', host.font)};color:${b.color || '#ffffff'};` + bg + sh + strokeOnBg;
  }
  // items: activeAt(..., 'text') list; env: {W, H, k, safeTop, vars, at(target)}
  const placed = [];
  const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  function update(items, env) {
    const seen = new Set();
    placed.length = 0;
    let avoidList = null;
    for (const it of items) {
      const b = it.b;
      seen.add(b.id);
      const n = nodeFor(b);
      let full;
      if (b.kind === 'countdown') {
        const from = Math.max(1, Math.min(9, b.from | 0 || 3)), slots = from + (b.go === false ? 0 : 1);
        const i = Math.min(slots - 1, Math.floor(it.u * slots));
        full = i < from ? String(from - i) : textOf(b.go || { vi: 'BẮT ĐẦU!', en: 'GO!' }, host.lang);
        n.slotA = (it.a - (i * b.dur) / slots);
      } else full = fillTokens(textOf(b.textNoGoal && (env.vars.goal === '' || env.vars.goal == null) ? b.textNoGoal : b.text, host.lang), env.vars);
      n.full = full;
      style(n, b, env.k);
      const anim = b.anim || 'pop', inD = b.kind === 'countdown' ? 0.22 : (b.in ?? 0.32), outD = b.out ?? 0.2;
      const a = b.kind === 'countdown' ? n.slotA : it.a;
      const ui = c01(a / inD), uo = c01((b.dur - it.a) / outD);
      let tx = 0, ty = 0, sc = 1, rot = b.rot ?? 0, op = Math.min(1, uo) * it.fade, shown = full;
      if (anim === 'pop') { sc = 0.3 + 0.7 * ease('outBack', ui); op *= c01(ui * 3); }
      else if (anim === 'stamp') { sc = 2.3 - 1.3 * ease('outCubic', c01(a / 0.2)); rot += -7 * (1 - c01(a / 0.2)); op *= c01(a / 0.08); if (a > 0.2 && a < 0.45) { tx = Math.sin(a * 90) * 3 * env.k * (0.45 - a) / 0.25; } }
      else if (anim === 'slide') { ty = 70 * env.k * (1 - ease('outBack', ui)); op *= c01(ui * 2); }
      else if (anim === 'drop') { ty = -120 * env.k * (1 - ease('outBounce', ui)); op *= c01(ui * 4); }
      else if (anim === 'type') { shown = full.slice(0, Math.ceil(full.length * c01(a / Math.max(0.2, inD * 2.2)))); }
      else if (anim === 'fade') op *= ui;
      if (anim === 'wobble' || b.idle === 'wobble') { rot += Math.sin(a * 7) * 4; sc *= anim === 'wobble' ? 0.3 + 0.7 * ease('outBack', ui) : 1; }
      if (b.idle === 'pulse') sc *= 1 + 0.045 * Math.sin(a * 8);
      sc *= 0.92 + 0.08 * uo;
      if (!n.shown) { n.el.style.display = ''; n.shown = true; }
      if (n.text !== shown) { n.el.textContent = shown; n.text = shown; }
      // position (centre of the text): top / center / bottom of the safe area, [fx, fy], or above a target
      let x = env.W / 2, y;
      let p = b.pos || 'top';
      if (p && !Array.isArray(p) && typeof p === 'object') p = p[env.orientation] || p.portrait || 'top'; // per-orientation position
      if (Array.isArray(p)) { x = p[0] * env.W; y = p[1] * env.H; }
      else if (p === 'target') { const q = env.at(b.target || 'first'); x = q ? q.x : x; y = q ? q.y - 70 * env.k : env.H * 0.4; }
      else y = p === 'center' ? env.H * 0.42 : p === 'bottom' ? env.H * 0.72 : env.safeTop + env.topBar + (b.y ?? 0.1) * env.H;
      // keep inside the screen (centre clamped by half the measured size)
      // measured once per text/style (a layout read every frame would force the whole page layout)
      const mk = n.key + '|' + shown;
      if (n.mk !== mk || !n.w) { n.mk = mk; n.w = n.el.offsetWidth || 0; n.h = n.el.offsetHeight || 0; }
      const w = n.w, h = n.h;
      x = Math.min(Math.max(x, w / 2 + 8), env.W - w / 2 - 8);
      y = Math.min(Math.max(y, h / 2 + env.safeTop + 6), env.H - h / 2 - 6);
      // a caption anchored on a target never sits on another caption: flip below the target
      if (p === 'target' && placed.some((r) => hit(r, { x: x - w / 2, y: y - h / 2, w, h }))) { const q = env.at(b.target || 'first'); if (q) y = Math.min(env.H - h / 2 - 6, q.y + 60 * env.k); }
      // FINAL: a screen-anchored caption (banner) never covers a HUD button / pill: move it below (else above) what it hits
      if (p !== 'target' && env.avoid && w && h) {
        const pad = 4, rs = (avoidList || (avoidList = env.avoid()));
        const hits = (cy) => rs.filter((r) => hit({ x: x - w / 2 - pad, y: cy - h / 2 - pad, w: w + 2 * pad, h: h + 2 * pad }, r));
        let hs = hits(y);
        if (hs.length) {
          let yd = y;
          for (let k = 0; k < 6 && hs.length; k++) { yd = Math.max(...hs.map((r) => r.y + r.h)) + h / 2 + pad + 2; hs = hits(yd); }
          if (!hs.length && yd <= env.H - h / 2 - 6) y = yd;
          else {
            let yu = y; hs = hits(y);
            for (let k = 0; k < 6 && hs.length; k++) { yu = Math.min(...hs.map((r) => r.y)) - h / 2 - pad - 2; hs = hits(yu); }
            if (!hs.length && yu >= h / 2 + env.safeTop + 6) y = yu;
          }
        }
      }
      placed.push({ x: x - w / 2, y: y - h / 2, w, h });
      const tr = `translate(${(x + tx - w / 2).toFixed(1)}px,${(y + ty - h / 2).toFixed(1)}px) rotate(${rot.toFixed(2)}deg) scale(${sc.toFixed(3)})`;
      if (n.el.style.transform !== tr) n.el.style.transform = tr;
      const o = op.toFixed(3);
      if (n.el.style.opacity !== o) n.el.style.opacity = o;
      n.rect = { x: x - w / 2, y: y - h / 2, w, h }; // layout rect at rest (animation scale excluded)
    }
    for (const [id, n] of nodes) if (!seen.has(id) && n.shown) { n.el.style.display = 'none'; n.shown = false; n.rect = null; }
  }
  return {
    update,
    clear() { for (const n of nodes.values()) n.el.remove(); nodes.clear(); },
    // visible caption rects (preflight / tests): [{id, text, rect}]
    rects() { return [...nodes.entries()].filter(([, n]) => n.shown && n.rect).map(([id, n]) => ({ id, text: n.full, rect: n.rect })); },
  };
}
