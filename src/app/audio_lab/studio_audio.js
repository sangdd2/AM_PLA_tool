// Studio audio service (owner AUDIO, docs/AUDIO.md §7): the clip library (the same embedded.json bytes the export ships),
// the catalog, the processing warmer (edited clips of every variant are processed in the background so the synchronous
// Publish estimate / export finds them), Preview options and the lab audition instance.
import { M } from '../store.js';
import { embeddedAudioLibrary } from '../../export/index.js';
import catalogJson from '../../../data/audio/catalog.json';
import { createAudio } from '../../runtime/audio.js';
import { previewAssets, prepareAudio, onCacheChange, buildAudioAssets } from '../../runtime/audio_engine.js';
import { uploadsOf } from '../../shared/audio_upload.js';
import { effectiveAudio, usedClips } from '../../shared/audio.js';
import { optimizeSources } from '../optimize/opt_core.js'; // OPTIMIZE: audio quality tier (level.optimize.audio)

export const catalog = catalogJson;
export const CLIP_INFO = Object.fromEntries(catalog.clips.map((c) => [c.id, c]));
export function library() { return embeddedAudioLibrary() || { sounds: {} }; }
// the library a level plays / exports: its audio quality tier swapped in (docs/OPTIMIZE.md); Audio Lab edits apply on top
export function libraryFor(level) { return optimizeSources({ audio: library() }, level).audio || library(); }
export function clipIds(level) {
  const ids = new Set([...catalog.clips.map((c) => c.id), ...Object.keys(library().sounds || {}), ...Object.keys(uploadsOf(level || M.level))]);
  return [...ids];
}
// catalog row of an embedded clip, or a catalog-shaped row built from an upload's meta
export function clipMeta(id, level) {
  if (CLIP_INFO[id]) return CLIP_INFO[id];
  const u = uploadsOf(level || M.level)[id];
  if (!u) return null;
  const m = u.meta || {}, nm = m.name || id;
  return { id, upload: true, name: { vi: nm, en: nm }, category: m.kind === 'music' ? 'music' : 'sfx', role: '', codec: m.codec || 'mp3', mime: u.mime, bytes: m.bytes, duration: m.duration, sampleRate: m.sampleRate, channels: m.channels, bitrate: m.kbps, source: null };
}

// ---- warmer: process edited clips of the base + every variant (debounced), notify listeners when done ----
const listeners = new Set();
export function onAudioChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
const emit = () => { for (const fn of listeners) { try { fn(); } catch { /* listener */ } } };
let warmTimer = null, lastSig = '';
const status = { pending: 0, errors: [] };
export const warmStatus = () => status;
function levels() {
  if (!M.project) return [];
  const out = [];
  try { out.push(M.resolve(null)); for (const v of M.project.variants || []) out.push(M.resolve(v.id)); } catch { /* project switching */ }
  return out;
}
export function warm() {
  const ls = levels();
  const sig = JSON.stringify(ls.map((l) => [l && l.audio && l.audio.clips, usedClips(l).all, l && l.optimize && l.optimize.audio, l && l.optimize && l.optimize.preset, l && l.audioUploads ? Object.keys(l.audioUploads) : 0]));
  if (sig === lastSig) return Promise.resolve(null);
  lastSig = sig;
  status.pending++;
  emit();
  return Promise.all(ls.map((l) => prepareAudio([l], libraryFor(l)))).then((rs) => ({ errors: rs.flatMap((r) => r.errors) })).then((r) => { status.pending--; status.errors = r.errors; emit(); return r; }, (e) => { status.pending--; status.errors = [{ error: String(e) }]; emit(); return null; });
}
let subscribed = false;
export function startWarmer() {
  if (subscribed || typeof window === 'undefined') return;
  subscribed = true;
  window.__audioLab = { lab: () => lab, warm, status: () => status }; // test hooks
  M.subscribe(() => { clearTimeout(warmTimer); warmTimer = setTimeout(warm, 250); });
  onCacheChange(() => {
    emit();
    // the Preview tab's playable (window.__playtest, SHELL hook) gets the processed clips without a restart
    try { const g = window.__playtest; if (g && g.audio && g.audio.setAssets && M.level) g.audio.setAssets(previewAssets(M.level, libraryFor(M.level))); } catch { /* preview gone */ }
    if (lab) { try { lab.setAssets(previewAssets(M.level, libraryFor(M.level))); } catch { /* lab gone */ } }
  });
  setTimeout(warm, 0);
}

// options for createPlayable in the studio Preview (audio on; edited clips play their processed output when ready)
export function previewOptions(level) {
  return { audio: true, audioAssets: previewAssets(level || M.level, libraryFor(level || M.level)) };
}

// ---- lab audition instance (created on the first audition click = a user gesture) ----
let lab = null, labLevel = null;
export function labAudio() {
  if (!lab) {
    lab = createAudio({ assets: previewAssets(M.level, libraryFor(M.level)), level: M.level });
    labLevel = M.level;
  } else if (labLevel !== M.level) { lab.setLevel(M.level); lab.setAssets(previewAssets(M.level, libraryFor(M.level))); labLevel = M.level; }
  lab.unlock();
  return lab;
}
export const labInstance = () => lab; // test hook (window.__audioLab.lab())
export function labRefreshAssets() { if (lab) lab.setAssets(previewAssets(M.level, libraryFor(M.level))); }

// export-size view of the current level (cache only; pending edits counted at their source size and flagged)
export function exportAudioInfo(level) {
  const lv = level || M.level;
  const b = buildAudioAssets(lv, libraryFor(lv));
  const pendingBytes = b.notPrepared.reduce((a, n) => a + ((CLIP_INFO[n.clip] && CLIP_INFO[n.clip].bytes) || 0), 0);
  return { ...b, pendingBytes, total: b.bytes + pendingBytes, eff: effectiveAudio(lv) };
}
