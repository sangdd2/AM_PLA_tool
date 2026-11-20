#!/usr/bin/env node
// Audio conversion for ThoMoc Studio (owner UI/AUDIO/FX, docs/AUDIO.md). Reads Unity Assets/SFX (READ-ONLY) and writes:
//   data/audio/<id>.mp3        mono MP3 (22.05 kHz; SFX 40 kbps, BGM 32 kbps), silence-trimmed, short fades, BGM = baked loop
//   data/audio/index.json      {schema, generator, encoder, budget, total, totalSfx, sounds:[{id, unity, file, mime, bytes, srcBytes,
//                                duration, srcDuration, trim:[s,e], channels, sampleRate, bitrate, volume, role, loop, loopStart, loopEnd, peak, rms}]}
//   data/audio/embedded.json   {schema, volumes:{id: vol}, sounds:{id: {mime, b64}}}  (what the export ships / tests feed the runtime)
//   data/audio/catalog.json    via ./catalog.mjs (events -> clips table)
// No ffmpeg on this machine: decode + resample + downmix run in Chrome (OfflineAudioContext, playwright-core), the MP3 is
// encoded there with the vendored lamejs 1.2.1 (pipeline/audio/vendor, LGPL-3.0, build tool only, never shipped).
//   node pipeline/audio/convert_audio.mjs [--unity "/home/sangdd/Game/Tho Moc"] [--chrome /usr/bin/google-chrome]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { writeCatalog } from './catalog.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const UNITY = arg('--unity', path.resolve(ROOT, '..', '..'));
const CHROME = arg('--chrome', '/usr/bin/google-chrome');
const OUT = path.join(ROOT, 'data/audio');
export const BUDGET = 150000;
const SR = 22050;

// id, Unity file, role, Unity volume, max seconds, kbps, {loop}
// Map4.unity wires only two AudioSources (GameObject "BGM"): the BGM loop and PAMoneyWalletUI.coinFlySound. The other clips are
// the project's Assets/SFX files the Map_1 airport events reuse (see catalog.mjs EVENTS: `unity.wired` says which).
export const SOUNDS = [
  ['cash', 'sfx_cash fly.mp3', 'coins fly to the wallet (Map4: PAMoneyWalletUI.coinFlySound, played 0.85 s after PlaneCollected)', 1, 1.6, 40],
  ['tap', 'sfx_button tap.mp3', 'button / plane tap (Assets/SFX, not wired in Map4)', 1, 0.5, 40],
  ['takeoff', 'sfx_takeoff.mp3', 'plane takes off / leaves the gate (Assets/SFX, not wired in Map4)', 0.9, 2.0, 40],
  ['landing', 'sfx_landing.mp3', 'plane arrives / parks (Assets/SFX, not wired in Map4)', 0.8, 1.6, 40],
  ['unlock', 'sfx_Unlock Slot.mp3', 'parking slot / gate unlocked (Assets/SFX, not wired in Map4: PAGateUIBridge.unlockSound = None)', 1, 1.6, 40],
  ['upgrade', 'sfx_Upgrade Building 2.mp3', 'big unlock / goal / end card fanfare (Assets/SFX, not wired in Map4)', 1, 2.4, 40],
  ['upgrade_short', 'sfx_Upgrade Building.mp3', 'short sparkle (fuel done / gate ready) (Assets/SFX, not wired in Map4)', 0.8, 1.2, 40],
  ['sad', 'sfx_sad_bubble_chat.mp3', 'no free parking slot: angry emoji bubble (Assets/SFX, not wired in Map4)', 0.8, 1.2, 40],
  ['bgm', 'BGM Countryside.mp3', 'background music loop (Map4: AudioSource "BGM", volume 0.5, loop, playOnAwake)', 0.5, 12, 32, { loop: true }],
];

// Runs in the page: decode -> mono 22.05 kHz -> trim / loop -> fades -> lamejs MP3. Returns base64 + measurements.
export async function processInPage({ b64, maxSec, kbps, loop, sr }) {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const src = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(bytes.buffer.slice(0));
  // resample + downmix (equal sum / channels; the Unity files are mono or near-mono, no phase cancellation measured below)
  const n = Math.ceil(src.duration * sr);
  const ctx = new OfflineAudioContext(1, n, sr);
  const node = ctx.createBufferSource(); node.buffer = src; node.connect(ctx.destination); node.start();
  let x = (await ctx.startRendering()).getChannelData(0);
  const srcPeak = Math.max(...Array.from({ length: src.numberOfChannels }, (_, c) => src.getChannelData(c).reduce((m, v) => Math.max(m, Math.abs(v)), 0)));
  let start = 0, end = x.length, loopInfo = null;
  if (!loop) {
    const thr = 0.004; // about -48 dBFS
    while (start < end && Math.abs(x[start]) < thr) start++;
    while (end > start && Math.abs(x[end - 1]) < thr) end--;
    start = Math.max(0, start - Math.round(0.005 * sr));
    end = Math.min(x.length, end + Math.round(0.02 * sr), start + Math.round(maxSec * sr));
    x = x.slice(start, end);
    const fi = Math.min(x.length, Math.round(0.003 * sr)), fo = Math.min(x.length, Math.round((end - start >= maxSec * sr - 1 ? 0.08 : 0.015) * sr));
    for (let i = 0; i < fi; i++) x[i] *= i / fi;
    for (let i = 0; i < fo; i++) x[x.length - 1 - i] *= i / fo;
  } else {
    // loop length in [0.8, 1] x maxSec whose energy envelope at the cut best matches the start; then an equal-power crossfade of
    // the X samples after the cut into the head, so sample L-1 runs into sample 0 continuously.
    const hop = Math.round(0.02 * sr), env = [];
    for (let i = 0; i + hop <= x.length; i += hop) { let s = 0; for (let k = 0; k < hop; k++) s += x[i + k] * x[i + k]; env.push(Math.sqrt(s / hop)); }
    const win = Math.round(2 / 0.02); let best = -1e9, bestL = maxSec;
    for (let L = Math.round(maxSec * 0.8 / 0.02); L <= Math.round(maxSec / 0.02) && L + win < env.length; L++) {
      let s = 0; for (let k = 0; k < win; k++) s -= Math.abs(env[k] - env[L + k]);
      if (s > best) { best = s; bestL = L * 0.02; }
    }
    const L = Math.round(bestL * sr), X = Math.round(0.4 * sr), out = x.slice(0, L);
    for (let k = 0; k < X; k++) { const t = k / X; out[k] = x[k] * Math.sin(t * Math.PI / 2) + x[L + k] * Math.cos(t * Math.PI / 2); }
    x = out; end = L; loopInfo = { cut: bestL, crossfade: 0.4 };
  }
  let peak = 0, sum = 0; for (const v of x) { peak = Math.max(peak, Math.abs(v)); sum += v * v; }
  const k = peak > 0.989 ? 0.989 / peak : 1; // only prevents clipping in the 16-bit PCM handed to the encoder
  const pcm = new Int16Array(x.length); for (let i = 0; i < x.length; i++) pcm[i] = Math.max(-32768, Math.min(32767, Math.round(x[i] * k * 32767)));
  const enc = new lamejs.Mp3Encoder(1, sr, kbps), parts = [];
  for (let i = 0; i < pcm.length; i += 1152) { const p = enc.encodeBuffer(pcm.subarray(i, i + 1152)); if (p.length) parts.push(p); }
  const fl = enc.flush(); if (fl.length) parts.push(fl);
  const mp3 = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let o = 0; for (const p of parts) { mp3.set(p, o); o += p.length; }
  // decode the result once to report what a browser gets (duration includes the encoder delay / padding)
  const back = await new OfflineAudioContext(1, 1, sr).decodeAudioData(mp3.buffer.slice(0));
  let s = ''; for (let i = 0; i < mp3.length; i += 0x8000) s += String.fromCharCode.apply(null, mp3.subarray(i, i + 0x8000));
  return { b64: btoa(s), srcDuration: src.duration, srcChannels: src.numberOfChannels, srcPeak, trim: [start / sr, end / sr], samples: x.length,
    peak: peak * k, rms: Math.sqrt(sum / Math.max(1, x.length)) * k, decodedDuration: back.duration, loopInfo };
}

async function main() {
  const browser = await chromium.launch({ executablePath: CHROME, headless: true });
  const page = await browser.newPage();
  await page.addScriptTag({ path: path.join(ROOT, 'pipeline/audio/vendor/lame.min.js') });
  fs.mkdirSync(OUT, { recursive: true });
  const sounds = [];
  for (const [id, file, role, volume, maxSec, kbps, opt = {}] of SOUNDS) {
    const unity = 'Assets/SFX/' + file, srcFile = path.join(UNITY, unity);
    if (!fs.existsSync(srcFile)) { console.warn('missing', unity); continue; }
    const srcBuf = fs.readFileSync(srcFile);
    const r = await page.evaluate(processInPage, { b64: srcBuf.toString('base64'), maxSec, kbps, loop: !!opt.loop, sr: SR });
    const out = Buffer.from(r.b64, 'base64');
    fs.writeFileSync(path.join(OUT, id + '.mp3'), out);
    const r4 = (v) => +v.toFixed(4);
    // lamejs writes no LAME/Xing gapless tag: decoders keep its 1105-sample priming (576 + 529 decoder delay) at the head.
    const delay = 1105 / SR;
    sounds.push({
      id, unity, file: `data/audio/${id}.mp3`, mime: 'audio/mpeg', bytes: out.length, srcBytes: srcBuf.length,
      duration: r4(r.samples / SR), decodedDuration: r4(r.decodedDuration), srcDuration: r4(r.srcDuration), trim: r.trim.map(r4),
      channels: 1, srcChannels: r.srcChannels, sampleRate: SR, bitrate: kbps, volume, role, loop: !!opt.loop,
      ...(opt.loop ? { loopStart: r4(delay), loopEnd: r4(delay + r.samples / SR), loopCut: r.loopInfo.cut, loopCrossfade: r.loopInfo.crossfade } : {}),
      peak: r4(r.peak), rms: r4(r.rms),
    });
    console.log(id.padEnd(14), String(srcBuf.length).padStart(8), '->', String(out.length).padStart(6), 'B', r.trim.map((v) => v.toFixed(2)).join('-'), 's');
  }
  await browser.close();
  const total = sounds.reduce((a, s) => a + s.bytes, 0), totalSfx = sounds.filter((s) => !s.loop).reduce((a, s) => a + s.bytes, 0);
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify({
    schema: 'thomoc.audio/1', generator: 'pipeline/audio/convert_audio.mjs',
    encoder: `Chrome OfflineAudioContext decode/resample -> mono ${SR} Hz -> lamejs 1.2.1 CBR (SFX 40 kbps, BGM 32 kbps)`,
    budget: BUDGET, total, totalSfx, sounds,
  }, null, 1) + '\n');
  fs.writeFileSync(path.join(OUT, 'embedded.json'), JSON.stringify({
    schema: 'thomoc.audio/1', volumes: Object.fromEntries(sounds.map((s) => [s.id, s.volume])),
    sounds: Object.fromEntries(sounds.map((s) => [s.id, { mime: s.mime, b64: fs.readFileSync(path.join(ROOT, s.file)).toString('base64') }])),
  }));
  writeCatalog();
  console.log('total', total, 'B (sfx', totalSfx, ') budget', BUDGET, total <= BUDGET ? 'OK' : 'OVER');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main().catch((e) => { console.error(e); process.exit(1); });
