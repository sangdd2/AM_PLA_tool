// Procedural 2D effects of the "Vui nhộn / Fun" intro + outro (vfx blocks kind 'funfx', param fx = clouds | sunrays | sparkle |
// confetti | coins | stars | fireworks). One transparent canvas over the game; every particle is a pure function of (block, time),
// so play == seek and nothing is stored. No assets. Used by src/runtime/sequence_play.js.
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const rng = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const COL = ['#ff4d6d', '#ffc93c', '#3ccfff', '#7cff6b', '#b06bff', '#ff9a3c', '#ffffff'];
const outCubic = (k) => 1 - (1 - k) ** 3;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

function star(c, x, y, r, pts, rot) {
  c.beginPath();
  for (let i = 0; i < pts * 2; i++) { const a = rot + (i * Math.PI) / pts, d = i % 2 ? r * (pts === 4 ? 0.22 : 0.45) : r; c.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); }
  c.closePath(); c.fill();
}

const FX = {
  confetti(c, b, t, W, H, sc, id) {
    const n = b.count || 60;
    for (let i = 0; i < n; i++) {
      const r = rng(id + i), s = b.at + r() * b.dur, age = t - s;
      if (age < 0 || age > 2.4) continue;
      const left = i % 2 === 0, sp = (0.95 + r() * 0.6) * H, lean = (0.18 + r() * 0.35) * (left ? 1 : -1);
      const x = (left ? W * 0.02 : W * 0.98) + sp * lean * age, y = H * 1.02 - sp * age + 0.5 * H * 1.6 * age * age;
      c.save(); c.translate(x, y); c.rotate(age * (3 + r() * 8)); c.scale(1, Math.cos(age * (5 + r() * 6)));
      c.globalAlpha = clamp01((2.4 - age) / 0.5); c.fillStyle = COL[i % COL.length];
      c.fillRect(-4 * sc, -2.5 * sc, 8 * sc, 5 * sc); c.restore();
    }
  },
  coins(c, b, t, W, H, sc, id) {
    const n = b.count || 30;
    for (let i = 0; i < n; i++) {
      const r = rng(id + i), s = b.at + r() * b.dur, age = t - s, vy = H * (0.5 + r() * 0.35);
      if (age < 0 || (age * vy) > H + 60) continue;
      c.save(); c.translate(r() * W, -24 * sc + vy * age); c.scale(Math.max(0.12, Math.abs(Math.cos(age * (5 + r() * 6)))), 1);
      // banknote (was a gold coin): green note, darker border, light inner frame, round seal
      c.fillStyle = '#4fae3a'; c.strokeStyle = '#1f6b24'; c.lineWidth = 2 * sc;
      c.beginPath(); c.rect(-15 * sc, -9 * sc, 30 * sc, 18 * sc); c.fill(); c.stroke();
      c.strokeStyle = '#a6e38a'; c.lineWidth = 1.2 * sc; c.strokeRect(-12 * sc, -6.5 * sc, 24 * sc, 13 * sc);
      c.fillStyle = '#c9f2a8'; c.beginPath(); c.arc(0, 0, 4.6 * sc, 0, 7); c.fill();
      c.fillStyle = '#2f8a2b'; c.fillRect(-1 * sc, -3 * sc, 2 * sc, 6 * sc); c.restore();
    }
  },
  stars(c, b, t, W, H, sc, id) { // star bursts: groups of 12 stars flying out of a spot
    const groups = Math.max(1, Math.ceil((b.count || 24) / 12));
    for (let g = 0; g < groups; g++) {
      const r = rng(id + g * 97), age = t - (b.at + (g * b.dur) / groups), cx = W * (0.2 + r() * 0.6), cy = H * (0.18 + r() * 0.4);
      if (age < 0 || age > 1.1) continue;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * 6.283 + r(), d = 190 * sc * outCubic(age / 1.0) * (0.6 + 0.4 * (i % 2));
        c.globalAlpha = clamp01(1.2 - age); c.fillStyle = i % 3 ? '#ffd23a' : '#ffffff';
        star(c, cx + Math.cos(a) * d, cy + Math.sin(a) * d, (11 - 7 * age) * sc * (i % 2 ? 0.8 : 1.2), 5, age * 4 + i);
      }
    }
  },
  fireworks(c, b, t, W, H, sc, id) {
    const bursts = b.count || 4;
    c.globalCompositeOperation = 'lighter';
    for (let g = 0; g < bursts; g++) {
      const r = rng(id + g * 131), age = t - (b.at + (g * b.dur) / bursts), cx = W * (0.15 + r() * 0.7), cy = H * (0.12 + r() * 0.4);
      if (age < 0 || age > 1.2) continue;
      const k = (g + 1) % COL.length;
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * 6.283, sp = (110 + r() * 90) * sc, d = 1 - Math.exp(-age * 2.6);
        c.globalAlpha = clamp01(1.25 - age); c.fillStyle = i % 2 ? COL[k] : '#fff3a0';
        c.beginPath(); c.arc(cx + Math.cos(a) * sp * d, cy + Math.sin(a) * sp * d + 60 * sc * age * age, (3.2 - 1.6 * age) * sc, 0, 7); c.fill();
      }
    }
    c.globalCompositeOperation = 'source-over';
  },
  sparkle(c, b, t, W, H, sc, id) {
    const n = b.count || 14;
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) {
      const r = rng(id + i), age = t - (b.at + r() * b.dur), life = 0.6;
      if (age < 0 || age > life) continue;
      c.globalAlpha = Math.sin((Math.PI * age) / life); c.fillStyle = i % 3 ? '#fff6b0' : '#ffffff';
      star(c, W * (0.12 + r() * 0.76), H * (0.2 + r() * 0.55), (10 + r() * 14) * sc, 4, age * 2);
    }
    c.globalCompositeOperation = 'source-over';
  },
  sunrays(c, b, t, W, H, sc) { // light shafts from the top right corner, fanning across the screen
    const p = clamp01((t - b.at) / b.dur), env = Math.sin(Math.PI * p) * 0.9, L = Math.hypot(W, H) * 1.3;
    c.fillStyle = '#fff2b8';
    for (let k = 0; k < 7; k++) {
      const a = 1.72 + k * 0.17 + p * 0.3, w = 0.045 + (k % 3) * 0.02;
      c.globalAlpha = env * 0.2 * (1 - k * 0.07);
      c.beginPath(); c.moveTo(W * 1.05, -H * 0.05); c.lineTo(W * 1.05 + Math.cos(a - w) * L, -H * 0.05 + Math.sin(a - w) * L); c.lineTo(W * 1.05 + Math.cos(a + w) * L, -H * 0.05 + Math.sin(a + w) * L); c.fill();
    }
  },
  clouds(c, b, t, W, H, sc, id) { // clouds rush past the camera while it swoops down: they grow, drift outwards and fade
    const p = clamp01((t - b.at) / b.dur), n = b.count || 7;
    for (let i = 0; i < n; i++) {
      const r = rng(id + i), bx = (r() - 0.5) * 1.1, by = (r() - 0.5) * 1.1, q = clamp01(p * 1.3 - r() * 0.25);
      const x = W / 2 + bx * W * (0.35 + 1.5 * q), y = H / 2 + by * H * (0.35 + 1.5 * q), s = (60 + r() * 60) * sc * (0.7 + 2 * q);
      c.globalAlpha = Math.sin(Math.PI * q) * 0.8;
      for (const [dx, dy, k] of [[0, 0, 1], [-0.7, 0.15, 0.75], [0.7, 0.1, 0.8], [0.25, -0.35, 0.7]]) {
        const g = c.createRadialGradient(x + dx * s, y + dy * s, 0, x + dx * s, y + dy * s, s * k);
        g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.6, 'rgba(255,255,255,.85)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g; c.beginPath(); c.arc(x + dx * s, y + dy * s, s * k, 0, 7); c.fill();
      }
    }
  },
};
FX.rings = function rings(c, b, t, W, H, sc) { // shock-wave rings from the screen centre (camera arrival)
  const n = b.count || 3; c.globalCompositeOperation = 'lighter'; c.lineWidth = 6 * sc;
  for (let i = 0; i < n; i++) {
    const age = t - (b.at + i * 0.14);
    if (age < 0 || age > 0.9) continue;
    c.globalAlpha = clamp01(1 - age / 0.9) * 0.9; c.strokeStyle = i % 2 ? '#fff3a0' : '#7fe3ff';
    c.beginPath(); c.arc(W / 2, H * 0.5, Math.max(1, outCubic(age / 0.9) * Math.hypot(W, H) * 0.5), 0, 7); c.stroke();
  }
  c.globalCompositeOperation = 'source-over';
};
FX.beat = function beat(c, b, t, W, H) { // screen-edge glow pulsing on the beat (0.5 s period), colours cycle
  const per = 0.5, age = (t - b.at) % per, i = Math.floor((t - b.at) / per);
  if (t < b.at || t > b.at + b.dur) return;
  const k = clamp01(1 - age / 0.35), g = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.hypot(W, H) * 0.55);
  g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, ['rgba(255,93,168,1)', 'rgba(255,210,63,1)', 'rgba(94,200,255,1)'][i % 3]);
  c.globalAlpha = k * 0.4; c.fillStyle = g; c.fillRect(0, 0, W, H);
};
FX.flash = function flash(c, b, t, W, H) { // white screen flash
  const k = clamp01(1 - (t - b.at) / Math.max(0.05, b.dur)); c.globalAlpha = k * 0.55; c.fillStyle = '#fff'; c.fillRect(0, 0, W, H);
};
export const FUN_FX_IDS = Object.keys(FX);

// createFunFx(doc, parent) -> { draw(blocks, t, W, H, scale), destroy() }; blocks = timeline blocks with kind 'funfx'
export function createFunFx(doc, parent) {
  const cv = doc.createElement('canvas'); cv.dataset.sq = 'funfx';
  cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
  parent.insertBefore(cv, parent.firstChild);
  const c = cv.getContext('2d');
  let dirty = false;
  return {
    draw(blocks, t, W, H, sc) {
      const live = blocks.filter((b) => b.kind === 'funfx' && FX[b.fx] && t >= b.at && t <= b.at + b.dur + 2.6);
      if (!live.length && !dirty) return;
      const dpr = Math.min(2, (doc.defaultView && doc.defaultView.devicePixelRatio) || 1);
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
      c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
      for (const b of live) { c.save(); FX[b.fx](c, b, t, W, H, sc, hash(b.id)); c.restore(); }
      dirty = live.length > 0;
    },
    destroy() { cv.remove(); },
  };
}
