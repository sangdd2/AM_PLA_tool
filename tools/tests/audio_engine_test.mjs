#!/usr/bin/env node
// AUDIO engine (src/runtime/audio_engine.js), node side with known PCM:
//  WAV 8/16-bit encode/decode (header fields from the real output, odd data chunk padded), trim on sample boundaries,
//  mono downmix (phase cancellation measured), gain (+ clipping count), resample length, Original = source bytes,
//  cache by content (same id + other bytes = other key), sync export path: miss -> audio.not_prepared, after
//  prepareExportAudio -> processed marker, exact clip set; node cannot decode MP3 -> error, never the source.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from '../../src/runtime/audio_engine.js';
import { normalizeLevel } from '../../src/shared/index.js';
import { normalizeProject, resolveVariant } from '../../src/shared/project.js';
import { usedClips } from '../../src/shared/audio.js';
import { exportPlayable, prepareExportAudio, ExportError } from '../../src/export/index.js';
import { nodeExportDefaults } from '../../build/playable_bundle.mjs';
import { loadGameplay as __loadGp } from '../../src/games/loader.js';
await __loadGp('airport'); // ThoMoc: register the airport gameplay + view (the exporter / studio read the registry)

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const close = (a, b, e = 1e-3) => Math.abs(a - b) <= e;

// known PCM: 1 s, 8000 Hz, stereo; L = 0.5 sine 100 Hz, R = -L (cancels in mono)
const SR = 8000, N = 8000;
const L = new Float32Array(N), R = new Float32Array(N);
for (let i = 0; i < N; i++) { L[i] = 0.5 * Math.sin((2 * Math.PI * 100 * i) / SR); R[i] = -L[i]; }

// 1. WAV codec
for (const bits of [16, 8]) {
  const { bytes } = E.encodeWav([L, R], SR, bits);
  ok(bytes.length === 44 + N * 2 * (bits / 8), `wav ${bits}: size ${bytes.length}`);
  const p = E.probe(bytes);
  ok(p.sampleRate === SR && p.channels === 2 && p.bitDepth === bits && close(p.duration, 1), `wav ${bits} probe ${JSON.stringify(p)}`);
  const d = E.decodeWav(bytes);
  const err = Math.max(...Array.from({ length: 200 }, (_, i) => Math.abs(d.channels[0][i * 40] - L[i * 40])));
  ok(err < (bits === 16 ? 1e-4 : 0.01), `wav ${bits} roundtrip error ${err}`);
}
const odd = E.encodeWav([new Float32Array(3)], SR, 8).bytes; // 3 data bytes -> 1 pad byte
ok(odd.length === 48 && new DataView(odd.buffer).getUint32(40, true) === 3 && new DataView(odd.buffer).getUint32(4, true) === 40, 'odd chunk padding');
ok(E.decodeWav(odd).channels[0].length === 3, 'odd chunk decode');

// 2. PCM ops
const pcm = { channels: [L, R], sampleRate: SR };
const t = E.processPcm(pcm, { trim: [0.25, 0.75] });
ok(t.channels[0].length === 4000 && t.channels[0][0] === L[2000] && t.channels[0][3999] === L[5999], 'trim sample boundaries');
const m = E.processPcm(pcm, { mono: true });
ok(m.channels.length === 1 && E.pcmStats(m.channels).peak < 1e-6, 'mono of L=-R cancels (measured peak ' + E.pcmStats(m.channels).peak + ')');
const g = E.processPcm(pcm, { gain: 3 });
ok(close(E.pcmStats(g.channels).peak, 1.5, 1e-3), 'gain x3 peak 1.5');
ok(E.encodeWav(g.channels, SR, 16).clipped > 0, 'clipping counted');
const rs = E.processPcm(pcm, { sampleRate: 16000 });
ok(rs.sampleRate === 16000 && rs.channels[0].length === 16000, 'resample length');
const st0 = E.pcmStats([L]), st1 = E.pcmStats([E.processPcm({ channels: [L], sampleRate: SR }, { sampleRate: 11025 }).channels[0]]);
ok(close(st0.rms, st1.rms, 0.01), `resample keeps the level (rms ${st0.rms} -> ${st1.rms})`);

// 3. processClip on a WAV library clip (node decodes WAV), cache, Original
const wav = E.encodeWav([L], SR, 16).bytes;
const src = { mime: 'audio/wav', b64: E.bytesToB64(wav) };
ok(!E.needsProcessing(src, {}) && !E.needsProcessing(src, { trim: [0, 1] }) && !E.needsProcessing(src, { mono: true }), 'identity prefs on a mono 1 s clip need no processing');
ok(E.getProcessed(src, { gain: 0.5 }) === null, 'cold cache');
const r = await E.processClip(src, { trim: [0.1, 0.6], gain: 0.5, bitDepth: 8 });
ok(r.mime === 'audio/wav' && r.processed.bytes === 44 + 4000 && close(r.processed.duration, 0.5) && r.processed.channels === 1 && r.processed.bitDepth === 8, 'processed ' + JSON.stringify(r.processed));
ok(close(r.processed.peak, 0.25, 0.01), 'processed peak = 0.5 x 0.5');
ok(E.getProcessed(src, { trim: [0.1, 0.6], gain: 0.5, bitDepth: 8 }) === r, 'cache hit');
const other = { mime: 'audio/wav', b64: E.bytesToB64(E.encodeWav([R], SR, 16).bytes) };
ok(E.processKey(other, { gain: 0.5 }) !== E.processKey(src, { gain: 0.5 }), 'cache key depends on content');
const p1 = E.processClip(other, { gain: 0.7 }), p2 = E.processClip(other, { gain: 0.7 });
ok(p1 === p2, 'pending promise deduplicated');
await p1;

// 4. export selection: exact clips, Original bytes, processed marker, refusal on a cache miss
const defaults = nodeExportDefaults();
const lib = JSON.parse(JSON.stringify(defaults.audioAssets));
const proj = normalizeProject(JSON.parse(fs.readFileSync(path.join(ROOT, 'data/templates/thomoc_map1.project.json'), 'utf8')));
const base = normalizeLevel(resolveVariant(proj, null));
const b0 = E.buildAudioAssets(base, lib);
ok(b0.ids.join() === usedClips(base).all.join() && b0.processed.length === 0 && b0.notPrepared.length === 0, 'default selection');
ok(b0.ids.every((id) => b0.audio.sounds[id].b64 === lib.sounds[id].b64), 'Original keeps source bytes');
ok(b0.bytes === b0.sourceBytes && b0.bytes === b0.ids.reduce((a, id) => a + E.b64Bytes(lib.sounds[id].b64), 0), 'binary byte count');
// a WAV clip in the library, assigned and edited in a variant
lib.sounds.tone = src;
proj.variants[0].patch.audio = { events: { cash_collect: { clip: 'tone', volume: 0.3 } }, clips: { tone: { trim: [0, 0.25], gain: 0.8 } } };
const opts = { ...defaults, audioAssets: lib, variantId: proj.variants[0].id };
let refused = null;
try { exportPlayable(proj, opts); } catch (e) { refused = e; }
ok(refused instanceof ExportError && /audio\.not_prepared/.test(refused.message) && refused.issues[0].code === 'audio.not_prepared', 'cache miss must refuse the export: ' + (refused && refused.message));
const prep = await prepareExportAudio(proj, { variantIds: [proj.variants[0].id], audioAssets: lib });
ok(prep.processed === 1 && prep.errors.length === 0, 'prepare ' + JSON.stringify(prep));
const out = exportPlayable(proj, opts);
ok(out.report.audio.processed.join() === 'tone' && out.report.audio.ids.includes('tone') && !out.report.audio.ids.includes('cash'), 'variant export clips ' + out.report.audio.ids.join());
const media = JSON.parse(out.html.slice(out.html.indexOf('window.__LC_MEDIA__=') + 20, out.html.indexOf(';</' + 'script>', out.html.indexOf('window.__LC_MEDIA__='))));
const tone = media.audio.sounds.tone;
ok(tone.mime === 'audio/wav' && tone.processed && tone.processed.prefs.gain === 0.8 && close(E.probe(E.b64ToBytes(tone.b64)).duration, 0.25), 'processed clip in the page');
ok(Object.keys(media.audio.sounds).sort().join() === out.report.audio.ids.join(), 'page clips == report');
// MP3 edit in node: no decoder -> error, never the source
proj.variants[0].patch.audio = { clips: { cash: { gain: 0.5 } } };
const prep2 = await prepareExportAudio(proj, { variantIds: [proj.variants[0].id], audioAssets: lib });
ok(prep2.processed === 0 && prep2.errors.length === 1 && /OfflineAudioContext/.test(prep2.errors[0].error), 'node MP3 processing must fail loudly: ' + JSON.stringify(prep2));
let refused2 = null;
try { exportPlayable(proj, opts); } catch (e) { refused2 = e; }
ok(refused2 && /cash/.test(refused2.message) && /OfflineAudioContext/.test(refused2.message), 'export refuses with the decode error: ' + (refused2 && refused2.message));
console.log(`processed tone: ${tone.processed.srcBytes} B -> ${tone.processed.bytes} B; export ${out.bytes} B, audio ${out.report.audio.binaryBytes} B binary`);
console.log(`audio_engine_test ok (${checks} checks)`);
