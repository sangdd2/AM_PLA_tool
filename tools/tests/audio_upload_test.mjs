#!/usr/bin/env node
// Audio upload (docs/AUDIO.md §14), node side: the converter (WAV in -> Luna MP3 out; node cannot decode MP3/OGG, the browser suite
// audio_upload_ui_test covers those), the Xing/Info + LAME tag frame, error paths, and the engine / export / preflight handling of
// level.audioUploads (clip ships once in the audio bank, never in the embedded level; no uploads = nothing changes).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from '../../src/runtime/audio_engine.js';
import { convertAudio, convertOptions, ConvertError } from '../../src/app/audio_lab/convert.js';
import { LUNA_MP3, UPLOAD_MAX_INPUT_BYTES, uploadIdFor, uploadsOf, stripUploads } from '../../src/shared/audio_upload.js';
import { normalizeProject } from '../../src/shared/project.js';
import { exportPlayable } from '../../src/export/index.js';
import { preflight } from '../../src/export/preflight.js';
import { nodeExportDefaults } from '../../build/playable_bundle.mjs';
import { loadGameplay as __loadGp } from '../../src/games/loader.js';
await __loadGp('airport'); // ThoMoc: register the airport gameplay

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const rejects = async (fn, code, m) => { try { await fn(); } catch (e) { ok(e instanceof ConvertError && e.code === code, `${m}: got ${e && e.code} ${e && e.message}`); return; } ok(false, m + ': did not throw'); };

// known input: 44.1 kHz stereo, 0.3 s silence + 1.0 s tone (L 440 Hz, R 660 Hz, peak 0.3) + 0.3 s silence
const SR = 44100, lead = Math.round(0.3 * SR), tone = SR, N = lead + tone + lead;
const L = new Float32Array(N), R = new Float32Array(N);
for (let i = 0; i < tone; i++) { L[lead + i] = 0.3 * Math.sin((2 * Math.PI * 440 * i) / SR); R[lead + i] = 0.3 * Math.sin((2 * Math.PI * 660 * i) / SR); }
const wav = E.encodeWav([L, R], SR, 16).bytes;

// 1. ids
ok(uploadIdFor('Kêu To.wav', []) === 'up_keu_to' && uploadIdFor('Kêu To.wav', ['up_keu_to']) === 'up_keu_to_2' && uploadIdFor('', []) === 'up_clip', 'upload ids');
ok(convertOptions('sfx').kbps === 128 && convertOptions('music').kbps === 64 && convertOptions('sfx').channels === 'mono' && convertOptions('music', { kbps: 77, channels: 'x' }).kbps === 64, 'Luna defaults per kind, invalid values fall back');

// 2. SFX defaults = what Luna produces: MP3, mono, source rate, CBR 128; silence trimmed; normalised to -1 dBFS
const sfx = await convertAudio(wav, 'sfx');
const p = E.probe(sfx.bytes);
ok(p.codec === 'mp3' && p.mime === 'audio/mpeg' && p.channels === 1 && p.sampleRate === 44100, 'sfx probe ' + JSON.stringify(p));
ok(Math.abs(p.bitrate - 128) <= 6 && sfx.meta.kbps === 128 && sfx.meta.channels === 1 && sfx.meta.sampleRate === 44100, `sfx bitrate ${p.bitrate}`);
ok(Math.abs(sfx.meta.duration - 1.008) < 0.02 && sfx.stats.silenceTrimmed, `silence trimmed: ${sfx.meta.duration} s (tone 1.000 s + 2 x 4 ms room)`);
ok(Math.abs(sfx.stats.peak - 0.891) < 0.01 && sfx.stats.clipped === 0, 'normalised to -1 dBFS peak ' + sfx.stats.peak);
ok(sfx.bytes.length < wav.length / 5, `smaller than the WAV (${wav.length} -> ${sfx.bytes.length})`);
// frame structure: first frame = Xing "Info" + LAME tag (encoder delay 576), no ID3; frame count in the tag = audio frames
const b = sfx.bytes, side = 17, o = 4 + side;
ok(b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && String.fromCharCode(...b.subarray(o, o + 4)) === 'Info', 'Info frame first');
const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
ok(dv.getUint32(o + 4) === 3 && dv.getUint32(o + 8) === p.frames && dv.getUint32(o + 12) === b.length, 'Info: flags 3, audio frames ' + p.frames + ', bytes ' + b.length);
const tag = o + 16, delay = (b[tag + 21] << 4) | (b[tag + 22] >> 4), pad = ((b[tag + 22] & 15) << 8) | b[tag + 23];
ok(String.fromCharCode(...b.subarray(tag, tag + 4)) === 'LAME' && delay === 576, 'LAME tag delay ' + delay);
const wantSamples = Math.round(sfx.meta.duration * 44100);
ok(Math.abs(p.frames * 1152 - 576 - pad - wantSamples) <= 6, `padding makes the decoded length exact (${p.frames}*1152-576-${pad} = ${wantSamples})`);

// 3. music defaults: mono 64 kb/s keeps the rate; stereo + trim; no silence trim / normalise
const music = await convertAudio(wav, 'music', { trimSilence: false, normalize: false });
const pm = E.probe(music.bytes);
ok(pm.channels === 1 && pm.sampleRate === 44100 && Math.abs(pm.bitrate - 64) <= 4 && Math.abs(music.meta.duration - 1.6) < 0.01 && music.stats.gain === 1, 'music ' + JSON.stringify(pm));
const st = await convertAudio(wav, 'music', { channels: 'stereo', kbps: 128, trim: [0.3, 0.8] });
const ps = E.probe(st.bytes);
ok(ps.channels === 2 && ps.sampleRate === 44100 && Math.abs(st.meta.duration - 0.5) < 0.02 && Math.abs(ps.bitrate - 128) <= 6, 'stereo 128 + trim ' + JSON.stringify(ps));
const low = await convertAudio(wav, 'sfx', { kbps: 48 }); // LAME lowers the rate itself at 48 kb/s mono: reported as it is in the file
ok(low.meta.sampleRate === E.probe(low.bytes).sampleRate && low.meta.sampleRate < 44100 && low.bytes.length < sfx.bytes.length / 2, 'low bitrate: real rate reported ' + low.meta.sampleRate);
const rs = await convertAudio(wav, 'sfx', { sampleRate: 22050, kbps: 64 });
ok(E.probe(rs.bytes).sampleRate === 22050, '22.05 kHz');

// 4. errors
await rejects(() => convertAudio(new Uint8Array(0), 'sfx'), 'empty', 'empty file');
await rejects(() => convertAudio(new Uint8Array(UPLOAD_MAX_INPUT_BYTES + 1), 'sfx'), 'too_large', '> 10 MB');
await rejects(() => convertAudio(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]), 'sfx'), 'decode_failed', 'garbage');
await rejects(() => convertAudio(E.encodeWav([new Float32Array(8000)], 8000, 16).bytes, 'sfx'), 'silent', 'silent clip');
await rejects(() => convertAudio(E.encodeWav([new Float32Array(8000 * 181).fill(0.1)], 8000, 8).bytes, 'sfx'), 'too_long', '> 180 s');

// 5. engine: library + uploads, bank, Original bytes
const defaults = nodeExportDefaults();
const lib = JSON.parse(JSON.stringify(defaults.audioAssets));
const id = 'up_test';
const entry = { mime: 'audio/mpeg', b64: sfx.b64, meta: { ...sfx.meta, name: 'Test' } };
const proj = normalizeProject(JSON.parse(fs.readFileSync(path.join(ROOT, 'data/templates/thomoc_map1.project.json'), 'utf8')));
const vid = proj.variants[0].id;
ok(E.withUploads({}, lib) === lib && E.withUploads({ audioUploads: {} }, lib) === lib, 'no uploads = same library object');
ok(Object.keys(uploadsOf({ audioUploads: { bad: entry, [id]: entry, up_x: { mime: 'audio/mpeg' } } })).join() === id, 'only valid uploads count');
proj.variants[0].patch.audioUploads = { [id]: entry };
proj.variants[0].patch.audio = { events: { 'cash_collect': { clip: id, volume: 0.8 } }, bgm: { clip: id } };
const out = exportPlayable(proj, { ...defaults, audioAssets: lib, variantId: vid });
const media = JSON.parse(out.html.slice(out.html.indexOf('window.__LC_MEDIA__=') + 20, out.html.indexOf(';</' + 'script>', out.html.indexOf('window.__LC_MEDIA__='))));
const shipped = media.audio.sounds[id];
ok(shipped && shipped.mime === 'audio/mpeg' && shipped.b64 === sfx.b64 && !shipped.processed, 'upload ships its own bytes (no re-encode)');
ok(out.report.audio.ids.includes(id) && out.report.audio.binaryBytes >= sfx.bytes.length, 'report lists the upload');
ok(out.html.split(sfx.b64.slice(0, 200)).length === 2, 'the clip bytes are in the page exactly once (audio bank only)');
ok(!/audioUploads/.test(out.html), 'embedded level carries no audioUploads');
const plain = { a: 1 };
ok(stripUploads(plain) === plain && !('audioUploads' in stripUploads({ audioUploads: {}, a: 1 })), 'stripUploads: same object without uploads');
// an unused upload (no event / bgm points at it) is not exported
delete proj.variants[0].patch.audio;
const out2 = exportPlayable(proj, { ...defaults, audioAssets: lib, variantId: vid });
ok(!out2.report.audio.ids.includes(id) && !/audioUploads/.test(out2.html), 'unused upload not shipped');
// a project with no uploads exports exactly as before
const clean = normalizeProject(JSON.parse(fs.readFileSync(path.join(ROOT, 'data/templates/thomoc_map1.project.json'), 'utf8')));
const a1 = exportPlayable(clean, { ...defaults, audioAssets: lib, variantId: clean.variants[0].id }).html;
const a2 = exportPlayable(clean, { ...defaults, variantId: clean.variants[0].id }).html;
ok(a1 === a2, 'no uploads: identical export');

// 6. preflight: valid upload 0 issues of its own; a non-MP3 "upload" is flagged
proj.variants[0].patch.audio = { events: { 'cash_collect': { clip: id, volume: 0.8 } } };
const pf = preflight(proj, vid, { ...defaults, audioAssets: lib, network: 'luna' });
const pfi = (pf.issues || pf).filter((i) => /audio\./.test(i.code));
ok(!pfi.some((i) => i.severity === 'error') && !pfi.some((i) => i.code === 'audio.upload_format'), 'valid upload passes preflight: ' + JSON.stringify(pfi.map((i) => i.code)));
const proj2 = normalizeProject(JSON.parse(JSON.stringify(proj))); // preflight caches per input object
proj2.variants[0].patch.audioUploads = { [id]: { mime: 'audio/mpeg', b64: E.bytesToB64(new Uint8Array(400).fill(7)), meta: {} } };
const pf2 = preflight(proj2, vid, { ...defaults, audioAssets: lib, network: 'luna' });
ok((pf2.issues || pf2).some((i) => i.code === 'audio.upload_format'), 'garbage MP3 upload flagged');

console.log(`sfx ${wav.length} B wav -> ${sfx.bytes.length} B mp3 (${p.bitrate} kb/s), music mono ${music.bytes.length} B, stereo ${st.bytes.length} B`);
console.log(`audio_upload_test ok (${checks} checks)`);
