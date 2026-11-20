// Film-studio timeline model (pure: no DOM, no store, node-tested by tools/tests/film_timeline_test.mjs; docs/STUDIO_FILM.md).
// Blocks are the existing schema ({id, track, kind, at, dur, ...}); nothing here adds required fields.
import { EASES } from '../../runtime/sequence_core.js';

export const STEP = 0.05;            // s, ruler snap grid
export const MIN_DUR = 0.05;         // s, shortest clip
export const FRAME = 1 / 30;         // s, "step frame"
const r2 = (v) => +(+v).toFixed(3);
export const INSTANT = new Set(['handover', 'endcard', 'sfx']);
export const isInstant = (b) => !(+b.dur > 0) || INSTANT.has(b.kind);
export const startOf = (b) => +b.at || 0;
export const endOf = (b) => startOf(b) + (isInstant(b) ? 0 : +b.dur || 0);
export const totalDuration = (blocks) => blocks.reduce((m, b) => Math.max(m, endOf(b)), 0);

// snap candidates: other clips' start/end, the playhead and 0. `exclude` = ids being dragged.
export function snapPoints(blocks, exclude = [], playhead = null) {
  const pts = [0];
  if (playhead !== null && playhead !== undefined) pts.push(+playhead);
  for (const b of blocks) if (!exclude.includes(b.id)) { pts.push(startOf(b)); if (!isInstant(b)) pts.push(endOf(b)); }
  return pts;
}
// snapTime(t, {on, step, points, tol}) -> nearest point within `tol` s (clip/playhead magnets win), else the ruler grid.
export function snapTime(t, { on = true, step = STEP, points = [], tol = 0.06 } = {}) {
  if (!on) return r2(t);
  let best = null, bd = tol;
  for (const p of points) { const d = Math.abs(p - t); if (d <= bd) { bd = d; best = p; } }
  return r2(best !== null ? best : Math.round(t / step) * step);
}
// magnet for a moving clip: its start or its end snaps to a clip/playhead point when close (closest wins), else the start
// snaps to the grid; returns the corrected start.
export function snapMove(at, dur, opts = {}) {
  if (opts.on === false) return r2(Math.max(0, at));
  const { points = [], tol = 0.06 } = opts;
  let best = null, bd = tol;
  for (const p of points) {
    for (const [v, off] of [[at, 0], [at + dur, dur]]) { const d = Math.abs(p - v); if (d <= bd) { bd = d; best = p - off; } }
  }
  return r2(Math.max(0, best !== null ? best : snapTime(at, { ...opts, points: [] })));
}

// moveClips(blocks, ids, delta, {snap}) -> {id: newAt}; the group keeps its spacing, nothing starts below 0.
export function moveClips(blocks, ids, delta, { snap = null, anchor = null, max = Infinity } = {}) {
  const sel = blocks.filter((b) => ids.includes(b.id));
  if (!sel.length) return {};
  const lead = sel.find((b) => b.id === anchor) || sel[0];
  let d = delta;
  if (snap) d = snapMove(startOf(lead) + delta, isInstant(lead) ? 0 : +lead.dur || 0, snap) - startOf(lead);
  d = Math.max(d, -Math.min(...sel.map(startOf)));
  if (Number.isFinite(max)) d = Math.min(d, max - Math.max(...sel.map(startOf)));
  return Object.fromEntries(sel.map((b) => [b.id, r2(startOf(b) + d)]));
}
// resizeClip(b, edge, t, {snap}) -> {at, dur}: edge 'end' moves the right edge to time t, 'start' the left edge (end stays).
export function resizeClip(b, edge, t, { snap = null } = {}) {
  const a0 = startOf(b), e0 = a0 + (+b.dur || 0), s = (v) => (snap ? snapTime(v, snap) : r2(v));
  if (edge === 'end') return { at: a0, dur: r2(Math.max(MIN_DUR, s(t) - a0)) };
  const a = Math.min(e0 - MIN_DUR, Math.max(0, s(t)));
  return { at: r2(a), dur: r2(e0 - a) };
}
// splitClip(b, t, newId) -> [left, right] | null (t must be strictly inside a timed clip, both halves >= MIN_DUR).
// The right half keeps every parameter; an eased camera clip's `blend` is 0 on the right half so it continues from the cut.
export function splitClip(b, t, newId) {
  if (isInstant(b)) return null;
  const a = startOf(b), d = +b.dur;
  if (t - a < MIN_DUR || a + d - t < MIN_DUR) return null;
  const left = { ...b, dur: r2(t - a) };
  const right = { ...b, id: newId, at: r2(t), dur: r2(a + d - t) };
  if ('blend' in right) right.blend = 0;
  return [left, right];
}
// clips of one track that overlap in time (camera: the later one wins at runtime, so it is worth a warning)
export function overlaps(blocks, track) {
  const l = blocks.filter((b) => (b.track || '') === track && !isInstant(b)).sort((x, y) => startOf(x) - startOf(y));
  const out = [];
  for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length && startOf(l[j]) < endOf(l[i]) - 1e-6; j++) out.push([l[i].id, l[j].id]);
  return out;
}
// the clip under the playhead / the next boundary, for "S" split and arrow nudges
export const clipsAt = (blocks, t) => blocks.filter((b) => !isInstant(b) && t > startOf(b) + 1e-6 && t < endOf(b) - 1e-6);

// ---- validation: [{severity, code, id, vi, en}] ----------------------------------------------------------------------------
const NEEDS_TARGET = new Set(['shot', 'follow', 'spotlight', 'pointer', 'zzz', 'sawdust']);
export function validate(blocks, phase, { handover = null, known = null } = {}) {
  const out = [], seen = new Set();
  const add = (severity, code, id, vi, en) => out.push({ severity, code, id, vi, en });
  for (const b of blocks) {
    if (seen.has(b.id)) add('error', 'tl.dup_id', b.id, `Trùng mã khối "${b.id}"`, `Duplicate clip id "${b.id}"`);
    seen.add(b.id);
    if (!Number.isFinite(+b.at) || +b.at < 0) add('error', 'tl.neg_start', b.id, `${b.kind}: thời điểm bắt đầu không hợp lệ`, `${b.kind}: invalid start time`);
    if (b.dur !== undefined && !(+b.dur >= 0)) add('error', 'tl.bad_dur', b.id, `${b.kind}: thời lượng không hợp lệ`, `${b.kind}: invalid duration`);
    if (known && !known.has(b.kind)) add('warn', 'tl.unknown_kind', b.id, `Loại khối lạ "${b.kind}"`, `Unknown clip kind "${b.kind}"`);
    if (NEEDS_TARGET.has(b.kind) && b.target !== undefined && !String(b.target).trim()) add('error', 'tl.no_target', b.id, `${b.kind}: thiếu đối tượng`, `${b.kind}: missing target`);
    if (b.kind === 'pose' && !(b.pose && (b.pose.portrait || b.pose.landscape))) add('error', 'tl.no_pose', b.id, 'Khối pose chưa có tư thế camera (bấm "Lấy camera")', 'Pose clip has no camera pose yet (use "Capture camera")');
    if (b.kind === 'sfx' && !b.event && !b.clip) add('warn', 'tl.no_sound', b.id, 'Âm thanh chưa chọn sự kiện/clip', 'Sound has no event or clip');
    if (b.kind === 'caption' && !(b.text && (typeof b.text === 'string' ? b.text : b.text.vi || b.text.en))) add('warn', 'tl.empty_text', b.id, 'Chữ trống', 'Empty caption');
    if (phase === 'intro' && handover !== null && startOf(b) > handover + 1e-6 && b.kind !== 'handover') add('warn', 'tl.after_handover', b.id, `${b.kind} bắt đầu sau lúc trao quyền điều khiển (${handover}s)`, `${b.kind} starts after the handover (${handover}s)`);
  }
  const end = totalDuration(blocks);
  for (const b of blocks) if (startOf(b) > end - 1e-6 && end > 0 && !isInstant(b)) add('warn', 'tl.starts_at_end', b.id, `${b.kind} bắt đầu ở cuối kịch bản`, `${b.kind} starts at the very end`);
  if (phase === 'intro' && !blocks.some((b) => b.kind === 'handover')) add('error', 'tl.no_handover', null, 'Mở đầu thiếu khối "handover" (trao quyền điều khiển)', 'Intro has no "handover" clip');
  for (const [a, c] of overlaps(blocks, 'camera')) add('warn', 'tl.camera_overlap', c, `Hai khối camera chồng nhau (${a} / ${c}): khối sau thắng`, `Two camera clips overlap (${a} / ${c}): the later one wins`);
  return out;
}

// ---- easing curve (small preview) --------------------------------------------------------------------------------------------
export function easeCurve(name, n = 24) { const f = EASES[name] || EASES.inOutCubic; return Array.from({ length: n + 1 }, (_, i) => f(i / n)); }
// svg path for a w x h box (y up); overshoot eases (back/elastic) are scaled into the box
export function easePath(name, w = 56, h = 32, n = 24) {
  const ys = easeCurve(name, n), lo = Math.min(0, ...ys), hi = Math.max(1, ...ys), pad = 3;
  return ys.map((y, i) => `${i ? 'L' : 'M'}${(pad + (i / n) * (w - 2 * pad)).toFixed(1)} ${(h - pad - ((y - lo) / (hi - lo)) * (h - 2 * pad)).toFixed(1)}`).join('');
}

// ---- time ruler ----------------------------------------------------------------------------------------------------------------
// tick spacing for a zoom (px per second): major labelled ticks >= 56 px apart, minor = major / 5 (>= 8 px)
export function rulerTicks(pxPerSec, end) {
  const steps = [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10];
  const major = steps.find((s) => s * pxPerSec >= 56) || 10, minor = major / 5;
  const out = [];
  for (let i = 0, t = 0; t <= end + 1e-9; i++, t = r2(i * minor)) out.push({ t, major: i % 5 === 0 });
  return { major, minor, ticks: out };
}
export const clampZoom = (z) => Math.max(40, Math.min(600, Math.round(z)));

// ---- preset blocks ('Intro tour', 'Celebrate', 'Money rain'): existing kinds only, times relative to the insert point -----------
export const FILM_PRESETS = {
  introTour: { vi: 'Intro tour', en: 'Intro tour', phases: ['intro'], blocks: [
    { kind: 'shot', at: 0, dur: 1.0, target: 'yard', zoom: 1, blend: 0.3, ease: 'inOutCubic' },
    { kind: 'shot', at: 1.0, dur: 0.9, target: 'sawmill', zoom: 0.8, blend: 0.5, ease: 'inOutCubic' },
    { kind: 'caption', at: 0.3, dur: 1.4, text: { vi: 'Xưởng gỗ của bạn!', en: 'Your sawmill!' }, pos: 'top', anim: 'pop', bg: 'pill', size: 28, color: '#ffffff' },
    { kind: 'pointer', at: 1.6, dur: 1.2, target: 'first' },
  ] },
  celebrate: { vi: 'Ăn mừng', en: 'Celebrate', phases: ['completed'], blocks: [
    { kind: 'flash', at: 0, dur: 0.3, strength: 0.6, color: '#ffffff' },
    { kind: 'confetti', at: 0.1, dur: 2, count: 80, origin: 'corners' },
    { kind: 'logger', at: 0.2, dur: 0.8, action: 'cheer', times: 2, height: 1.2 },
    { kind: 'truck', at: 0.3, dur: 0.5, action: 'honk', times: 2 },
    { kind: 'caption', at: 0.3, dur: 1.8, text: { vi: 'TUYỆT VỜI!', en: 'AMAZING!' }, pos: 'center', anim: 'stamp', bg: 'ribbon', size: 34, color: '#ffffff' },
  ] },
  moneyRain: { vi: 'Mưa tiền', en: 'Money rain', phases: ['intro', 'completed', 'timeout'], blocks: [
    { kind: 'coinRain', at: 0, dur: 2, count: 40, scale: 1.2 },
    { kind: 'sfx', at: 0, event: 'unlock', volume: 1 },
    { kind: 'caption', at: 0.2, dur: 1.6, text: { vi: 'TIỀN VỀ!', en: 'CASH IN!' }, pos: 'top', anim: 'drop', bg: 'none', size: 32, color: '#ffd23a' },
  ] },
};
