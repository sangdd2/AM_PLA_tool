// Upload converter (docs/AUDIO.md §14): any browser-decodable file -> the Luna sound format (MP3, MPEG-1 Layer III, CBR, ID3-less
// file with a Xing "Info" + LAME tag frame so the decoder removes the encoder delay: gapless loops, no 25 ms lead-in).
// Studio only: the MP3 encoder (lamejs, LGPL-3.0) is imported here and nowhere in the playable runtime.
//   decode (WAV in pure JS, everything else OfflineAudioContext) -> trim silence / trim / mono / gain / resample -> MP3
// convertAudio(bytes, opts) is async and yields to the UI while it encodes. Node can run it for WAV input (tests).
import { Mp3Encoder } from '@breezystack/lamejs';
import { probe, defaultDecode, processPcm, pcmStats, bytesToB64, b64Bytes } from '../../runtime/audio_engine.js';
import { LUNA_MP3, UPLOAD_MAX_INPUT_BYTES, UPLOAD_MAX_SECONDS } from '../../shared/audio_upload.js';

export class ConvertError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const PEAK_TARGET = 0.891; // -1 dBFS

// resolved options for a kind ('sfx' | 'music'); invalid values fall back to the Luna default
export function convertOptions(kind, o = {}, src = {}) {
  const d = LUNA_MP3.defaults[kind === 'music' ? 'music' : 'sfx'];
  const rate = LUNA_MP3.sampleRates.includes(o.sampleRate) ? o.sampleRate : d.sampleRate;
  const auto = LUNA_MP3.sampleRates.includes(src.sampleRate) && src.sampleRate >= 32000 ? src.sampleRate : 44100;
  const t = Array.isArray(o.trim) && o.trim.length === 2 && Number.isFinite(o.trim[0]) && o.trim[0] >= 0 ? [o.trim[0], Number.isFinite(o.trim[1]) ? o.trim[1] : null] : null;
  return {
    kind: kind === 'music' ? 'music' : 'sfx',
    kbps: LUNA_MP3.bitrates.includes(o.kbps) ? o.kbps : d.kbps,
    channels: (o.channels || d.channels) === 'stereo' ? 'stereo' : 'mono',
    sampleRate: rate || auto,
    trimSilence: o.trimSilence !== false,
    normalize: o.normalize !== false,
    trim: t,
  };
}

// first / last sample above `thr` (all channels); keeps `pad` seconds of room
function silenceBounds(ch, sr, thr = 0.003, pad = 0.004) {
  const n = ch[0].length;
  let a = 0, b = n;
  const loud = (i) => { for (const d of ch) if (Math.abs(d[i]) > thr) return true; return false; };
  while (a < n && !loud(a)) a++;
  if (a >= n) return null;
  while (b > a && !loud(b - 1)) b--;
  const p = Math.round(pad * sr);
  return [Math.max(0, a - p), Math.min(n, b + p)];
}

// float PCM -> {channels, sampleRate, gain, silenceTrimmed:[a,b]|null}; the same engine step as the Audio Lab (processPcm)
export function preparePcm(pcm, opt) {
  const sr0 = pcm.sampleRate;
  let ch = pcm.channels;
  let sil = null;
  if (opt.trimSilence) {
    const b = silenceBounds(ch, sr0);
    if (b && (b[0] > 0 || b[1] < ch[0].length)) { sil = b; ch = ch.map((d) => d.slice(b[0], b[1])); }
  }
  const dur = ch[0].length / sr0;
  const out = processPcm({ channels: ch, sampleRate: sr0 }, {
    trim: opt.trim ? [Math.min(opt.trim[0], dur), opt.trim[1] == null ? dur : Math.min(opt.trim[1], dur)] : undefined,
    mono: opt.channels === 'mono', sampleRate: opt.sampleRate,
  });
  let gain = 1; // normalise AFTER the mono mix (L/R can cancel) so the final peak is exactly the target
  if (opt.normalize) {
    const peak = pcmStats(out.channels).peak;
    if (peak > 0) gain = Math.min(4, Math.max(0.25, PEAK_TARGET / peak));
    if (gain !== 1) for (const d of out.channels) for (let i = 0; i < d.length; i++) d[i] *= gain;
  }
  let channels = out.channels;
  if (opt.channels === 'stereo' && channels.length === 1) channels = [channels[0], channels[0]];
  if (channels.length > 2) channels = channels.slice(0, 2);
  return { channels, sampleRate: out.sampleRate, gain, silenceTrimmed: sil };
}

const toI16 = (f, st) => {
  const o = new Int16Array(f.length);
  for (let i = 0; i < f.length; i++) { let v = f[i]; if (v > 1) { v = 1; st.clipped++; } else if (v < -1) { v = -1; st.clipped++; } o[i] = Math.round(v * 32767); }
  return o;
};
const tick = () => new Promise((r) => setTimeout(r, 0));

// Xing/Info frame (what ffmpeg writes before the audio): frame count, byte count and the LAME tag with the encoder delay (576) and the
// end padding, so decoders trim to the exact sample count. `h` = header of the first audio frame.
function infoFrame(h, nch, kbps, sr, frames, audioBytes, samples) {
  const v1 = sr >= 32000, spf = v1 ? 1152 : 576;
  const len = Math.floor(((v1 ? 144000 : 72000) * kbps) / sr);
  const f = new Uint8Array(len);
  f.set(h.subarray(0, 4));
  f[2] &= ~2; // no padding bit
  const side = v1 ? (nch === 1 ? 17 : 32) : (nch === 1 ? 9 : 17);
  let o = 4 + side;
  const be32 = (v) => { f[o++] = (v >>> 24) & 255; f[o++] = (v >>> 16) & 255; f[o++] = (v >>> 8) & 255; f[o++] = v & 255; };
  for (const c of 'Info') f[o++] = c.charCodeAt(0);
  be32(3); be32(frames); be32(len + audioBytes); // flags: frames + bytes
  const tag = o;
  for (const c of 'LAME3.98 ') f[o++] = c.charCodeAt(0);
  f[tag + 9] = 0x01;                 // tag revision 0, method CBR
  f[tag + 20] = Math.min(255, kbps);
  const pad = Math.max(0, Math.min(4095, frames * spf - samples - 576));
  f[tag + 21] = 576 >> 4; f[tag + 22] = ((576 & 15) << 4) | (pad >> 8); f[tag + 23] = pad & 255; // encoder delay 12 bit | padding 12 bit
  const total = len + audioBytes;
  f[tag + 28] = (total >>> 24) & 255; f[tag + 29] = (total >>> 16) & 255; f[tag + 30] = (total >>> 8) & 255; f[tag + 31] = total & 255;
  return f;
}

// encodeMp3(channels (1 or 2 Float32Array), sampleRate, kbps) -> {bytes, clipped, frames}
export async function encodeMp3(channels, sampleRate, kbps) {
  const nch = channels.length >= 2 ? 2 : 1, st = { clipped: 0 };
  const enc = new Mp3Encoder(nch, sampleRate, kbps);
  const l = toI16(channels[0], st), r = nch === 2 ? toI16(channels[1], st) : null;
  const parts = [];
  const STEP = 1152 * 40;
  for (let i = 0, k = 0; i < l.length; i += STEP, k++) {
    const b = r ? enc.encodeBuffer(l.subarray(i, i + STEP), r.subarray(i, i + STEP)) : enc.encodeBuffer(l.subarray(i, i + STEP));
    if (b.length) parts.push(new Uint8Array(b));
    if (k % 8 === 7) await tick();
  }
  const fl = enc.flush();
  if (fl.length) parts.push(new Uint8Array(fl));
  const audioBytes = parts.reduce((a, p) => a + p.length, 0);
  if (!audioBytes) throw new ConvertError('empty', 'MP3 encoder produced no data');
  const audio = new Uint8Array(audioBytes);
  let o = 0;
  for (const p of parts) { audio.set(p, o); o += p.length; }
  const pr = probe(audio) || {}; // real frame count + the rate LAME chose (it lowers it itself at low bitrates: stereo < 128 kb/s, mono < 64 kb/s)
  const frames = pr.frames, outRate = pr.sampleRate || sampleRate;
  if (!frames) throw new ConvertError('empty', 'MP3 encoder output has no frames');
  const samples = Math.round((l.length * outRate) / sampleRate);
  const head = infoFrame(audio, nch, kbps, outRate, frames, audioBytes, samples);
  const out = new Uint8Array(head.length + audioBytes);
  out.set(head, 0);
  out.set(audio, head.length);
  return { bytes: out, clipped: st.clipped, frames, samples, sampleRate: outRate };
}

// decode any input: validates size and length; returns {pcm, info} (info = header probe or null)
export async function decodeInput(bytes) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (!u.length) throw new ConvertError('empty', 'empty file');
  if (u.length > UPLOAD_MAX_INPUT_BYTES) throw new ConvertError('too_large', `file ${u.length} B is over the ${UPLOAD_MAX_INPUT_BYTES} B limit`);
  let info = null;
  try { info = probe(u); } catch { info = null; }
  let pcm;
  try { pcm = await defaultDecode(u, info); } catch (e) { throw new ConvertError('decode_failed', 'cannot decode this file: ' + String((e && e.message) || e)); }
  const n = pcm.channels[0] ? pcm.channels[0].length : 0;
  if (!n) throw new ConvertError('decode_failed', 'the file decoded to 0 samples');
  const dur = n / pcm.sampleRate;
  if (dur > UPLOAD_MAX_SECONDS) throw new ConvertError('too_long', `length ${dur.toFixed(1)} s is over the ${UPLOAD_MAX_SECONDS} s limit`);
  return { pcm, info: { ...(info || {}), bytes: u.length, duration: +dur.toFixed(4), sampleRate: pcm.sampleRate, channels: pcm.channels.length, codec: (info && info.codec) || 'audio' } };
}

// convertPcm(pcm, srcInfo, kind, opts) -> {bytes, b64, options, meta, stats}
export async function convertPcm(pcm, srcInfo, kind, o = {}) {
  const opt = convertOptions(kind, o, srcInfo);
  const pre = preparePcm(pcm, opt);
  const peak0 = pcmStats(pre.channels);
  if (peak0.peak < 1e-4) throw new ConvertError('silent', 'the clip is silent');
  const enc = await encodeMp3(pre.channels, pre.sampleRate, opt.kbps);
  const duration = enc.samples / enc.sampleRate;
  const meta = {
    kind: opt.kind, codec: 'mp3', bytes: enc.bytes.length, duration: +duration.toFixed(4), sampleRate: enc.sampleRate, channels: pre.channels.length, kbps: opt.kbps,
    src: srcInfo ? { codec: srcInfo.codec, bytes: srcInfo.bytes, duration: srcInfo.duration, sampleRate: srcInfo.sampleRate, channels: srcInfo.channels } : null,
    options: { kbps: opt.kbps, channels: opt.channels, sampleRate: opt.sampleRate, trimSilence: opt.trimSilence, normalize: opt.normalize, trim: opt.trim },
  };
  return { bytes: enc.bytes, b64: bytesToB64(enc.bytes), options: opt, meta, stats: { peak: peak0.peak, rms: peak0.rms, clipped: enc.clipped, gain: +pre.gain.toFixed(3), silenceTrimmed: !!pre.silenceTrimmed } };
}

export async function convertAudio(bytes, kind, o = {}) {
  const { pcm, info } = await decodeInput(bytes);
  return { ...(await convertPcm(pcm, info, kind, o)), srcInfo: info };
}

export { b64Bytes };
