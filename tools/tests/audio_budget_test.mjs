#!/usr/bin/env node
// AUDIO size budget report (before / after), measured on real exports of the default template (node exporter):
//   before = the V2 policy (every library clip shipped: 11 SFX + bgm, the bytes of data/audio/embedded.json),
//   after  = clips referenced by enabled events + bgm of each resolved variant (src/shared/audio.js usedClips).
// Binary bytes are decoded base64 lengths; page bytes are the JSON the page carries (report.sizeBreakdown.audio).
// Writes data/audio/size_report.json. Fails when a variant is over AUDIO_BUDGET_BYTES.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exportPlayable } from '../../src/export/index.js';
import { nodeExportDefaults } from '../../build/playable_bundle.mjs';
import { AUDIO_BUDGET_BYTES } from '../../src/shared/audio.js';
import { b64Bytes } from '../../src/runtime/audio_engine.js';
import { loadGameplay as __loadGp } from '../../src/games/loader.js';
await __loadGp('airport'); // ThoMoc: register the airport gameplay + view (the exporter / studio read the registry)

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const d = nodeExportDefaults();
const lib = d.audioAssets;
const project = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/templates/thomoc_map1.project.json'), 'utf8'));
const allIds = Object.keys(lib.sounds).sort();
const before = {
  clips: allIds.length,
  binaryBytes: allIds.reduce((a, id) => a + b64Bytes(lib.sounds[id].b64), 0),
  pageBytes: Buffer.byteLength(JSON.stringify({ schema: lib.schema, volumes: lib.volumes, sounds: lib.sounds })),
  ogg: allIds.filter((id) => lib.sounds[id].mime === 'audio/ogg'),
};
const after = {};
for (const v of [null, ...project.variants.map((x) => x.id)]) {
  const r = exportPlayable(project, { ...d, variantId: v });
  const silent = exportPlayable(project, { ...d, variantId: v, audio: false });
  after[v || 'base'] = { clips: r.report.audio.ids, binaryBytes: r.report.audio.binaryBytes, pageBytes: r.report.sizeBreakdown.audio, ogg: r.report.audio.ogg,
    htmlBytes: r.bytes, htmlBytesNoAudio: silent.bytes };
  assert.ok(r.report.audio.binaryBytes <= AUDIO_BUDGET_BYTES, `${v || 'base'} over the audio budget`);
}
const base = after.base;
const report = {
  schema: 'lumbercity.audiosize/1', generator: 'tools/tests/audio_budget_test.mjs', budgetBinaryBytes: AUDIO_BUDGET_BYTES, before, after,
  delta: { binaryBytes: base.binaryBytes - before.binaryBytes, pageBytes: base.pageBytes - before.pageBytes, pct: +(((base.binaryBytes - before.binaryBytes) / before.binaryBytes) * 100).toFixed(1) },
  note: 'No clip is re-encoded by default (Original = source bytes). Edited clips become PCM WAV, usually larger: see data/audio/measure.json processing.',
};
fs.writeFileSync(path.join(ROOT, 'data/audio/size_report.json'), JSON.stringify(report, null, 1) + '\n');
console.log(`before (all ${before.clips} clips): ${before.binaryBytes} B binary, ${before.pageBytes} B in the page`);
for (const [k, x] of Object.entries(after)) console.log(`after ${k}: ${x.clips.length} clips ${x.binaryBytes} B binary, ${x.pageBytes} B in the page, html ${x.htmlBytes} B (no audio ${x.htmlBytesNoAudio})`);
console.log(`delta base: ${report.delta.binaryBytes} B binary (${report.delta.pct} %), ${report.delta.pageBytes} B page`);
console.log('audio_budget_test ok');
