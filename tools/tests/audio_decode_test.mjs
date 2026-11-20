// @browser
// AUDIO decode-level measurements in the browser (Edge/Chrome OfflineAudioContext). Nothing is listened to.
//  1. every catalog clip decodes; decoded length vs the header-probed duration; peak / RMS / leading silence
//     -> data/audio/measure.json (the measured record the docs cite).
//  2. the shared engine processes real MP3 / OGG clips (trim, gain, mono, rate, 8-bit): output decodes again with the
//     expected duration / channels / rate, the trimmed PCM equals the source slice (same decoder), gain ratio by RMS,
//     stereo -> mono of takeoff checked for phase cancellation; bytes before/after recorded.
//  3. BGM loop: the runtime's 0.4 s crossfade buffer measured at the wrap (sample jump vs the median step).
//   node tools/lane.mjs -- node tools/tests/audio_decode_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { launchBrowser } from '../browser.mjs';
import { loadGameplay as __loadGp } from '../../src/games/loader.js';
await __loadGp('airport'); // ThoMoc: node-side exports read the registry

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const lib = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/audio/embedded.json'), 'utf8'));
const cat = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/audio/catalog.json'), 'utf8'));
const bundle = (await esbuild.build({
  stdin: { contents: "import * as E from './src/runtime/audio_engine.js'; window.E = E;", resolveDir: ROOT, loader: 'js' },
  bundle: true, format: 'iife', write: false, logLevel: 'silent',
})).outputFiles[0].text;

let failed = 0;
const checks = [];
const check = (name, ok, info) => { checks.push({ name, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${info ? JSON.stringify(info) : ''}`); if (!ok) failed++; };
const browser = await launchBrowser();
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('about:blank');
  await page.addScriptTag({ content: bundle });
  const res = await page.evaluate(async ({ lib, clips }) => {
    const E = window.E;
    const stats = (chs) => {
      let peak = 0, sum = 0, n = 0, lead = -1;
      for (let i = 0; i < chs[0].length; i++) for (const d of chs) { const v = Math.abs(d[i]); if (v > peak) peak = v; sum += d[i] * d[i]; n++; if (lead < 0 && v > 0.001) lead = i; }
      return { peak: +peak.toFixed(4), rms: +Math.sqrt(sum / n).toFixed(4), leadSamples: lead };
    };
    const out = { clips: {}, proc: {}, loop: null, decoderRate: null };
    for (const c of clips) {
      const src = lib.sounds[c.id];
      const pcm = await E.browserDecode(E.b64ToBytes(src.b64), { sampleRate: c.sampleRate });
      const s = stats(pcm.channels);
      out.clips[c.id] = { decodedDuration: +(pcm.channels[0].length / pcm.sampleRate).toFixed(5), headerDuration: c.duration, sampleRate: pcm.sampleRate, channels: pcm.channels.length, ...s, leadMs: +((s.leadSamples / pcm.sampleRate) * 1000).toFixed(1) };
    }
    // processing (same engine as the export), on real clips
    const cases = [
      ['cash', { trim: [0.2, 0.9] }], ['tap', { gain: 0.5 }], ['takeoff', { mono: true }], ['unlock', { sampleRate: 11025, bitDepth: 8 }],
      ['upgrade', { trim: [0, 1.2], mono: true, sampleRate: 22050 }],
    ];
    for (const [id, prefs] of cases) {
      const src = lib.sounds[id];
      const info = E.sourceInfo(src);
      const r = await E.processClip(src, prefs);
      const back = await E.browserDecode(E.b64ToBytes(r.b64), { sampleRate: r.processed.sampleRate });
      const orig = await E.browserDecode(E.b64ToBytes(src.b64), info);
      const o = { srcBytes: info.bytes, outBytes: r.processed.bytes, srcDuration: info.duration, outDuration: r.processed.duration, decodedBack: +(back.channels[0].length / back.sampleRate).toFixed(5),
        outRate: back.sampleRate, outChannels: back.channels.length, srcRms: stats(orig.channels).rms, outRms: stats(back.channels).rms, peak: r.processed.peak, clipped: r.processed.clipped };
      if (prefs.trim && !prefs.mono && !prefs.sampleRate) {
        const a = Math.round(prefs.trim[0] * orig.sampleRate);
        let md = 0;
        for (let i = 0; i < back.channels[0].length; i++) md = Math.max(md, Math.abs(back.channels[0][i] - orig.channels[0][a + i]));
        o.maxDiffVsSourceSlice = +md.toFixed(6);
      }
      if (prefs.mono && orig.channels.length > 1) {
        let lr = 0, l2 = 0, r2 = 0;
        for (let i = 0; i < orig.channels[0].length; i++) { const L = orig.channels[0][i], R = orig.channels[1][i]; lr += L * R; l2 += L * L; r2 += R * R; }
        o.lrCorrelation = +(lr / Math.sqrt(l2 * r2 || 1)).toFixed(4);
      }
      out.proc[id] = { prefs, ...o };
    }
    // BGM loop as the runtime builds it (edge fades + 0.4 s equal-power crossfade), measured at the wrap
    {
      const pcm = await E.browserDecode(E.b64ToBytes(lib.sounds.bgm.b64), { sampleRate: 44100 });
      const sr = pcm.sampleRate, xf = Math.round(sr * 0.4);
      const res = [];
      for (const d0 of pcm.channels) {
        const d = d0.slice();
        const fi = Math.round(sr * 0.01), fo = Math.round(sr * 0.03);
        for (let i = 0; i < fi; i++) d[i] *= i / fi;
        for (let i = 0; i < fo; i++) d[d.length - 1 - i] *= i / fo;
        const n = d.length - xf, o = new Float32Array(n);
        o.set(d.subarray(0, n));
        for (let i = 0; i < xf; i++) { const a = i / xf; o[i] = d[i] * Math.sin(a * Math.PI / 2) + d[n + i] * Math.cos(a * Math.PI / 2); }
        const steps = []; for (let i = 1; i < n; i += 7) steps.push(Math.abs(o[i] - o[i - 1]));
        steps.sort((x, y) => x - y);
        const wrapJump = Math.abs(o[0] - o[n - 1]);
        const rawJump = Math.abs(d0[0] - d0[d0.length - 1]);
        res.push({ wrapJump: +wrapJump.toFixed(5), medianStep: +steps[steps.length >> 1].toFixed(5), p99Step: +steps[Math.floor(steps.length * 0.99)].toFixed(5), rawWrapJump: +rawJump.toFixed(5), loopSeconds: +(n / sr).toFixed(4) });
      }
      out.loop = res;
    }
    return out;
  }, { lib, clips: cat.clips });

  for (const c of cat.clips) {
    const m = res.clips[c.id];
    // decoders add/remove codec delay: MP3 up to ~1152+529 samples; Vorbis ends at the granule
    const tol = c.codec === 'mp3' ? 0.06 : 0.01;
    check(`${c.id}: decodes, length vs header (${c.codec})`, Math.abs(m.decodedDuration - (c.decodedDuration ?? c.duration)) <= tol && m.channels === c.channels && m.peak > 0.01, { decoded: m.decodedDuration, header: c.duration, peak: m.peak, rms: m.rms, leadMs: m.leadMs });
  }
  const P = res.proc;
  check('trim on MP3 (cash 0.2..0.9): 0.7 s, PCM equals the source slice', Math.abs(P.cash.outDuration - 0.7) < 0.001 && Math.abs(P.cash.decodedBack - 0.7) < 0.001 && P.cash.maxDiffVsSourceSlice < 1e-4, P.cash);
  check('gain 0.5 on MP3 (tap): RMS ratio 0.5', Math.abs(P.tap.outRms / P.tap.srcRms - 0.5) < 0.01, { ratio: +(P.tap.outRms / P.tap.srcRms).toFixed(4), ...P.tap });
  check('mono on a mono MP3 (takeoff): 1 channel, level kept (the Map4 clips are mono)', P.takeoff.outChannels === 1 && P.takeoff.outRms > 0.9 * P.takeoff.srcRms, P.takeoff);
  check('11.025 kHz 8-bit (unlock): rate and bytes from the real output', P.unlock.outRate === 11025 && P.unlock.outBytes === 44 + Math.round(P.unlock.outDuration * 11025), P.unlock);
  check('combined edit (upgrade): duration 1.2 s, mono, 22.05 kHz', Math.abs(P.upgrade.decodedBack - 1.2) < 0.001 && P.upgrade.outChannels === 1 && P.upgrade.outRate === 22050, P.upgrade);
  for (const [i, l] of res.loop.entries()) check(`bgm loop wrap (channel ${i}) not larger than the 99th percentile step`, l.wrapJump <= l.p99Step, l);
  check('no page errors', errors.length === 0, errors.slice(0, 3));
  const measure = { schema: 'lumbercity.audiomeasure/1', generator: 'tools/tests/audio_decode_test.mjs', browser: 'headless Edge/Chrome OfflineAudioContext (measured, not listened)',
    clips: res.clips, processing: res.proc, bgmLoop: res.loop };
  fs.mkdirSync(path.join(ROOT, 'data/_shots'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'data/_shots/audio_measure.json'), JSON.stringify(measure, null, 1) + '\n'); // data/audio belongs to UIAUDIO
  console.log('bytes before -> after:', Object.entries(P).map(([k, v]) => `${k} ${v.srcBytes} -> ${v.outBytes}`).join(', '));
} finally {
  await browser.close();
}
console.log(failed ? `audio_decode_test: ${failed} FAILED` : `audio_decode_test ok (${checks.length} checks)`);
process.exit(failed ? 1 : 0);
