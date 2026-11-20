// OPTIMIZE core (docs/OPTIMIZE.md): presets change the real export bytes in order, the swap is idempotent and leaves the
// original untouched, tier GLBs stay valid and skinning-safe, settings are per variant.  node tools/tests/optimize_core_test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exportPlayable } from '../../src/export/index.js';
import { glbJson } from '../../src/export/pack.js';
import { resolveVariant } from '../../src/shared/project.js';
import { nodeExportDefaults } from '../../build/playable_bundle.mjs';
import { loadGameplay } from '../../src/games/loader.js';
import { optimizeSources, effectiveOpt, tiers, modelTierB64, OPT_INDEX, PRESET_IDS } from '../../src/app/optimize/opt_core.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
await loadGameplay('airport');
const d = nodeExportDefaults();
const proj = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/templates/thomoc_map1.project.json'), 'utf8'));
let n = 0;
const ok = (name) => { n++; console.log('ok -', name); };

// 1. no settings = originals (same object references)
{
  const r = optimizeSources({ assets: d.assets, audio: d.audioAssets }, proj.base);
  assert.equal(effectiveOpt(proj.base).preset, 'best');
  for (const id of Object.keys(d.assets.models)) assert.equal(r.assets.models[id], d.assets.models[id]);
  assert.equal(r.audio, d.audioAssets);
  ok('no level.optimize ships the original files');
}
// 2. presets: real export bytes light < balanced < best, every category that has a tier shrinks
const bytes = {};
for (const p of PRESET_IDS) {
  const lv = { ...proj.base, optimize: { preset: p } };
  const src = optimizeSources({ assets: d.assets, audio: d.audioAssets }, lv);
  const r = exportPlayable(lv, { ...d, assets: src.assets, audioAssets: src.audio });
  bytes[p] = r.report.sizeBreakdown;
}
assert.ok(bytes.light.total < bytes.balanced.total && bytes.balanced.total < bytes.best.total, JSON.stringify([bytes.light.total, bytes.balanced.total, bytes.best.total]));
for (const k of ['packModels', 'packTextures', 'audio']) assert.ok(bytes.light[k] < bytes.best[k], k);
console.log(`   generic html bytes: light ${bytes.light.total}, balanced ${bytes.balanced.total}, best ${bytes.best.total}`);
ok('presets order the real export bytes (light < balanced < best)');
// 3. idempotent + inputs not mutated
{
  const lv = { optimize: { preset: 'light', models: { worker: 50 } } };
  const before = d.assets.models.worker;
  const a = optimizeSources({ assets: d.assets, audio: d.audioAssets }, lv);
  const b = optimizeSources({ assets: a.assets, audio: a.audio }, lv);
  assert.deepEqual(Object.keys(a.assets.models), Object.keys(b.assets.models));
  for (const id of Object.keys(a.assets.models)) assert.equal(a.assets.models[id], b.assets.models[id]);
  assert.equal(d.assets.models.worker, before);
  assert.equal(a.assets.models.worker, modelTierB64('worker', 50));
  ok('swap is idempotent and leaves the source pack untouched; per-model override wins');
}
// 4. every tier GLB parses; skinned worker keeps joints, clips, and JOINTS/WEIGHTS per vertex
{
  const T = tiers();
  const orig = glbJson(fs.readFileSync(path.join(ROOT, 'data/models/worker.glb')));
  for (const [key, b64] of Object.entries(T.models)) {
    const j = glbJson(Buffer.from(b64, 'base64'));
    assert.ok(j.meshes.length, key);
    if (key.startsWith('worker@')) {
      assert.equal(j.skins[0].joints.length, orig.skins[0].joints.length, key + ' joints');
      assert.deepEqual(j.scenes[0].extras.lcClips, orig.scenes[0].extras.lcClips, key + ' clips');
      for (const m of j.meshes) for (const p of m.primitives) {
        const cnt = j.accessors[p.attributes.POSITION].count;
        assert.equal(j.accessors[p.attributes.JOINTS_0].count, cnt);
        assert.equal(j.accessors[p.attributes.WEIGHTS_0].count, cnt);
      }
    }
  }
  const w = OPT_INDEX.models.worker;
  assert.ok(w.skinned && w.levels[50].tris < w.tris);
  ok(`${Object.keys(T.models).length} tier GLBs parse; worker tiers keep ${orig.skins[0].joints.length} joints, clips and per-vertex skin data`);
}
// 5. per variant: a variant patch changes only that variant
{
  const p = structuredClone(proj);
  p.variants[0].patch.optimize = { preset: 'light', tex: 'orig' };
  const base = resolveVariant(p, null), v = resolveVariant(p, p.variants[0].id);
  assert.equal(effectiveOpt(base).preset, 'best');
  const e = effectiveOpt(v);
  assert.equal(e.preset, 'light'); assert.equal(e.tex, 'orig'); assert.equal(e.audio, 'light'); assert.ok(e.custom);
  ok('settings are per variant (merge-patch), tier overrides beat the preset');
}
console.log(`optimize_core_test: ${n} passed`);
