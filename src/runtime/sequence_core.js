// Sequencer core (owner INTROOUTRO, docs/INTROOUTRO.md): pure timeline maths, no DOM / THREE, node-testable.
// Every output is a function of (timeline, t, skipAt) only, so play == seek == fastForward (deterministic on the fixed-step
// presentation clock of createPlayable). Poses are plain {x, y, z, s} (three world position + ortho half height); every
// camera pose shares the gameplay rotation.
import { KIND_TRACK, handoverOf } from '../shared/introoutro.js';

const c01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const EASES = {
  linear: (t) => t,
  cos: (t) => 0.5 - 0.5 * Math.cos(Math.PI * t), // Unity PAIntroCamera / PAOutroCamera
  inQuad: (t) => t * t,
  outQuad: (t) => t * (2 - t),
  inOutQuad: (t) => (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t)),
  inCubic: (t) => t * t * t,
  outCubic: (t) => 1 - (1 - t) ** 3,
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - 4 * (1 - t) ** 3),
  outBack: (t) => { const s = 1.70158, x = t - 1; return 1 + (s + 1) * x * x * x + s * x * x; },
  inBack: (t) => { const s = 1.70158; return (s + 1) * t * t * t - s * t * t; },
  outElastic: (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI / 3)) + 1),
  outBounce: (t) => {
    const n = 7.5625, d = 2.75;
    if (t < 1 / d) return n * t * t;
    if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
    if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
    return n * (t -= 2.625 / d) * t + 0.984375;
  },
  step: (t) => (t < 1 ? 0 : 1),
};
export const EASE_IDS = Object.keys(EASES);
export const ease = (name, t) => (EASES[name] || EASES.inOutCubic)(c01(t));

export const MOVE_KINDS = new Set(['shot', 'pose', 'point', 'follow', 'gameplay']);
export const SKIP_BLEND = 0.35;   // s, camera back to gameplay after a skip
export const AUTO_BACK = 0.5;     // s, intro camera back to gameplay when the last camera block is not 'gameplay'
export const FADE_OUT = 0.22;     // s, texts / effects fade after a skip

const num = (v, d) => (Number.isFinite(+v) ? +v : d);

// prepare(preset, 'intro'|'outro', {reason}) -> timeline. reason: 'completed' | 'timeout' (outro block filter `when`).
export function prepare(preset, phase, { reason = 'completed' } = {}) {
  const src = (preset && preset[phase] && preset[phase].scenes) || [];
  const blocks = [];
  src.forEach((b, i) => {
    if (!b || typeof b !== 'object') return;
    const when = b.when || 'any';
    if (phase === 'outro' && when !== 'any' && when !== reason) return;
    const track = b.track || KIND_TRACK[b.kind];
    if (!track) return;
    const at = Math.max(0, num(b.at, 0)), dur = Math.max(0, num(b.dur, 0));
    blocks.push({ ...b, id: b.id || `${phase}${i}`, track, at, dur, end: at + dur, idx: i });
  });
  blocks.sort((a, b) => a.at - b.at || a.idx - b.idx);
  const moves = blocks.filter((b) => b.track === 'camera' && MOVE_KINDS.has(b.kind));
  if (phase === 'intro' && moves.length && moves[moves.length - 1].kind !== 'gameplay') {
    const last = moves.reduce((m, b) => Math.max(m, b.end), 0);
    moves.push({ id: '__back', track: 'camera', kind: 'gameplay', at: last, dur: AUTO_BACK, end: last + AUTO_BACK, ease: 'inOutCubic', auto: true });
  }
  for (const m of moves) { m.blend = Math.max(0, Math.min(num(m.blend, m.kind === 'gameplay' ? m.dur : Math.min(m.dur, 0.6)), m.dur || Infinity)); m._s = { x: 0, y: 0, z: 0, s: 1 }; m._t = { x: 0, y: 0, z: 0, s: 1 }; }
  const adds = blocks.filter((b) => b.track === 'camera' && (b.kind === 'shake' || b.kind === 'punch'));
  const handover = phase === 'intro' ? handoverOf(preset) ?? 0 : null;
  const end = Math.max(0, ...blocks.map((b) => b.end), ...moves.map((b) => b.end));
  const endcard = phase === 'outro' ? blocks.find((b) => b.kind === 'endcard') || null : null;
  const skippable = phase === 'intro' && !!(preset && preset.intro && preset.intro.skippable !== false);
  // OUTRO_UPGRADE: outro.gate {at, autoAfter} holds the 'completed' outro clock at `at` until a tap (docs/OUTRO_UPGRADE.md)
  const gs = phase === 'outro' && reason === 'completed' && preset && preset.outro && preset.outro.gate;
  const gate = gs && typeof gs === 'object' ? { at: Math.max(0, num(gs.at, 1.4)), autoAfter: Math.max(0, num(gs.autoAfter, 0)) } : null;
  return { phase, reason, gate, blocks, moves, adds, handover, end, endcard, skippable, camEnd: moves.length ? Math.max(...moves.map((b) => b.end)) : 0,
    _skip: { x: 0, y: 0, z: 0, s: 1 }, _g: { x: 0, y: 0, z: 0, s: 1 } };
}

const lerpPose = (out, a, b, k) => { out.x = a.x + (b.x - a.x) * k; out.y = a.y + (b.y - a.y) * k; out.z = a.z + (b.z - a.z) * k; out.s = a.s + (b.s - a.s) * k; return out; };
const copyPose = (out, a) => { out.x = a.x; out.y = a.y; out.z = a.z; out.s = a.s; return out; };

// INTRO camera: the leading run of non-gameplay move blocks is one continuous monotone cubic (PCHIP, C1) spline through the
// block poses at the blocks' `at` times: no hold / velocity dip at a key, eased (zero velocity) only at the first and last key.
// The first block's pose is its own key at `moveAt` (default = its `at`): the camera stays still on it before that time.
// Returns null (-> per-block blend path) when fewer than 2 distinct key times or a key target is missing.
const AX = ['x', 'y', 'z', 's'];
function splineAt(tl, i, t, resolve, out) {
  if (tl.phase !== 'intro') return null;
  if (tl._nS === undefined) {
    let n = 0; while (n < tl.moves.length && tl.moves[n].kind !== 'gameplay') n++;
    const ks = []; for (let k = 0; k < n; k++) if (!ks.length || tl.moves[k].at > tl.moves[ks[ks.length - 1]].at + 1e-6) ks.push(k);
    tl._nS = n; tl._ks = ks.length >= 2 ? ks : null; tl._kp = ks.map(() => ({ x: 0, y: 0, z: 0, s: 1 }));
  }
  const ks = tl._ks; if (!ks || i >= tl._nS) return null;
  const m = ks.length, P = tl._kp, T = ks.map((k) => tl.moves[k].at);
  const b0 = tl.moves[ks[0]]; T[0] = Math.min(Math.max(num(b0.moveAt, b0.at), b0.at), T[1] - 1e-3);
  for (let j = 0; j < m; j++) if (!resolve(tl.moves[ks[j]], T[j], P[j])) return null;
  const tt = Math.max(T[0], Math.min(t, T[m - 1]));
  let j = 0; while (j < m - 2 && tt >= T[j + 1]) j++;
  const h = T[j + 1] - T[j], u = (tt - T[j]) / h, u2 = u * u, u3 = u2 * u;
  for (const a of AX) {
    const d = (i) => (P[i + 1][a] - P[i][a]) / (T[i + 1] - T[i]);
    const tan = (i) => { // Fritsch-Butland tangent (0 at the ends and at a local extremum)
      if (i === 0 || i === m - 1) return 0;
      const d0 = d(i - 1), d1 = d(i);
      if (d0 * d1 <= 0) return 0;
      const h0 = T[i] - T[i - 1], h1 = T[i + 1] - T[i], w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
      return (w1 + w2) / (w1 / d0 + w2 / d1);
    };
    out[a] = (2 * u3 - 3 * u2 + 1) * P[j][a] + (u3 - 2 * u2 + u) * h * tan(j) + (-2 * u3 + 3 * u2) * P[j + 1][a] + (u3 - u2) * h * tan(j + 1);
  }
  return out;
}

// pose of move block i at time t (from = pose of the chain at the block start)
function poseAt(tl, i, t, resolve, start) {
  const b = tl.moves[i];
  if (b.kind !== 'gameplay' && tl.phase === 'intro' && splineAt(tl, i, t, resolve, b._s)) return b._s;
  const from = i === 0 ? start : poseAt(tl, i - 1, b.at, resolve, start);
  // poseAt(i-1) wrote into moves[i-1]._s; copy before the target resolve can reuse anything
  const to = resolve(b, t, b._t);
  if (!to) return copyPose(b._s, from);
  const k = b.blend > 0 ? ease(b.ease || 'inOutCubic', (t - b.at) / b.blend) : 1;
  return lerpPose(b._s, from, to, k);
}

// cameraAt(tl, t, resolve, start, skipAt) -> {x,y,z,s} | null (null = the phase has no camera: gameplay camera).
// resolve(block, t, out) fills the block's target pose (live: follows moving targets) or returns null (target missing).
// start = pose before the first block (intro: gameplay pose, outro: last gameplay frame).
export function cameraAt(tl, t, resolve, start, skipAt = null) {
  if (!tl || !tl.moves.length) return null;
  const n = tl.moves.length;
  if (tl.phase === 'intro' && skipAt !== null && t >= skipAt) {
    if (t >= skipAt + SKIP_BLEND || skipAt >= tl.camEnd) return null;
    const a = copyPose(tl._skip, cameraAt(tl, skipAt, resolve, start, null) || start);
    const g = resolve({ kind: 'gameplay' }, t, tl._g) || start;
    return lerpPose(tl._skip, a, g, ease('outCubic', (t - skipAt) / SKIP_BLEND));
  }
  if (tl.phase === 'intro' && t >= tl.camEnd) return null;
  let i = -1;
  for (let k = 0; k < n; k++) if (tl.moves[k].at <= t) i = k;
  if (i < 0) return tl.moves[0].at > 0 ? start : poseAt(tl, 0, t, resolve, start);
  return poseAt(tl, i, t, resolve, start);
}

// additive camera offset in screen units (multiples of the ortho half height): shake (noise) + punch (decaying kick)
export function cameraOffset(tl, t, out = { x: 0, y: 0 }) {
  out.x = 0; out.y = 0;
  if (!tl) return out;
  for (const b of tl.adds) {
    const a = t - b.at;
    if (a < 0 || a > (b.dur || 0.5)) continue;
    const u = a / (b.dur || 0.5), amp = num(b.amp, b.kind === 'punch' ? 0.6 : 0.4) * 0.03;
    if (b.kind === 'shake') {
      const f = num(b.freq, 18), d = 1 - u;
      out.x += amp * d * (Math.sin(a * f * 6.283) * 0.7 + Math.sin(a * f * 3.9 + 1.3) * 0.3);
      out.y += amp * d * (Math.cos(a * f * 5.1 + 0.4) * 0.6 + Math.sin(a * f * 2.3) * 0.4);
    } else {
      const d = Math.exp(-u * 5) * Math.sin(u * Math.PI * 3);
      const dir = Array.isArray(b.dir) ? b.dir : [0, -1];
      out.x += amp * d * dir[0]; out.y += amp * d * dir[1];
    }
  }
  return out;
}

// blocks of a track active at t: [{b, a (age s), u (0..1), fade (1, or 0..1 after a skip)}] written into `out`
export function activeAt(tl, t, track, skipAt = null, out = []) {
  out.length = 0;
  if (!tl) return out;
  for (const b of tl.blocks) {
    if (b.track !== track) continue;
    const a = t - b.at;
    if (a < 0 || (b.dur > 0 ? a >= b.dur : a > 0.0001)) continue;
    let fade = 1;
    if (skipAt !== null && tl.phase === 'intro') {
      if (b.at > skipAt) continue;            // not started before the skip: never starts
      if (t >= skipAt) { fade = 1 - (t - skipAt) / FADE_OUT; if (fade <= 0) continue; }
    }
    out.push({ b, a, u: b.dur > 0 ? a / b.dur : 1, fade });
  }
  return out;
}

// one-shot blocks (sfx, actor triggers) whose start lies in (t0, t1]; t0 < 0 includes blocks at 0
export function firedBetween(tl, t0, t1, skipAt = null, out = []) {
  out.length = 0;
  if (!tl || !(t1 > t0)) return out;
  for (const b of tl.blocks) {
    if (b.at > t0 && b.at <= t1 && !(skipAt !== null && tl.phase === 'intro' && b.at > skipAt)) out.push(b);
  }
  return out;
}

// intro control: true when the player has control (handover reached or skipped)
export const hasControl = (tl, t, skipAt = null) => !tl || t >= tl.handover || (skipAt !== null && t >= skipAt);
// intro finished (camera back on gameplay, every block over)
export function introDone(tl, t, skipAt = null) {
  if (!tl) return true;
  if (skipAt !== null && t >= skipAt + Math.max(SKIP_BLEND, FADE_OUT)) return true;
  return t >= tl.end;
}
// OUTRO_UPGRADE gate (docs/OUTRO_UPGRADE.md): the outro clock o (s since the end) holds at gate.at until the tap (`tap` = raw o of the tap) or gate.autoAfter
export const gateTapOf = (g, tap) => (tap !== null && tap !== undefined ? tap : g.autoAfter > 0 ? g.at + g.autoAfter : null);
export function gateClock(tl, o, tap = null) {
  const g = tl && tl.gate;
  if (!g || o <= g.at) return o;
  const k = gateTapOf(g, tap);
  return k === null || o < k ? g.at : o - (k - g.at);
}
export function gateHolding(tl, o, tap = null) {
  const g = tl && tl.gate;
  if (!g || o < g.at) return false;
  const k = gateTapOf(g, tap);
  return k === null || o < k;
}
// outro end card: {show, t} at outro time o
export function endCardAt(tl, o) {
  const b = tl && tl.endcard;
  const at = b ? b.at : 2.2;
  return { show: o >= at, t: o - at, at, style: (b && b.style) || 'pop', block: b };
}

// stars 1..3 for the outro rating (completed = 3; timeout: share of unlocks bought / goal progress)
export function ratingOf(reason, progress = 0) {
  if (reason === 'completed') return 3;
  return progress >= 0.5 ? 2 : 1;
}

// deterministic hash 0..1 (particles)
export function h01(a, b = 0) {
  let x = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}
export function strHash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h | 0; }
