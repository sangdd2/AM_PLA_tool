// Audio processing engine (owner AUDIO, docs/AUDIO.md §4). ONE engine for the Audio Lab (audition, before/after bytes),
// the studio Preview and the export (baked once). Pure JS except the decoder:
//   probe(bytes)          header metadata of MP3 / OGG Vorbis / WAV (no decode): codec, sampleRate, channels, duration
//   decode                browser: OfflineAudioContext.decodeAudioData at the SOURCE sample rate (no resampling by the
//                         decoder); node: WAV only (no MP3/Vorbis decoder in node, so edited MP3/OGG clips need the studio)
//   processPcm            trim on sample boundaries -> mono (mean of channels) -> gain -> resample (windowed sinc, pure JS)
//   encodeWav / decodeWav PCM 16-bit (signed LE) or 8-bit (unsigned), RIFF/WAVE, odd chunk padding handled
// Clips without edits are never decoded or re-encoded: the export ships the source bytes (Original).
// Processed results are cached by content hash of the source + sanitised prefs + ENGINE_VERSION (never by id alone);
// the synchronous export path only reads that cache and reports a miss (never ships the unprocessed source instead).
import { uploadsOf } from '../shared/audio_upload.js';
import { sanitizeClipPrefs, clipNeedsProcessing, clipPrefsKey, usedClips, effectiveAudio } from '../shared/audio.js';

export const ENGINE_VERSION = 1;
export const PROCESSED_MIME = 'audio/wav';

// ---------------------------------------------------------------------------------------------------- bytes helpers
export function b64ToBytes(b64) {
  const bin = atob(b64);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}
export function bytesToB64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
// binary length of a base64 string (padding removed)
export function b64Bytes(b64) {
  if (!b64) return 0;
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return (b64.length / 4) * 3 - pad;
}
// content hash (sync, deterministic): FNV-1a 32 + djb2 + length over the base64 text
export function contentHash(str) {
  let h1 = 0x811c9dc5, h2 = 5381;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = (Math.imul(h2, 33) + c) | 0;
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0') + '-' + str.length.toString(36);
}

// ---------------------------------------------------------------------------------------------------- probe (headers)
const MP3_BR = { 1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], 2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160] };
const MP3_SR = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
function mp3Frame(b, i) {
  if (i + 4 > b.length || b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) return null;
  const ver = (b[i + 1] >> 3) & 3, layer = (b[i + 1] >> 1) & 3;
  if (ver === 1 || layer !== 1) return null;
  const bri = (b[i + 2] >> 4) & 15, sri = (b[i + 2] >> 2) & 3, pad = (b[i + 2] >> 1) & 1;
  if (bri === 0 || bri === 15 || sri === 3) return null;
  const kbps = MP3_BR[ver === 3 ? 1 : 2][bri], sr = MP3_SR[ver][sri];
  const spf = ver === 3 ? 1152 : 576;
  const len = Math.floor(((spf / 8) * kbps * 1000) / sr) + pad;
  return { len, sr, spf, kbps, channels: ((b[i + 3] >> 6) & 3) === 3 ? 1 : 2 };
}
function probeMp3(b) {
  let i = 0;
  if (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) i = 10 + ((b[6] & 0x7f) << 21 | (b[7] & 0x7f) << 14 | (b[8] & 0x7f) << 7 | (b[9] & 0x7f));
  let frames = 0, samples = 0, sr = 0, ch = 0, first = -1;
  while (i < b.length - 4) {
    const f = mp3Frame(b, i);
    if (!f || f.len < 4) { if (first < 0) { i++; continue; } break; }
    const n = mp3Frame(b, i + f.len);
    if (first < 0 && !n && i + f.len < b.length - 4) { i++; continue; } // false sync before the first real frame
    if (first < 0) first = i;
    if (frames === 0 && first === i) { const t = i + 4 + (f.spf === 1152 ? (f.channels === 1 ? 17 : 32) : (f.channels === 1 ? 9 : 17)); const tg = String.fromCharCode(b[t], b[t + 1], b[t + 2], b[t + 3]); if (tg === 'Xing' || tg === 'Info') { i += f.len; first = -2; continue; } } // Xing/Info header frame carries no audio
    frames++; samples += f.spf; sr = f.sr; ch = Math.max(ch, f.channels);
    i += f.len;
  }
  if (!frames) return null;
  return { codec: 'mp3', mime: 'audio/mpeg', sampleRate: sr, channels: ch, frames, samples, duration: samples / sr };
}
function probeOgg(b) {
  let i = 0, sr = 0, ch = 0, gran = 0, pages = 0, codec = 'vorbis', skip = 0;
  while (i + 27 <= b.length) {
    if (b[i] !== 0x4f || b[i + 1] !== 0x67 || b[i + 2] !== 0x67 || b[i + 3] !== 0x53) return null;
    const nseg = b[i + 26];
    let body = 0;
    for (let k = 0; k < nseg; k++) body += b[i + 27 + k];
    const data = i + 27 + nseg;
    if (pages === 0 && String.fromCharCode(...b.subarray(data, data + 8)) === 'OpusHead') { // Ogg Opus (RFC 7845): 48 kHz granules minus pre-skip
      codec = 'opus'; ch = b[data + 9]; skip = b[data + 10] | (b[data + 11] << 8); sr = 48000;
    } else if (pages === 0) {
      if (b[data] !== 1 || String.fromCharCode(...b.subarray(data + 1, data + 7)) !== 'vorbis') return null;
      ch = b[data + 11];
      sr = (b[data + 12] | (b[data + 13] << 8) | (b[data + 14] << 16) | (b[data + 15] << 24)) >>> 0;
    }
    const lo = (b[i + 6] | (b[i + 7] << 8) | (b[i + 8] << 16) | (b[i + 9] << 24)) >>> 0;
    const hi = (b[i + 10] | (b[i + 11] << 8) | (b[i + 12] << 16) | (b[i + 13] << 24)) >>> 0;
    if (!(lo === 0xffffffff && hi === 0xffffffff)) gran = hi * 4294967296 + lo;
    pages++;
    i = data + body;
  }
  if (!sr) return null;
  gran = Math.max(0, gran - skip);
  return { codec, mime: 'audio/ogg', sampleRate: sr, channels: ch, frames: pages, samples: gran, duration: gran / sr };
}
function riff(b) {
  const s = (o, n) => String.fromCharCode(...b.subarray(o, o + n));
  if (b.length < 12 || s(0, 4) !== 'RIFF' || s(8, 4) !== 'WAVE') return null;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let i = 12, fmt = null, data = null;
  while (i + 8 <= b.length) {
    const id = s(i, 4), size = dv.getUint32(i + 4, true);
    if (id === 'fmt ') fmt = { format: dv.getUint16(i + 8, true), channels: dv.getUint16(i + 10, true), sampleRate: dv.getUint32(i + 12, true), bits: dv.getUint16(i + 22, true) };
    else if (id === 'data') data = { offset: i + 8, size: Math.min(size, b.length - i - 8) };
    i += 8 + size + (size & 1); // RIFF chunks are word aligned
  }
  return fmt && data ? { fmt, data, dv } : null;
}
function probeWav(b) {
  const r = riff(b);
  if (!r) return null;
  const frames = Math.floor(r.data.size / (r.fmt.channels * (r.fmt.bits / 8)));
  return { codec: 'pcm' + r.fmt.bits, mime: 'audio/wav', sampleRate: r.fmt.sampleRate, channels: r.fmt.channels, bitDepth: r.fmt.bits, frames, samples: frames, duration: frames / r.fmt.sampleRate };
}
// probe(bytes) -> {codec, mime, sampleRate, channels, duration, samples, bytes, bitrate} | null
export function probe(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const r = (b[0] === 0x52 && b[1] === 0x49 ? probeWav(b) : null) || (b[0] === 0x4f && b[1] === 0x67 ? probeOgg(b) : null) || probeMp3(b);
  if (!r) return null;
  return { ...r, bytes: b.length, duration: +r.duration.toFixed(6), bitrate: r.duration > 0 ? Math.round((b.length * 8) / r.duration / 1000) : 0 };
}

// ---------------------------------------------------------------------------------------------------- WAV codec
export function encodeWav(channels, sampleRate, bitDepth = 16) {
  const nch = channels.length, frames = channels[0].length, bps = bitDepth === 8 ? 1 : 2;
  const dataSize = frames * nch * bps, pad = dataSize & 1;
  const out = new Uint8Array(44 + dataSize + pad);
  const dv = new DataView(out.buffer);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) out[o + i] = s.charCodeAt(i); };
  w(0, 'RIFF'); dv.setUint32(4, 36 + dataSize + pad, true); w(8, 'WAVE');
  w(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, nch, true);
  dv.setUint32(24, sampleRate, true); dv.setUint32(28, sampleRate * nch * bps, true); dv.setUint16(32, nch * bps, true); dv.setUint16(34, bps * 8, true);
  w(36, 'data'); dv.setUint32(40, dataSize, true);
  let o = 44, clipped = 0;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < nch; c++) {
      let v = channels[c][i];
      if (v > 1) { v = 1; clipped++; } else if (v < -1) { v = -1; clipped++; }
      if (bps === 2) { dv.setInt16(o, v < 0 ? Math.round(v * 32768) : Math.round(v * 32767), true); o += 2; }
      else { out[o++] = Math.max(0, Math.min(255, Math.round(v * 127.5 + 128))); }
    }
  }
  return { bytes: out, clipped };
}
export function decodeWav(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const r = riff(b);
  if (!r || r.fmt.format !== 1 || (r.fmt.bits !== 8 && r.fmt.bits !== 16)) throw new Error('decodeWav: PCM 8/16-bit RIFF/WAVE only');
  const nch = r.fmt.channels, bps = r.fmt.bits / 8, frames = Math.floor(r.data.size / (nch * bps));
  const ch = Array.from({ length: nch }, () => new Float32Array(frames));
  let o = r.data.offset;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < nch; c++) {
      if (bps === 2) { const v = r.dv.getInt16(o, true); ch[c][i] = v < 0 ? v / 32768 : v / 32767; o += 2; }
      else { ch[c][i] = (b[o++] - 128) / 127.5; }
    }
  }
  return { channels: ch, sampleRate: r.fmt.sampleRate };
}

// ---------------------------------------------------------------------------------------------------- PCM processing
function resample(x, from, to) {
  if (from === to) return x;
  const ratio = to / from, n = Math.max(1, Math.round(x.length * ratio));
  const cut = Math.min(1, ratio), A = 4, half = Math.ceil(A / cut);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const c = i / ratio, c0 = Math.floor(c);
    let s = 0, ws = 0;
    for (let k = c0 - half + 1; k <= c0 + half; k++) {
      if (k < 0 || k >= x.length) continue;
      const t = (c - k) * cut;
      const sinc = t === 0 ? 1 : Math.sin(Math.PI * t) / (Math.PI * t);
      const lz = Math.abs(t) < A ? (t === 0 ? 1 : Math.sin((Math.PI * t) / A) / ((Math.PI * t) / A)) : 0; // Lanczos window
      const wgt = sinc * lz;
      s += x[k] * wgt; ws += wgt;
    }
    out[i] = ws ? s / ws : 0;
  }
  return out;
}
export function pcmStats(channels) {
  let peak = 0, sum = 0, n = 0;
  for (const d of channels) for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > peak) peak = v; sum += d[i] * d[i]; n++; }
  return { peak: +peak.toFixed(5), rms: n ? +Math.sqrt(sum / n).toFixed(5) : 0 };
}
// processPcm({channels, sampleRate}, prefs) -> {channels, sampleRate}; order: trim -> mono -> gain -> resample
export function processPcm(pcm, prefs) {
  const sr = pcm.sampleRate, len = pcm.channels[0].length;
  const p = sanitizeClipPrefs(prefs, len / sr);
  let a = 0, b = len;
  if (p.trim) { a = Math.max(0, Math.min(len - 1, Math.round(p.trim[0] * sr))); b = Math.max(a + 1, Math.min(len, p.trim[1] == null ? len : Math.round(p.trim[1] * sr))); }
  let ch = pcm.channels.map((d) => d.slice(a, b));
  if (p.mono && ch.length > 1) {
    const m = new Float32Array(ch[0].length);
    for (const d of ch) for (let i = 0; i < m.length; i++) m[i] += d[i] / ch.length;
    ch = [m];
  }
  if (Math.abs(p.gain - 1) > 1e-6) for (const d of ch) for (let i = 0; i < d.length; i++) d[i] *= p.gain;
  const to = p.sampleRate || sr;
  if (to !== sr) ch = ch.map((d) => resample(d, sr, to));
  return { channels: ch, sampleRate: to };
}

// ---------------------------------------------------------------------------------------------------- decoders
// browser decoder: OfflineAudioContext at the source rate (probe) so decodeAudioData does not resample
export async function browserDecode(bytes, info) {
  const OAC = typeof globalThis !== 'undefined' && (globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext);
  if (!OAC) throw new Error('no OfflineAudioContext (processing MP3/OGG needs the studio in a browser)');
  const sr = Math.min(96000, Math.max(8000, (info && info.sampleRate) || 44100));
  const ctx = new OAC(1, 1, sr);
  const buf = await ctx.decodeAudioData(bytes.slice().buffer);
  return { channels: Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c).slice()), sampleRate: buf.sampleRate };
}
export async function defaultDecode(bytes, info) {
  if (info && info.mime === 'audio/wav') return decodeWav(bytes);
  return browserDecode(bytes, info);
}
let decoder = defaultDecode;
export function setDecoder(fn) { decoder = fn || defaultDecode; }

// ---------------------------------------------------------------------------------------------------- cache
const probes = new Map();     // srcHash -> probe (small; one per distinct source)
const done = new Map();       // key -> processed sound {mime, b64, processed:{...}}
const pending = new Map();    // key -> Promise
const errors = new Map();     // key -> message
const CACHE_MAX = 64;
const listeners = new Set();
export function onCacheChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
const notify = () => { for (const fn of listeners) { try { fn(); } catch { /* listener */ } } };

const hashes = new WeakMap(); // source object -> content hash (the b64 text is hashed once per object)
export function sourceInfo(src) {
  if (!src || !src.b64) return null;
  let h = hashes.get(src);
  if (!h) { h = contentHash(src.b64); hashes.set(src, h); }
  if (!probes.has(h)) {
    let p = null;
    try { p = probe(b64ToBytes(src.b64)); } catch { p = null; }
    probes.set(h, p ? { ...p, mime: src.mime || p.mime, hash: h } : { mime: src.mime, bytes: b64Bytes(src.b64), hash: h, duration: null });
  }
  return probes.get(h);
}
export function processKey(src, prefs) {
  const info = sourceInfo(src);
  return `${info ? info.hash : 'none'}|${clipPrefsKey(prefs, info || {})}|e${ENGINE_VERSION}`;
}
export function needsProcessing(src, prefs) {
  const info = sourceInfo(src);
  return clipNeedsProcessing(prefs, info || {});
}

// processClip(src {mime,b64}, prefs) -> Promise<{mime, b64, processed}> (cached; deduplicated while pending)
export function processClip(src, prefs) {
  const key = processKey(src, prefs);
  if (done.has(key)) return Promise.resolve(done.get(key));
  if (pending.has(key)) return pending.get(key);
  const info = sourceInfo(src);
  const job = (async () => {
    const bytes = b64ToBytes(src.b64);
    const pcm = await decoder(bytes, info);
    const p = sanitizeClipPrefs(prefs, pcm.channels[0].length / pcm.sampleRate);
    const out = processPcm(pcm, p);
    const { bytes: wav, clipped } = encodeWav(out.channels, out.sampleRate, p.bitDepth);
    const st = pcmStats(out.channels);
    const res = {
      mime: PROCESSED_MIME, b64: bytesToB64(wav),
      processed: { engine: ENGINE_VERSION, key, prefs: p, srcHash: info && info.hash, srcBytes: info ? info.bytes : b64Bytes(src.b64), srcMime: src.mime,
        bytes: wav.length, duration: +(out.channels[0].length / out.sampleRate).toFixed(5), sampleRate: out.sampleRate, channels: out.channels.length,
        bitDepth: p.bitDepth, peak: st.peak, rms: st.rms, clipped },
    };
    if (done.size >= CACHE_MAX) done.delete(done.keys().next().value);
    done.set(key, res);
    errors.delete(key);
    return res;
  })();
  pending.set(key, job);
  job.then(() => { pending.delete(key); notify(); }, (e) => { pending.delete(key); errors.set(key, String((e && e.message) || e)); notify(); });
  return job;
}
// processed result already in the cache (sync) or null
export function getProcessed(src, prefs) { return done.get(processKey(src, prefs)) || null; }
export function processError(src, prefs) { return errors.get(processKey(src, prefs)) || null; }
export function isPending(src, prefs) { return pending.has(processKey(src, prefs)); }
export function clearCache() { done.clear(); pending.clear(); errors.clear(); notify(); }

// ---------------------------------------------------------------------------------------------------- export / preview
// withUploads(level, library) -> library plus the level's uploaded clips (level.audioUploads, docs/AUDIO.md §14). Same object when the
// level has none (untouched projects behave exactly as before). Entries are the stored objects themselves (hash / probe caches hit).
const merged = new WeakMap(); // uploads map -> {lib, out}
export function withUploads(level, library) {
  const up = uploadsOf(level);
  const ids = Object.keys(up);
  if (!ids.length) return library;
  const lib = library || { sounds: {} };
  const hit = merged.get(level.audioUploads);
  if (hit && hit.lib === lib) return hit.out;
  const out = { ...lib, sounds: { ...(lib.sounds || {}), ...up } };
  merged.set(level.audioUploads, { lib, out });
  return out;
}
// buildAudioAssets(level, library {sounds:{id:{mime,b64}}}) -> sync, cache only:
//   {audio:{schema, sounds:{id:{mime,b64,processed?}}}|null, ids, ogg, missing:[{clip, users}], notPrepared:[{clip, error}],
//    processed:[ids], bytes (binary), sourceBytes (binary of the used sources)}
export function buildAudioAssets(level, library) {
  const uploaded = Object.keys(uploadsOf(level));
  library = withUploads(level, library);
  const used = usedClips(level);
  const prefs = effectiveAudio(level).clips || {};
  const sounds = {}, missing = [], notPrepared = [], processed = [];
  let bytes = 0, sourceBytes = 0;
  const lib = (library && library.sounds) || {};
  for (const id of used.all) {
    const src = lib[id];
    if (!src) { missing.push({ clip: id, users: used.byClip[id] || [] }); continue; }
    sourceBytes += b64Bytes(src.b64);
    if (needsProcessing(src, prefs[id])) {
      const r = getProcessed(src, prefs[id]);
      if (!r) { notPrepared.push({ clip: id, error: processError(src, prefs[id]) }); continue; }
      sounds[id] = r; processed.push(id); bytes += r.processed.bytes;
    } else { sounds[id] = { mime: src.mime, b64: src.b64 }; bytes += b64Bytes(src.b64); }
  }
  const ids = Object.keys(sounds).sort();
  return {
    audio: ids.length ? { schema: 'lumbercity.audio/2', sounds: Object.fromEntries(ids.map((id) => [id, sounds[id]])) } : null,
    ids, ogg: ids.filter((id) => sounds[id].mime === 'audio/ogg'), uploads: ids.filter((id) => uploaded.includes(id)), missing, notPrepared, processed, bytes, sourceBytes, used,
  };
}
// prepareAudio(levels[], library) -> Promise: processes every edited clip the levels use (export-time async preparation)
export async function prepareAudio(levels, library) {
  const jobs = [];
  for (const level of levels) {
    const lib = (withUploads(level, library) || {}).sounds || {};
    const prefs = effectiveAudio(level).clips || {};
    for (const id of usedClips(level).all) {
      const src = lib[id];
      if (src && needsProcessing(src, prefs[id])) jobs.push(processClip(src, prefs[id]).catch((e) => ({ error: String((e && e.message) || e), clip: id })));
    }
  }
  const res = await Promise.all(jobs);
  return { processed: res.filter((r) => r && r.processed).length, errors: res.filter((r) => r && r.error) };
}
// assets for a studio preview / audition: every library clip, edited ones replaced by their processed output when ready
// (pending edits play the source and are listed in `unprocessed` so the UI can say so)
export function previewAssets(level, library) {
  library = withUploads(level, library);
  const prefs = effectiveAudio(level).clips || {};
  const sounds = {}, unprocessed = [];
  for (const [id, src] of Object.entries((library && library.sounds) || {})) {
    if (needsProcessing(src, prefs[id])) {
      const r = getProcessed(src, prefs[id]);
      if (r) sounds[id] = r; else { sounds[id] = src; unprocessed.push(id); }
    } else sounds[id] = src;
  }
  return { schema: 'lumbercity.audio/2', sounds, unprocessed };
}
