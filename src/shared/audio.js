// Audio config (owner AUDIO, CONTRACTS_V3 `audio` key, docs/AUDIO.md). Pure: no DOM, no WebAudio. Shared by the runtime
// (src/runtime/audio.js), the export (src/export: which clips ship), preflight and the studio Audio Lab.
//
// level.audio = { master, sfx, music, mute, bgm:{clip, volume, loop, enabled},
//                 events:{ <eventId>: {clip, volume, enabled, loop, cooldown, maxDistance, pitchJitter, delay} },  // overrides only
//                 clips:{ <clipId>: {trim:[s,e], gain, mono, sampleRate, bitDepth} } }                             // processing prefs
// `events` holds only what differs from AUDIO_EVENTS[].defaults (missing field = default), so a project stays small and
// a variant merge-patch can override a single field. effectiveAudio(level) returns the full, sanitised table.
//
// Every default below is taken from Unity (READ-ONLY reference, see docs/AUDIO.md §1):
//   Assets/Anim & VFX/Prefab/SoundManager.prefab (SoundManager GameplaySound fields, bgMusicSource),
//   Assets/Resources/SoundDataSO.asset, Assets/Scenes/Map1_Long.unity (PALoggerController.chopSound,
//   PAMoneyWalletUI.moneyFlySound/timePlaySound, PASawmillMachine.workingSound, PAFeedbackController clips = None).

import catalog from '../../data/audio/catalog.json' with { type: 'json' };

export const AUDIO_SCHEMA = 'lumbercity.audio/2';
export const AUDIO_BUDGET_BYTES = 1500000; // binary audio bytes per export (data/audio/index.json budget; preflight audio.over_budget)

const L = (vi, en) => ({ vi, en });

// kind: 'oneshot' (play per trigger) | 'sustain' (start/stop with gameplay, one source per key)
// SHELL (ThoMoc, docs/AUDIO.md R1): the event table is data/audio/catalog.json `events` (UIAUDIO, pipeline/audio/catalog.mjs);
// each row's `triggers` are airport sim event types (docs/SIM.md). 'bgm' is the music bus (BGM_DEFAULTS), not a row.
const ROW_DEFAULTS = { clip: null, volume: 1, enabled: true, loop: false, cooldown: 0, maxDistance: 0, pitchJitter: 0, delay: 0 };
export const AUDIO_EVENTS = (catalog.events || []).filter((e) => e.id !== 'bgm')
  .map((e) => ({ ...e, defaults: { ...ROW_DEFAULTS, ...(e.defaults || {}), enabled: e.defaults && e.defaults.clip ? e.defaults.enabled !== false : false } }));
const TRIGGER_OF = {};
for (const e of AUDIO_EVENTS) for (const t of e.triggers || []) if (!TRIGGER_OF[t]) TRIGGER_OF[t] = e.id;

export const AUDIO_EVENT_IDS = AUDIO_EVENTS.map((e) => e.id);
// baked loops (catalog loopStart/loopEnd skip the MP3 encoder delay, docs/AUDIO.md §2): {clipId: {start, end, duration}}.
// duration = decoded length of the shipped file: a clip re-encoded by the Audio Lab has another length and falls back to the crossfade.
export const CLIP_LOOPS = Object.fromEntries((catalog.clips || []).filter((c) => c.loopEnd > 0)
  .map((c) => [c.id, { start: c.loopStart || 0, end: c.loopEnd, duration: c.decodedDuration ?? c.duration }]));
export const bakedLoop = (clipId, duration) => { const l = CLIP_LOOPS[clipId]; return l && Math.abs(duration - l.duration) < 0.01 ? l : null; };
// gameplay-specific events (e.g. src/games/lumber_river/audio.js) register when their module loads, so the sawmill table and
// bundle do not carry them. rows: AUDIO_EVENTS entries; simMap: {sim event type: event id}. Idempotent per id.
const EXTRA_OF = {};
export function registerAudioEvents(rows, simMap = {}) {
  for (const e of rows) if (!AUDIO_EVENT[e.id]) { AUDIO_EVENTS.push(e); AUDIO_EVENT[e.id] = e; AUDIO_EVENT_IDS.push(e.id); }
  Object.assign(EXTRA_OF, simMap);
}
export const AUDIO_EVENT = Object.fromEntries(AUDIO_EVENTS.map((e) => [e.id, e]));
export const EVENT_FIELDS = ['clip', 'volume', 'enabled', 'loop', 'cooldown', 'maxDistance', 'pitchJitter', 'delay'];

// Unity SoundManager.bgMusicSource: BGM Countryside.mp3, loop, playOnAwake, volume 1. Studio music bus default 0.6 (old
// juice.audio.music) and bgm.volume 0.5 keep the mix of the V2 runtime (music*0.5) without a hidden factor.
export const BGM_DEFAULTS = { clip: 'bgm', volume: 0.5, loop: true, enabled: true };
export const MIX_DEFAULTS = { master: 1, sfx: 1, music: 0.6, mute: false };
export const CLIP_PREF_KEYS = ['trim', 'gain', 'mono', 'sampleRate', 'bitDepth'];
export const SAMPLE_RATES = [8000, 11025, 16000, 22050, 32000, 44100, 48000];

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const num = (v, d, lo = -Infinity, hi = Infinity) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const bool = (v, d) => (typeof v === 'boolean' ? v : d);
const clipId = (v, d) => (v === null ? null : typeof v === 'string' && v ? v : d);

// normalizeAudio(audio, juice) -> READ-TIME view: level.audio (optional, overrides only) with the buses and bgm filled.
// Buses: level.audio.<bus> when set, else level.juice.audio.<bus> (the Gameplay / Audio Lab mixer), else MIX_DEFAULTS.
// normalizeLevel does NOT call this: a level without `audio` serialises unchanged.
export function normalizeAudio(audio, juice) {
  const a = isObj(audio) ? JSON.parse(JSON.stringify(audio)) : {};
  const legacy = (juice && isObj(juice.audio) && juice.audio) || {};
  for (const k of ['master', 'sfx', 'music']) if (typeof a[k] !== 'number') a[k] = num(legacy[k], MIX_DEFAULTS[k], 0, 1);
  if (typeof a.mute !== 'boolean') a.mute = false;
  a.bgm = { ...BGM_DEFAULTS, ...(isObj(a.bgm) ? a.bgm : {}) };
  if (!isObj(a.events)) a.events = {};
  if (!isObj(a.clips)) a.clips = {};
  return a;
}

// sanitizeEvent(id, override) -> full event config (finite numbers, clamped; volume 0 kept)
export function sanitizeEvent(id, o = {}) {
  const def = (AUDIO_EVENT[id] && AUDIO_EVENT[id].defaults) || AUDIO_EVENTS[0].defaults;
  const x = isObj(o) ? o : {};
  return {
    clip: clipId(x.clip, def.clip),
    volume: num(x.volume, def.volume, 0, 2),
    enabled: bool(x.enabled, def.enabled),
    loop: bool(x.loop, def.loop),
    cooldown: num(x.cooldown, def.cooldown, 0, 10),
    maxDistance: num(x.maxDistance, def.maxDistance, 0, 2000),
    pitchJitter: num(x.pitchJitter, def.pitchJitter, 0, 0.5),
    delay: num(x.delay, def.delay, 0, 10),
  };
}

// sanitizeClipPrefs(prefs, duration?) -> {trim:[s,e]|null, gain, mono, sampleRate|null, bitDepth} (trim clamped to the
// decoded duration when known; end > start; at least 1 ms). Missing / invalid fields = no change.
export function sanitizeClipPrefs(p, duration = null) {
  const x = isObj(p) ? p : {};
  let trim = null;
  if (Array.isArray(x.trim) && x.trim.length === 2) {
    let s = num(x.trim[0], 0, 0), e = num(x.trim[1], Infinity, 0);
    if (duration != null && Number.isFinite(duration)) { s = Math.min(s, duration); e = Math.min(e, duration); }
    if (e - s < 0.001) e = s + 0.001;
    if (duration != null && e > duration) { e = duration; s = Math.max(0, Math.min(s, e - 0.001)); }
    const full = s <= 0 && (duration != null ? e >= duration : !Number.isFinite(e));
    trim = full ? null : [+s.toFixed(4), Number.isFinite(e) ? +e.toFixed(4) : null];
  }
  const sr = SAMPLE_RATES.includes(x.sampleRate) ? x.sampleRate : null;
  return { trim, gain: num(x.gain, 1, 0, 4), mono: x.mono === true, sampleRate: sr, bitDepth: x.bitDepth === 8 ? 8 : 16 };
}

// true when the clip must be re-encoded (anything but the identity); Original = source bytes
export function clipNeedsProcessing(p, src = {}) {
  const s = sanitizeClipPrefs(p, src.duration ?? null);
  return !!(s.trim || Math.abs(s.gain - 1) > 1e-6 || (s.mono && (src.channels ?? 2) > 1) || (s.sampleRate && s.sampleRate !== src.sampleRate));
}

// stable key of the prefs that change the output (cache key part)
export function clipPrefsKey(p, src = {}) {
  const s = sanitizeClipPrefs(p, src.duration ?? null);
  return JSON.stringify([s.trim, +s.gain.toFixed(4), s.mono, s.sampleRate, s.bitDepth]);
}

// effectiveAudio(level) -> {master, sfx, music, mute, bgm, events:{id: full config}, clips:{id: prefs}}
export function effectiveAudio(level) {
  const a = normalizeAudio(level && level.audio, level && level.juice);
  const events = {};
  for (const e of AUDIO_EVENTS) events[e.id] = sanitizeEvent(e.id, a.events[e.id]);
  const bgm = { clip: clipId(a.bgm.clip, BGM_DEFAULTS.clip), volume: num(a.bgm.volume, BGM_DEFAULTS.volume, 0, 2), loop: bool(a.bgm.loop, true), enabled: bool(a.bgm.enabled, true) };
  return { master: num(a.master, 1, 0, 1), sfx: num(a.sfx, 1, 0, 1), music: num(a.music, 0.6, 0, 1), mute: !!a.mute, bgm, events, clips: a.clips };
}

// audioEventOf(simOrFxEvent) -> {id, action:'play'|'start'|'stop'|'stopAll', key} | null (catalog triggers; 'end' stops all)
export function audioEventOf(ev) {
  if (!ev || !ev.type) return null;
  const id = EXTRA_OF[ev.type] || TRIGGER_OF[ev.type] || (ev.type === 'tap' ? (ev.id === 'cta' ? TRIGGER_OF.cta : TRIGGER_OF['ui.tap']) : null);
  if (!id) return null;
  return ev.type === 'end' ? { id, action: 'play', stopAll: true } : { id, action: 'play' };
}

// usedClips(level) -> {sfx:[clipIds], music:[clipIds], all:[sorted unique], byClip:{clipId:[eventIds|'bgm']}}
// What a playable can play and therefore what an export embeds: enabled events with a clip (sfx bus > 0), the bgm
// clip (music bus > 0, bgm enabled). master 0 = nothing audible ever = nothing shipped. mute only sets the start state
// (the host may unmute), so it does not remove clips.
export function usedClips(level) {
  const a = effectiveAudio(level);
  const byClip = {};
  const add = (c, who) => { if (!c) return; (byClip[c] ||= []).push(who); };
  const sfx = new Set(), music = new Set();
  if (a.master > 0 && a.sfx > 0) {
    for (const e of AUDIO_EVENTS) {
      const c = a.events[e.id];
      if (c.enabled && c.clip && c.volume > 0) { sfx.add(c.clip); add(c.clip, e.id); }
    }
  }
  if (a.master > 0 && a.music > 0 && a.bgm.enabled && a.bgm.clip && a.bgm.volume > 0) { music.add(a.bgm.clip); add(a.bgm.clip, 'bgm'); }
  return { sfx: [...sfx].sort(), music: [...music].sort(), all: [...new Set([...sfx, ...music])].sort(), byClip };
}

// distance gain: 1 inside 25 % of maxDistance, linear to 0 at maxDistance (maxDistance 0 = no attenuation)
export function distanceGain(d, maxDistance) {
  if (!(maxDistance > 0) || !(d >= 0)) return 1;
  const ref = maxDistance * 0.25;
  if (d <= ref) return 1;
  return Math.max(0, 1 - (d - ref) / (maxDistance - ref));
}
