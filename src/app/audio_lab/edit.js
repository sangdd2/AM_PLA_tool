// Audio Lab edits through the studio store (owner AUDIO). Every change is one M.commit (undo/redo, autosave); a variant
// edit lands in variant.patch as a merge-patch (store diffPatch). "Reset" removes the override at the edit target:
// in a variant it takes the base value again, in the base it goes back to the Unity default (src/shared/audio.js).
import { M } from '../store.js';
import { MIX_DEFAULTS, BGM_DEFAULTS, AUDIO_EVENT } from '../../shared/audio.js';

// The master/sfx/music buses live in level.juice.audio (shared with the Gameplay tab; a level.audio.<bus> set by an
// older build still wins at read time). Everything else lives in level.audio, which holds only what the user changed.
const BUSES = ['master', 'sfx', 'music'];
const levelPath = (path) => (path.length === 1 && BUSES.includes(path[0]) ? ['juice', 'audio', path[0]] : ['audio', ...path]);
function ensure(l) { if (!l.audio || typeof l.audio !== 'object') l.audio = {}; if (!l.juice || typeof l.juice !== 'object') l.juice = {}; if (!l.juice.audio || typeof l.juice.audio !== 'object') l.juice.audio = {}; }
// an emptied level.audio is removed so the level serialises as before
function tidy(l) { if (l.audio && typeof l.audio === 'object' && !Object.keys(l.audio).length) delete l.audio; }

const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
export function getIn(o, p) { let x = o; for (const k of p) { if (x == null || typeof x !== 'object') return undefined; x = x[k]; } return x; }
function setIn(o, p, v) { let x = o; for (let i = 0; i < p.length - 1; i++) { if (!x[p[i]] || typeof x[p[i]] !== 'object') x[p[i]] = {}; x = x[p[i]]; } x[p[p.length - 1]] = v; }
function delIn(o, p) {
  const stack = [];
  let x = o;
  for (let i = 0; i < p.length - 1; i++) { if (!x || typeof x !== 'object') return; stack.push([x, p[i]]); x = x[p[i]]; }
  if (x && typeof x === 'object') delete x[p[p.length - 1]];
  // drop emptied containers below events/<id> and clips/<id>
  for (let i = stack.length - 1; i >= 1; i--) { const [parent, k] = stack[i]; if (parent[k] && typeof parent[k] === 'object' && !Object.keys(parent[k]).length) delete parent[k]; }
}

// set level.audio[path] = value (one undo step; `key` coalesces slider drags)
export function setAudio(path, value, { label = 'Âm thanh', key = null, detail = '' } = {}) {
  return M.commit(label, (l) => {
    ensure(l);
    if (path.length === 1 && BUSES.includes(path[0]) && l.audio[path[0]] !== undefined) delete l.audio[path[0]];
    setIn(l, levelPath(path), clone(value));
    tidy(l);
    return l;
  }, { key: key || 'audio:' + path.join('/'), detail });
}
// several fields at once (clip prefs)
export function patchAudio(path, fields, { label = 'Âm thanh', key = null, detail = '' } = {}) {
  return M.commit(label, (l) => {
    ensure(l);
    const cur = getIn(l.audio, path);
    const next = { ...(cur && typeof cur === 'object' ? cur : {}) };
    for (const [k, v] of Object.entries(fields)) { if (v === undefined) delete next[k]; else next[k] = clone(v); }
    if (Object.keys(next).length) setIn(l.audio, path, next); else delIn(l.audio, path);
    tidy(l);
    return l;
  }, { key: key || 'audio:' + path.join('/'), detail });
}
// Unity/studio default of a level.audio path (undefined = no default: clip prefs, whole objects)
export function defaultOf(path) {
  const [a, b, c] = path;
  if (path.length === 1 && a in MIX_DEFAULTS) return MIX_DEFAULTS[a];
  if (a === 'bgm') return b ? BGM_DEFAULTS[b] : BGM_DEFAULTS;
  if (a === 'events' && AUDIO_EVENT[b]) return c ? AUDIO_EVENT[b].defaults[c] : undefined;
  return undefined;
}
// where a value comes from: 'variant' (variant.patch), 'base' (project.base) or 'default'
export function sourceOf(path) {
  if (M.editTarget === 'variant' && M.variant) {
    if (getIn(M.variant.patch, levelPath(path)) !== undefined) return 'variant';
  }
  const bv = getIn(M.baseLevel, levelPath(path));
  if (bv === undefined) return 'default';
  const dv = defaultOf(path);
  return dv !== undefined && JSON.stringify(dv) === JSON.stringify(bv) ? 'default' : 'base';
}
// reset one path at the current edit target
export function resetAudio(path, { label = 'Âm thanh: đặt lại', detail = '' } = {}) {
  return M.commit(label, (l) => {
    ensure(l);
    const lp = levelPath(path);
    const bv = getIn(M.baseLevel, lp);
    if (M.editTarget === 'variant' && bv !== undefined) setIn(l, lp, clone(bv));
    else if (lp[0] === 'juice') setIn(l, lp, MIX_DEFAULTS[path[0]]);
    else delIn(l, lp);
    tidy(l);
    return l;
  }, { detail });
}

// ---- uploaded clips (docs/AUDIO.md §14): level.audioUploads[id] = {mime, b64, meta}; one undo step each ----
// assign: {event: id} -> that event plays the clip (and is switched on: an upload for an event means "play it"), {bgm:true} -> background music
export function addUpload(id, entry, assign = {}, label = 'Tải âm thanh lên') {
  return M.commit(label, (l) => {
    l.audioUploads = { ...(l.audioUploads && typeof l.audioUploads === 'object' ? l.audioUploads : {}), [id]: clone(entry) };
    if (assign.event || assign.bgm) {
      ensure(l);
      if (assign.event) { setIn(l.audio, ['events', assign.event, 'clip'], id); setIn(l.audio, ['events', assign.event, 'enabled'], true); }
      if (assign.bgm) { setIn(l.audio, ['bgm', 'clip'], id); setIn(l.audio, ['bgm', 'enabled'], true); }
      tidy(l);
    }
    return l;
  }, { detail: id });
}
// delete an uploaded clip; events / bgm that used it go back to their default clip
export function removeUpload(id) {
  return M.commit('Xoá âm thanh đã tải', (l) => {
    if (l.audioUploads) { const { [id]: _gone, ...rest } = l.audioUploads; if (Object.keys(rest).length) l.audioUploads = rest; else delete l.audioUploads; }
    if (l.audio) {
      for (const [e, c] of Object.entries(l.audio.events || {})) if (c && c.clip === id) delIn(l.audio, ['events', e, 'clip']);
      if (l.audio.bgm && l.audio.bgm.clip === id) delIn(l.audio, ['bgm', 'clip']);
      if (l.audio.clips && l.audio.clips[id]) delIn(l.audio, ['clips', id]);
      tidy(l);
    }
    return l;
  }, { detail: id });
}
