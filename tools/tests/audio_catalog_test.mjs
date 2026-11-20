#!/usr/bin/env node
// AUDIO: data/audio/catalog.json equals the real files (bytes, sha256, header-probed duration/rate/channels), embedded.json
// carries the same bytes, the catalog is up to date (pipeline/audio/catalog.mjs --check), and every catalog clip is
// traced to its Unity source. Prints the size table (budget report).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { probe } from '../../src/runtime/audio_engine.js';
import { buildCatalog } from '../../pipeline/audio/catalog.mjs';
import { AUDIO_EVENTS, BGM_DEFAULTS, AUDIO_BUDGET_BYTES, audioEventOf, bakedLoop, CLIP_LOOPS } from '../../src/shared/audio.js';
import { AIRPORT_EVENTS, createSim, createBot } from '../../src/games/airport/index.js';
import { loadGameplay as __loadGp } from '../../src/games/loader.js';
await __loadGp('airport'); // ThoMoc: register the airport gameplay + view (the exporter / studio read the registry)

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const cat = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/audio/catalog.json'), 'utf8'));
const emb = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/audio/embedded.json'), 'utf8'));
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };

// 1. every clip: bytes + sha256 of the real file, embedded bytes identical, header probe matches the catalog
let total = 0;
for (const c of cat.clips) {
  const buf = fs.readFileSync(path.join(ROOT, c.file));
  total += buf.length;
  ok(buf.length === c.bytes, `${c.id}: catalog bytes ${c.bytes} != file ${buf.length}`);
  ok(crypto.createHash('sha256').update(buf).digest('hex') === c.sha256, `${c.id}: sha256 differs`);
  ok(emb.sounds[c.id] && Buffer.from(emb.sounds[c.id].b64, 'base64').equals(buf), `${c.id}: embedded.json bytes differ`);
  ok(emb.sounds[c.id].mime === c.mime, `${c.id}: mime differs`);
  const p = probe(buf);
  ok(p && Math.abs(p.duration - (c.decodedDuration ?? c.duration)) < 1e-3 && p.sampleRate === c.sampleRate && p.channels === c.channels, `${c.id}: probe ${JSON.stringify(p)} != catalog`);
  ok(c.duration > 0.04 && c.duration < (c.category === 'music' ? 120 : 10), `${c.id}: implausible duration ${c.duration}`);
  ok(typeof c.source.unity === 'string' && c.source.unity.startsWith('Assets/SFX/'), `${c.id}: no Unity source`);
}
ok(total === cat.totals.bytes, `totals.bytes ${cat.totals.bytes} != ${total}`);
ok(Object.keys(emb.sounds).sort().join() === cat.clips.map((c) => c.id).sort().join(), 'embedded.json and catalog list different clips');

// 2. the catalog file is what the pipeline produces now (re-runnable, deterministic)
const fresh = buildCatalog();
ok(JSON.stringify(fresh.catalog, null, 1) + '\n' === fs.readFileSync(path.join(ROOT, 'data/audio/catalog.json'), 'utf8'), 'catalog.json is stale: run node pipeline/audio/catalog.mjs');
ok(fresh.problems.filter((p) => !/not found/.test(p)).length === 0, 'catalog problems: ' + fresh.problems.join('; '));

// 3. every default event clip and the bgm exist in the catalog; the bgm keeps its loop
const ids = new Set(cat.clips.map((c) => c.id));
for (const e of AUDIO_EVENTS) ok(!e.defaults.clip || ids.has(e.defaults.clip), `${e.id}: default clip ${e.defaults.clip} not in the catalog`); // ThoMoc: rows without a clip are off
ok(ids.has(BGM_DEFAULTS.clip), 'bgm clip missing');
const bgm = cat.clips.find((c) => c.id === BGM_DEFAULTS.clip);
ok(bgm.loop === true && bgm.category === 'music', 'bgm not marked as loop/music');

// 3b. FXAUDIO: every trigger is a real airport sim event (or a UI tap / start); the bgm baked loop points sit inside the file
const UI_TRIGGERS = ['start', 'ui.tap', 'unlock_open', 'cta'];
for (const e of cat.events) for (const t of e.triggers || []) ok(AIRPORT_EVENTS.includes(t) || UI_TRIGGERS.includes(t), `${e.id}: trigger ${t} is no airport sim event`);
const lp = CLIP_LOOPS[BGM_DEFAULTS.clip];
ok(lp && lp.start >= 0 && lp.end > lp.start + 5 && lp.end < lp.duration, `bgm loop points ${JSON.stringify(lp)}`);
ok(bakedLoop('bgm', bgm.decodedDuration) && !bakedLoop('bgm', bgm.decodedDuration - 0.4), 'bakedLoop must match only the shipped length');
// a bot run of the template level: which sounds the sim events fire (enabled rows only) - every enabled sim-triggered row is heard
{
  const sim = createSim({}, { seed: 1 }), bot = createBot({});
  const heard = {};
  for (let i = 0; i < 60 / 0.02 && !sim.done; i++) { bot(sim); sim.step(0.02); for (const ev of sim.drainEvents()) { const m = audioEventOf(ev); if (m) heard[m.id] = (heard[m.id] || 0) + 1; } }
  const want = AUDIO_EVENTS.filter((e) => e.defaults.enabled && e.defaults.clip && (e.triggers || []).some((t) => AIRPORT_EVENTS.includes(t)) && e.id !== 'no_slot');
  for (const e of want) ok(heard[e.id] > 0, `${e.id}: never fired in a bot run`);
  console.log('bot run sounds', JSON.stringify(heard));
}

// 4. budget table
const used = AUDIO_EVENTS.filter((e) => e.defaults.enabled && e.defaults.clip).map((e) => e.defaults.clip).concat(BGM_DEFAULTS.clip);
const usedBytes = [...new Set(used)].reduce((a, id) => a + cat.clips.find((c) => c.id === id).bytes, 0);
console.log(`library ${cat.clips.length} clips ${total} B (budget ${AUDIO_BUDGET_BYTES}); default events + bgm use ${new Set(used).size} clips ${usedBytes} B`);
for (const c of cat.clips) console.log(`  ${c.id.padEnd(16)} ${c.codec.padEnd(6)} ${String(c.bytes).padStart(6)} B ${c.duration.toFixed(3)} s ${c.sampleRate} Hz ${c.channels}ch  src ${c.source.bytes ?? '-'} B`);
ok(usedBytes <= AUDIO_BUDGET_BYTES, 'default selection over the audio budget');
console.log(`audio_catalog_test ok (${checks} checks)`);
