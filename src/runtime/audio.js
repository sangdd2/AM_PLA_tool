// WebAudio for the playable, the studio Preview and the Audio Lab audition (owner AUDIO, docs/AUDIO.md §3).
// Never throws: no AudioContext, a failed decode or a blocked autoplay only make it silent (state().errors).
//  - The AudioContext is created / resumed only after a user gesture (pointerdown / touchend / keydown / click seen by
//    this module from the moment it loads). unlock() before that only arms it; nothing is created.
//  - Sounds: options.assets = {sounds:{clipId:{mime, b64, processed?}}}. Clips arrive already processed (baked by
//    src/runtime/audio_engine.js); playback adds only the 10 ms / 30 ms edge fades and the BGM loop crossfade.
//  - Events -> sounds through level.audio (src/shared/audio.js): per-event clip, volume, enabled, loop, cooldown (sim s),
//    delay (sim s), max distance from the camera focus (linear rolloff), pitch jitter, music ducking.
//    'sustain' events (saw.work) keep one source per key (machine) from start to stop (+ release hold).
//  - Gain chain (same in audition, preview, export): source -> voice gain (event volume x distance) -> sfx|music bus -> master.
//  - Pause (host or document.hidden) suspends the context; reset() (restart / seek) stops sustained voices and drops
//    pending delayed sounds; generation tokens drop decodes / delayed plays that belong to an older state.
import { effectiveAudio, audioEventOf, distanceGain, AUDIO_EVENT, bakedLoop } from '../shared/audio.js';

const MAX_VOICES = 10;
const MAX_SYNTH_VOICES = 8; // FX2 procedural cues: own small budget (oscillators), so a coin 'tink' never steals a clip voice
const DUCK = { to: 0.4, attack: 0.05, hold: 0.5, release: 0.6 };
const LOG_MAX = 400;

// ---- gesture tracking (module level: one capture listener set on window, installed when this module loads, so it
// sees the tap-to-play click before the page's own handler calls start()). navigator.userActivation is NOT used:
// automation (CDP evaluate) grants it without a real gesture.
let gestureSeen = false;
// R9: an AudioContext starts only while a gesture event is being dispatched (inGesture). A context made outside one
// (Studio Preview autostart after an earlier click, or a pointerdown before the ad loaded) stays suspended on iOS, and
// its decodes were dropped by a stale token (reset() bumped the same counter), so unlock() outside a gesture only arms.
let inGesture = false;
const armed = new Set();
function gestureNow() { return gestureSeen; }
function onGesture() {
  gestureSeen = true;
  inGesture = true;
  setTimeout(() => { inGesture = false; }, 0); // the rest of this event's handlers (same task) still count
  for (const fn of [...armed]) { try { fn(); } catch { /* never throws */ } }
}
let listening = false;
function listenGestures() {
  if (listening || typeof window === 'undefined' || !window.addEventListener) return;
  listening = true;
  for (const t of ['pointerdown', 'touchend', 'keydown', 'click']) window.addEventListener(t, onGesture, { capture: true, passive: true });
}

listenGestures();

function b64ToBuf(b64) {
  const bin = atob(b64);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u.buffer;
}

// createAudio({assets, level, juice, enabled, muted, listener, posOf})
//   listener() -> {x, z} camera focus (three world), posOf(ev) -> {x, z} | null : distance attenuation
//   muted: null = level.audio.mute decides; true/false = host override
export function createAudio({ assets = null, level = null, juice = {}, enabled = true, muted = null, listener = null, posOf = null, synth = false } = {}) {
  // AUDIO-R8: synth = true lets the context start without any clip (the river cues are synthesized: fx_cues.js)
  const st = { ready: false, unlocked: false, armed: false, decoded: 0, failed: [], errors: [], played: 0, skipped: 0, voices: 0, gen: 0 };
  let synthVoices = 0; // FX2
  let cfg = effectiveAudio(level || { juice });
  let isMuted = muted == null ? cfg.mute : !!muted;
  let hostPaused = false;
  let ctx = null, master = null, sfxBus = null, musicBus = null;
  let sounds = (assets && assets.sounds) || {};
  const buffers = new Map();      // clipId -> AudioBuffer (edge-faded)
  const loopBuffers = new Map();  // clipId -> crossfaded loop buffer (bgm)
  const lastPlay = new Map();     // eventId -> sim t of the last play (cooldown)
  const sustained = new Map();    // key -> {eventId, src, gain, stopAt|null}
  const idleAt = new Map();       // key -> sim time of the stop event that idled it (release is timed from the event)
  const active = new Map();       // key -> {eventId, ev}: sustain state from events (tracked in instant mode too)
  let delayed = [];               // [{at, eventId, ev, gen}]
  let bgm = null;                 // {src, clip, gain}
  let simT = 0;
  let frameT0 = 0;                // sim time of the previous handle() frame: an entry fired in (f0, t]
  const log = [];
  const playListeners = new Set();
  let gen = 0;      // sim state: reset() / setAssets() drop delayed plays of the older state
  let assetGen = 0; // R9: decode tokens only (reset() must not drop the decodes of the clip bank)
  let wanted = false;              // unlock() was asked for (assets may arrive later)
  const has = () => enabled && (synth || Object.keys(sounds).length > 0); // AUDIO-R8: synth-only hosts have no clips
  const now = () => (typeof performance !== 'undefined' ? +performance.now().toFixed(1) : 0);

  function err(e) { st.errors.push(String((e && e.message) || e)); if (st.errors.length > 20) st.errors.shift(); }
  function record(entry) {
    log.push(entry);
    if (log.length > LOG_MAX) log.splice(0, log.length - LOG_MAX);
    for (const fn of playListeners) { try { fn(entry); } catch { /* listener errors never break playback */ } }
  }
  function applyGains() {
    if (!ctx) return;
    const n = ctx.currentTime;
    try {
      master.gain.setTargetAtTime(isMuted ? 0 : cfg.master, n, 0.02);
      sfxBus.gain.setTargetAtTime(cfg.sfx, n, 0.02);
      musicBus.gain.setTargetAtTime(cfg.music, n, 0.05);
    } catch (e) { err(e); }
  }
  function edgeFade(buf, id) {
    // 10 ms fade-in, 30 ms fade-out (hard cuts would click); a baked loop keeps its tail: loopEnd sits inside the last 30 ms
    if (bakedLoop(id, buf.duration)) return buf;
    try {
      const sr = buf.sampleRate;
      for (let c = 0; c < buf.numberOfChannels; c++) {
        const d = buf.getChannelData(c);
        const fi = Math.min(d.length, Math.round(sr * 0.01)), fo = Math.min(d.length, Math.round(sr * 0.03));
        for (let i = 0; i < fi; i++) d[i] *= i / fi;
        for (let i = 0; i < fo; i++) d[d.length - 1 - i] *= i / fo;
      }
    } catch (e) { err(e); }
    return buf;
  }
  function loopBuffer(clip) {
    // 0.4 s equal-power crossfade of the tail into the head (seamless wrap of the trimmed music loop, as in V2)
    if (loopBuffers.has(clip)) return loopBuffers.get(clip);
    const buf = buffers.get(clip);
    let out = buf;
    try {
      if (buf && buf.duration > 2) {
        const sr = buf.sampleRate, xf = Math.round(sr * 0.4), n = buf.length - xf;
        out = ctx.createBuffer(buf.numberOfChannels, n, sr);
        for (let c = 0; c < buf.numberOfChannels; c++) {
          const d = buf.getChannelData(c), o = out.getChannelData(c);
          o.set(d.subarray(0, n));
          for (let i = 0; i < xf; i++) { const a = i / xf; o[i] = d[i] * Math.sin(a * Math.PI / 2) + d[n + i] * Math.cos(a * Math.PI / 2); }
        }
      }
    } catch (e) { err(e); out = buf; }
    loopBuffers.set(clip, out);
    return out;
  }
  function decodeAll() {
    const g = assetGen;
    for (const [id, s] of Object.entries(sounds)) {
      if (buffers.has(id)) continue;
      try {
        const data = s.b64 ? b64ToBuf(s.b64) : s.buffer ? s.buffer.slice(0) : null;
        if (!data) continue;
        const ok = (b) => {
          if (g !== assetGen || !ctx) return; // stale: assets replaced or destroyed while decoding
          buffers.set(id, edgeFade(b, id)); st.decoded++;
          if (id === cfg.bgm.clip) startMusic();
          reconcile();
        };
        const bad = (e) => { if (g !== assetGen) return; st.failed.push(id); err(`${id}: ${(e && e.message) || e || 'decode failed'}`); };
        const p = ctx.decodeAudioData(data, ok, bad);
        if (p && p.catch) p.catch(() => {});
      } catch (e) { st.failed.push(id); err(e); }
    }
  }
  function init() {
    if (ctx || !has()) return;
    try {
      const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
      if (!AC) { err('no AudioContext'); return; }
      ctx = new AC();
      master = ctx.createGain(); sfxBus = ctx.createGain(); musicBus = ctx.createGain();
      sfxBus.connect(master); musicBus.connect(master); master.connect(ctx.destination);
      applyGains();
      decodeAll();
      st.ready = true;
    } catch (e) { err(e); ctx = null; }
  }
  const hidden = () => typeof document !== 'undefined' && !!document.hidden;
  function syncRunning() {
    if (!ctx) return;
    try {
      if (st.unlocked && !hostPaused && !hidden()) { if (ctx.state !== 'running') { const p = ctx.resume(); if (p && p.catch) p.catch((e) => err(e)); } }
      else if (ctx.state === 'running') { const p = ctx.suspend(); if (p && p.catch) p.catch((e) => err(e)); }
    } catch (e) { err(e); }
  }
  const onVis = () => syncRunning();
  if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', onVis);

  function doUnlock() {
    if (!has()) return;
    armed.delete(doUnlock); st.armed = false;
    init();
    if (!ctx) return;
    st.unlocked = true;
    syncRunning();
    startMusic();
    reconcile();
  }
  function stopSrc(src, fadeSec = 0) {
    try {
      if (!src) return;
      if (fadeSec > 0 && ctx && src.__gain) {
        const n = ctx.currentTime, g = src.__gain.gain;
        g.cancelScheduledValues(n);
        g.setValueAtTime(g.value, n);
        g.linearRampToValueAtTime(0, n + fadeSec);
        src.stop(n + fadeSec + 0.01);
      } else src.stop();
    } catch { /* already stopped */ }
  }
  function stopMusic() { if (bgm) { stopSrc(bgm.src); bgm = null; } }
  function startMusic() {
    const b = cfg.bgm;
    if (!ctx || !st.unlocked || bgm || !b.enabled || !b.clip || !buffers.has(b.clip) || !(cfg.music > 0)) return;
    try {
      const src = ctx.createBufferSource();
      const raw = buffers.get(b.clip), baked = b.loop ? bakedLoop(b.clip, raw.duration) : null;
      src.buffer = baked ? raw : b.loop ? loopBuffer(b.clip) : raw;
      src.loop = !!b.loop;
      if (baked) { src.loopStart = baked.start; src.loopEnd = baked.end; } // FXAUDIO: catalog loop points (no second crossfade)
      const g = ctx.createGain();
      g.gain.value = b.volume;
      src.connect(g); g.connect(musicBus);
      src.onended = () => { try { g.disconnect(); } catch { /* gone */ } if (bgm && bgm.src === src) bgm = null; };
      src.start();
      bgm = { src, clip: b.clip, gain: g };
      record({ t: simT, wall: now(), id: 'bgm', clip: b.clip, src: 'music', action: 'music', gain: b.volume, loop: !!b.loop, loopStart: baked ? baked.start : null, loopEnd: baked ? baked.end : null });
    } catch (e) { err(e); bgm = null; }
  }
  function duck() {
    if (!ctx || !musicBus) return;
    try {
      const n = ctx.currentTime, g = musicBus.gain, base = cfg.music;
      g.cancelScheduledValues(n);
      g.setValueAtTime(g.value, n);
      g.linearRampToValueAtTime(base * DUCK.to, n + DUCK.attack);
      g.setValueAtTime(base * DUCK.to, n + DUCK.attack + DUCK.hold);
      g.linearRampToValueAtTime(base, n + DUCK.attack + DUCK.hold + DUCK.release);
    } catch (e) { err(e); }
  }
  function distOf(c, ev, posHint) {
    if (!(c.maxDistance > 0) || !listener) return { gain: 1, d: null };
    let p = posHint || null;
    try { if (!p && posOf && ev) p = posOf(ev); } catch { p = null; }
    let l = null;
    try { l = listener(); } catch { l = null; }
    if (!p || !l) return { gain: 1, d: null };
    const d = Math.hypot(p.x - l.x, p.z - l.z);
    return { gain: distanceGain(d, c.maxDistance), d: +d.toFixed(2) };
  }
  // one source -> {src, gain, rate} | null (the reason is logged)
  function startVoice(eventId, c, ev, { loop = false, bus = 'sfx', posHint = null, force = false, key = null } = {}) {
    const base = { t: +simT.toFixed(4), f0: +frameT0.toFixed(4), wall: now(), id: eventId, clip: c.clip, src: ev ? ev.type : 'audition', evT: ev && typeof ev.t === 'number' ? ev.t : null, ...(key ? { key } : {}) };
    if (!ctx || !st.unlocked) { st.skipped++; record({ ...base, action: 'skip', reason: 'locked' }); return null; }
    if (isMuted && !force) { st.skipped++; record({ ...base, action: 'skip', reason: 'muted' }); return null; }
    if (!c.clip || !buffers.has(c.clip)) { st.skipped++; record({ ...base, action: 'skip', reason: c.clip && sounds[c.clip] ? 'decoding' : 'missing' }); return null; }
    if (!loop && st.voices >= MAX_VOICES) { st.skipped++; record({ ...base, action: 'skip', reason: 'voices' }); return null; }
    const dist = distOf(c, ev, posHint);
    try {
      const src = ctx.createBufferSource();
      src.buffer = buffers.get(c.clip);
      src.loop = !!loop;
      const rate = (ev && ev.rate > 0 ? ev.rate : 1) * (c.pitchJitter > 0 ? 1 + (Math.random() * 2 - 1) * c.pitchJitter : 1); // CHOP-R11: ev.rate = the river's pitch step (audio_cues.js)
      if (rate !== 1) src.playbackRate.value = rate;
      const g = ctx.createGain();
      const gain = c.volume * dist.gain;
      g.gain.value = gain;
      src.connect(g); g.connect(bus === 'music' ? musicBus : sfxBus);
      src.__gain = g;
      if (!loop) st.voices++;
      src.onended = () => { if (!loop) st.voices = Math.max(0, st.voices - 1); try { g.disconnect(); } catch { /* gone */ } };
      src.start();
      st.played++;
      record({ ...base, action: loop || (AUDIO_EVENT[eventId] && AUDIO_EVENT[eventId].kind === 'sustain') ? 'start' : 'play', gain: +gain.toFixed(4),
        volume: c.volume, distGain: +dist.gain.toFixed(4), d: dist.d, rate: +rate.toFixed(4), loop: !!loop });
      return { src, gain: g, rate };
    } catch (e) { err(e); return null; }
  }
  function playEvent(eventId, ev) {
    const c = cfg.events[eventId];
    if (!c || !c.enabled) return null;
    const last = lastPlay.get(eventId);
    if (last != null && simT >= last && simT - last < c.cooldown) {
      st.skipped++; record({ t: +simT.toFixed(4), f0: +frameT0.toFixed(4), wall: now(), id: eventId, clip: c.clip, src: ev ? ev.type : '', evT: ev && ev.t, action: 'skip', reason: 'cooldown' });
      return null;
    }
    const v = startVoice(eventId, c, ev, { loop: false });
    if (v) {
      lastPlay.set(eventId, simT);
      if (AUDIO_EVENT[eventId] && AUDIO_EVENT[eventId].duck) duck();
    }
    return v;
  }
  // sustained voices follow `active` (sim state); a stop waits `release` sim s so back-to-back logs do not stutter
  function reconcile() {
    for (const [key, a] of active) {
      const c = cfg.events[a.eventId];
      const s = sustained.get(key);
      if (s) {
        s.stopAt = null;
        if (c && ctx) { const dg = distOf(c, a.ev, null); try { s.gain.gain.setTargetAtTime(c.volume * dg.gain, ctx.currentTime, 0.05); } catch { /* gone */ } }
        continue;
      }
      if (!c || !c.enabled || !ctx || !st.unlocked || isMuted || !buffers.has(c.clip)) continue;
      const v = startVoice(a.eventId, c, a.ev, { loop: c.loop, key });
      if (v) sustained.set(key, { eventId: a.eventId, src: v.src, gain: v.gain, stopAt: null });
    }
    for (const [key, s] of sustained) {
      if (active.has(key)) continue;
      const c = cfg.events[s.eventId];
      if (s.stopAt == null) s.stopAt = (idleAt.has(key) ? idleAt.get(key) : simT) + ((AUDIO_EVENT[s.eventId] && AUDIO_EVENT[s.eventId].release) || 0);
      if (!c || !c.enabled || simT >= s.stopAt || simT < s.stopAt - 30) {
        stopSrc(s.src, 0.06);
        sustained.delete(key);
        record({ t: +simT.toFixed(4), f0: +frameT0.toFixed(4), wall: now(), id: s.eventId, clip: c ? c.clip : null, src: 'release', action: 'stop', key, stopAt: +s.stopAt.toFixed(4) });
      }
    }
    for (const [key, s] of sustained) { // event switched off while running
      const c = cfg.events[s.eventId];
      if (c && c.enabled) continue;
      stopSrc(s.src, 0.06); sustained.delete(key);
    }
  }
  function stopAllSustained(reason) {
    for (const [key, s] of sustained) { stopSrc(s.src, 0.03); record({ t: +simT.toFixed(4), f0: +frameT0.toFixed(4), wall: now(), id: s.eventId, clip: null, src: reason, action: 'stop', key }); }
    sustained.clear();
    active.clear();
    idleAt.clear();
  }

  // handle(events, {instant, t}): sim/fx events of one rendered frame; t = sim time of that frame
  function handle(events, { instant = false, t = null } = {}) {
    if (typeof t === 'number' && Number.isFinite(t)) { frameT0 = simT; simT = t; }
    for (const ev of events || []) {
      const m = audioEventOf(ev);
      if (!m) continue;
      // overlapping start/stop pairs (two logs on one machine) are counted: the sound runs while the count > 0
      if (m.action === 'start') { idleAt.delete(m.key); const a = active.get(m.key); active.set(m.key, { eventId: m.id, ev, n: Math.min(8, (a ? a.n : 0) + 1) }); continue; }
      if (m.action === 'stop') { const a = active.get(m.key); if (a && a.n > 1) a.n--; else { active.delete(m.key); idleAt.set(m.key, typeof ev.t === 'number' ? ev.t : simT); } continue; }
      if (m.stopAll) active.clear(); // end of the session: Unity StopGameplaySounds()
      if (instant) continue;          // fast-forward / seek frame: no one-shots, sustain state still tracked
      const c = cfg.events[m.id];
      if (!c || !c.enabled) continue;
      // FXAUDIO: the sim clock stops at the end card, so the session's last sound (stopAll = 'end') waits in wall time
      if (c.delay > 0 && m.stopAll) { const g = gen; setTimeout(() => { if (g === gen) playEvent(m.id, ev); }, c.delay * 1000); continue; }
      if (c.delay > 0) { delayed.push({ at: (typeof ev.t === 'number' ? ev.t : simT) + c.delay, eventId: m.id, ev, gen }); continue; }
      playEvent(m.id, ev);
    }
    if (delayed.length) {
      const due = [], keep = [];
      for (const d of delayed) (d.gen !== gen ? null : d.at <= simT + 1e-9 ? due : keep)?.push(d);
      delayed = keep;
      if (!instant) for (const d of due) playEvent(d.eventId, d.ev);
    }
    reconcile();
  }

  return {
    // call from a user gesture (pointerdown / tap-to-play): creates/resumes the context and starts the music.
    // Without a gesture yet (studio Preview autostart) it only arms itself; the first gesture anywhere completes it.
    unlock() {
      wanted = true;
      if (!has()) return;
      listenGestures();
      if (inGesture) doUnlock();
      else if (!st.unlocked) { armed.add(doUnlock); st.armed = true; }
    },
    handle,
    // Audio Lab "Nghe thử đúng lúc": play eventId with its settings (delay in wall time; sustain held `hold` s)
    trigger(eventId, { hold = 1.5, pos = null } = {}) {
      const c = cfg.events[eventId];
      if (!c) return false;
      const g = gen;
      const go = () => {
        if (g !== gen || !ctx || !st.unlocked) return;
        const def = AUDIO_EVENT[eventId];
        if (def && def.kind === 'sustain') {
          const v = startVoice(eventId, c, { type: 'audition' }, { loop: c.loop, posHint: pos, force: true });
          if (v) setTimeout(() => { stopSrc(v.src, 0.06); record({ t: simT, wall: now(), id: eventId, clip: c.clip, src: 'audition', action: 'stop' }); }, hold * 1000);
        } else startVoice(eventId, c, { type: 'audition' }, { posHint: pos, force: true });
      };
      const fire = () => { if (buffers.has(c.clip)) go(); else setTimeout(go, 400); };
      if (c.delay > 0) setTimeout(fire, c.delay * 1000); else fire();
      return true;
    },
    // play one clip (library audition) -> stop() | null
    playClip(clipId, { loop = false, volume = 1, bus = 'sfx' } = {}) {
      if (!ctx || !st.unlocked || !buffers.has(clipId)) return null;
      const v = startVoice('clip', { clip: clipId, volume, maxDistance: 0, pitchJitter: 0 }, { type: 'audition' }, { loop, bus, force: true });
      return v ? () => stopSrc(v.src, 0.03) : null;
    },
    hasClip(clipId) { return buffers.has(clipId); },
    // FX2 (docs/FX2.md): procedural cue without a clip. build(ctx, out, when) starts its own nodes into `out` (a voice
    // gain on the sfx bus, so master / sfx / mute apply) and returns its length in s. Same gesture / mute / voice rules
    // and the same log as a clip play (id 'fx2.<cue>', clip null, t = the sim time the caller passes).
    synth(id, build, { gain = 1, t = null } = {}) {
      const base = { t: +(typeof t === 'number' ? t : simT).toFixed(4), f0: +frameT0.toFixed(4), wall: now(), id, clip: null, src: 'fx2' };
      if (!ctx || !st.unlocked) { st.skipped++; record({ ...base, action: 'skip', reason: 'locked' }); return false; }
      if (isMuted) { st.skipped++; record({ ...base, action: 'skip', reason: 'muted' }); return false; }
      if (synthVoices >= MAX_SYNTH_VOICES) { st.skipped++; record({ ...base, action: 'skip', reason: 'voices' }); return false; }
      try {
        const g = ctx.createGain();
        g.gain.value = gain;
        g.connect(sfxBus);
        const len = Math.max(0.05, Math.min(3, +build(ctx, g, ctx.currentTime) || 0.5));
        synthVoices++; st.played++;
        setTimeout(() => { synthVoices = Math.max(0, synthVoices - 1); try { g.disconnect(); } catch { /* gone */ } }, len * 1000 + 20);
        record({ ...base, action: 'play', gain: +gain.toFixed(4), len: +len.toFixed(3) });
        return true;
      } catch (e) { err(e); return false; }
    },
    setLevel(lv) {
      const prev = cfg.bgm;
      cfg = effectiveAudio(lv);
      if (muted == null) isMuted = cfg.mute;
      applyGains();
      const b = cfg.bgm;
      if (bgm && (b.clip !== prev.clip || b.loop !== prev.loop || !b.enabled || !(cfg.music > 0))) stopMusic();
      else if (bgm && bgm.gain && ctx) { try { bgm.gain.gain.setTargetAtTime(b.volume, ctx.currentTime, 0.05); } catch { /* gone */ } }
      startMusic();
      reconcile();
    },
    // replace the clip set (a clip was processed / the variant changed): stale decodes are dropped by the generation token
    setAssets(a) {
      sounds = (a && a.sounds) || {};
      gen++; assetGen++; st.gen = gen;
      for (const s of sustained.values()) stopSrc(s.src, 0.03);
      sustained.clear();
      stopMusic();
      buffers.clear(); loopBuffers.clear();
      st.decoded = 0; st.failed = [];
      if (ctx) decodeAll(); else if (wanted && has()) this.unlock();
    },
    // legacy juice.audio {master, sfx, music} (kept for old callers; level.audio wins through setLevel)
    setVolumes(v) {
      if (v) for (const k of ['master', 'sfx', 'music']) if (typeof v[k] === 'number' && (!level || !level.audio)) cfg[k] = v[k];
      applyGains();
      if (!(cfg.music > 0)) stopMusic(); else startMusic();
    },
    // AUDIO-R8: mute stops the loops (sustain state is kept, so unmute restarts the ones still active)
    setMuted(m) {
      isMuted = !!m; applyGains();
      if (isMuted) { for (const [key, s] of sustained) { stopSrc(s.src, 0.03); record({ t: +simT.toFixed(4), wall: now(), id: s.eventId, clip: null, src: 'mute', action: 'stop', key }); } sustained.clear(); }
      else reconcile();
    },
    get muted() { return isMuted; },
    suspend() { hostPaused = true; syncRunning(); },
    resume() { hostPaused = false; syncRunning(); },
    // restart / seek: new sim state -> stop sustained voices, drop delayed sounds and cooldowns
    reset() {
      gen++; st.gen = gen;
      stopAllSustained('reset');
      delayed = [];
      lastPlay.clear();
      simT = 0; frameT0 = 0;
    },
    stopAll() { stopAllSustained('stopAll'); delayed = []; },
    onPlay(fn) { playListeners.add(fn); return () => playListeners.delete(fn); },
    log() { return log.slice(); },
    clearLog() { log.length = 0; },
    sustainedKeys() { return [...sustained.keys()]; },
    state() {
      return { ...st, enabled: has(), ctxState: ctx ? ctx.state : 'none', buffers: buffers.size, music: !!bgm, muted: isMuted, hostPaused,
        hidden: hidden(), sustained: sustained.size, delayed: delayed.length, gesture: gestureNow() };
    },
    get context() { return ctx; },
    destroy() {
      gen++; assetGen++;
      armed.delete(doUnlock);
      if (typeof document !== 'undefined' && document.removeEventListener) document.removeEventListener('visibilitychange', onVis);
      try { stopMusic(); for (const s of sustained.values()) stopSrc(s.src); if (ctx && ctx.close) ctx.close(); } catch (e) { err(e); }
      sustained.clear();
      ctx = null;
    },
  };
}
