// Intro & outro editor model (owner INTROOUTRO, docs/INTROOUTRO.md §5): preset list, copy-on-write edits through the
// SHELL store (M.commit / M.drag: undo, variants = merge patches), block defaults for the palette.
import { M } from '../store.js';
import { BUILTIN_PRESETS } from '../../runtime/sequence_presets.js';
import { DEFAULT_PRESET, TRACKS, KIND_TRACK, resolvePreset, textOf, forGameplay } from '../../shared/introoutro.js';

export { TRACKS, KIND_TRACK, DEFAULT_PRESET, textOf };
export const clone = (x) => JSON.parse(JSON.stringify(x));
export const BUILTIN_IDS = Object.keys(BUILTIN_PRESETS);

// [{id, preset, builtin, own, modified, active}]
// UIIO-R7: a preset belongs to one gameplay: river presets (a 'river' block) only in river projects, sawmill presets only in sawmill ones.
export function presetList(level) {
  const io = (level && level.introOutro) || {};
  const own = io.presets || {};
  const ids = [...new Set([...BUILTIN_IDS, ...Object.keys(own)])];
  const active = io.active || DEFAULT_PRESET;
  return forGameplay(level, ids.map((id) => ({ id, preset: resolvePreset(level, BUILTIN_PRESETS, id), builtin: !!BUILTIN_PRESETS[id], own: !!own[id], modified: !!(own[id] && BUILTIN_PRESETS[id]), active: id === active })));
}
export const presetOf = (level, id) => resolvePreset(level, BUILTIN_PRESETS, id);

function ioOf(lv) {
  lv.introOutro = lv.introOutro && typeof lv.introOutro === 'object' ? lv.introOutro : {};
  lv.introOutro.active = lv.introOutro.active || DEFAULT_PRESET;
  lv.introOutro.presets = lv.introOutro.presets || {};
  return lv.introOutro;
}
// copy-on-write: the level gets its own copy of a built-in preset on the first edit
function own(lv, id) {
  const io = ioOf(lv);
  if (!io.presets[id]) { const b = BUILTIN_PRESETS[id]; if (!b) return null; const { id: _i, ...rest } = clone(b); io.presets[id] = rest; }
  return io.presets[id];
}
export function editPreset(id, label, fn, key) {
  return M.commit(label, (lv) => { const p = own(lv, id); if (p) fn(p, lv); }, key ? { key } : undefined);
}
export function dragPreset(id, label) {
  const d = M.drag(label);
  return { update: (fn) => d.update((lv) => { const p = own(lv, id); if (p) fn(p, lv); }), end: () => d.end(), cancel: () => d.cancel() };
}
export function setActive(id) { M.commit('Chọn kịch bản mở đầu & kết', (lv) => { ioOf(lv).active = id; }); }
export function duplicatePreset(id, lang) {
  const src = presetOf(M.level, id);
  if (!src) return null;
  const io = (M.level.introOutro && M.level.introOutro.presets) || {};
  let n = 1, nid;
  do nid = `${id.replace(/_copy\d*$/, '')}_copy${n++}`; while (io[nid] || BUILTIN_PRESETS[nid]);
  const { id: _i, ...rest } = clone(src);
  const suffix = { vi: ' (bản sao)', en: ' (copy)' };
  rest.name = { vi: textOf(src.name, 'vi') + suffix.vi, en: textOf(src.name, 'en') + suffix.en };
  M.commit('Nhân bản kịch bản', (lv) => { const o = ioOf(lv); o.presets[nid] = rest; o.active = nid; });
  return nid;
}
export function renamePreset(id, name) { editPreset(id, 'Đổi tên kịch bản', (p) => { p.name = { vi: name, en: name }; }); }
export function deletePreset(id) {
  M.commit(BUILTIN_PRESETS[id] ? 'Đặt lại kịch bản về mẫu' : 'Xóa kịch bản', (lv) => {
    const io = ioOf(lv);
    delete io.presets[id];
    if (!BUILTIN_PRESETS[id] && io.active === id) io.active = DEFAULT_PRESET;
  });
}

// phase: 'intro' | 'completed' | 'timeout' -> [{b, i}] blocks of the timeline (outro filtered by `when`)
export function blocksOf(preset, phase) {
  if (!preset) return [];
  if (phase === 'intro') return ((preset.intro && preset.intro.scenes) || []).map((b, i) => ({ b, i }));
  return ((preset.outro && preset.outro.scenes) || []).map((b, i) => ({ b, i })).filter(({ b }) => !b.when || b.when === 'any' || b.when === phase);
}
export const listOf = (p, phase) => {
  if (phase === 'intro') { p.intro = p.intro || { scenes: [] }; p.intro.scenes = p.intro.scenes || []; return p.intro.scenes; }
  p.outro = p.outro || { scenes: [] }; p.outro.scenes = p.outro.scenes || []; return p.outro.scenes;
};

// palette defaults (one block per kind); `at` = playhead
export const DEFAULTS = {
  shot: { dur: 0.8, target: 'yard', zoom: 1, blend: 0.4, ease: 'inOutCubic' },
  pose: { dur: 0.8, blend: 0.4, ease: 'inOutCubic', pose: {} },
  point: { dur: 1.2, point: 'outro', blend: 1.2, ease: 'cos' },
  follow: { dur: 1, target: 'truck', size: 14, blend: 0.3 },
  gameplay: { dur: 0.6, ease: 'inOutCubic' },
  shake: { dur: 0.4, amp: 0.4, freq: 18 },
  punch: { dur: 0.4, amp: 0.6 },
  caption: { dur: 1.2, text: { vi: 'Chữ mới', en: 'New text' }, pos: 'top', anim: 'pop', bg: 'pill', size: 28, color: '#ffffff' },
  countdown: { dur: 0.8, from: 3, go: { vi: 'CHẠY!', en: 'GO!' }, pos: 'center', size: 60, color: '#ffffff', stroke: '#c6282b' },
  logger: { dur: 0.8, action: 'hop', times: 2, height: 1.2 },
  truck: { dur: 0.5, action: 'honk', times: 2 },
  forklift: { dur: 0.5, action: 'hop', times: 1, height: 0.8 },
  machine: { dur: 0.5, action: 'pulse', target: 'unlocked', stagger: 0.1 },
  confetti: { dur: 2, count: 80, origin: 'corners' },
  coinRain: { dur: 2, count: 30 },
  sawdust: { dur: 0.6, count: 24, target: 'sawmill' },
  spotlight: { dur: 1.2, target: 'first', strength: 0.5, radius: 90 },
  vignette: { dur: 1.5, strength: 0.45, color: '#0a1430' },
  tint: { dur: 1.5, color: '#ff9a3c', blend: 'soft-light', strength: 0.5 },
  pointer: { dur: 1.2, target: 'first' },
  zzz: { dur: 1, target: 'logger' },
  stars: { dur: 30, count: 'auto' },
  flash: { dur: 0.3, strength: 0.6, color: '#ffffff' },
  speedlines: { dur: 0.8, strength: 0.4 },
  sfx: { dur: 0, event: 'unlock', volume: 1 },
  funfx: { dur: 1.5, fx: 'confetti', count: 40 },
  handover: { dur: 0 },
  endcard: { dur: 0, style: 'pop', cash: 'earned' },
};
export function newBlock(kind, at, phase) {
  const b = { id: kind.slice(0, 3) + Math.random().toString(36).slice(2, 7), track: KIND_TRACK[kind], kind, at: +(+at).toFixed(2), ...clone(DEFAULTS[kind] || { dur: 1 }) };
  if (phase !== 'intro') b.when = phase;
  return b;
}

// delete blocks from an (own) preset; a parametric preset regenerates its scenes, so the ids are also recorded in fx.removed
export function removeBlocks(p, phase, ids) {
  const l = listOf(p, phase);
  for (let i = l.length - 1; i >= 0; i--) if (ids.includes(l[i].id)) l.splice(i, 1);
  if (p.fx && typeof p.fx === 'object') p.fx.removed = [...new Set([...(p.fx.removed || []), ...ids])];
}
