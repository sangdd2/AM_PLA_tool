// Node test: preset 'fun3' (Vui nhộn 3 – Toàn cảnh): registered next to fun / fun2 (both byte-identical), overview camera blocks, fx caps.
// Run: node tools/lane.mjs -- node tools/tests/introoutro_fun3_test.mjs
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { expandOutroFx } from '../../src/shared/outrofx.js';
import { resolvePreset, BUILTIN_IDS } from '../../src/shared/introoutro.js';
import { BUILTIN_PRESETS } from '../../src/runtime/sequence_presets.js';
import { prepare } from '../../src/runtime/sequence_core.js';
const h = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);
const lay = JSON.parse(fs.readFileSync(new URL('../../data/maps/map2/map2.json', import.meta.url), 'utf8')).layout;
assert.ok(BUILTIN_PRESETS.fun3 && BUILTIN_IDS.includes('fun3') && BUILTIN_PRESETS.fun && BUILTIN_PRESETS.fun2, 'fun3 next to fun and fun2');
assert.equal(h(expandOutroFx({ ...BUILTIN_PRESETS.fun, id: 'fun' }, { gameplay: 'airport' })), 'd00debb5ac062c26', 'fun expansion unchanged (outro Sound blocks added 2026-11-27; was 7468332a5fb024a2)');
assert.ok(BUILTIN_PRESETS.fun3.name.en.startsWith('Fun 3 – Overview') && BUILTIN_PRESETS.fun3.name.vi.startsWith('Vui nhộn 3 – Toàn cảnh'));
for (const level of [{ gameplay: 'airport' }, { gameplay: 'airport', layout: lay }]) {
  const p = resolvePreset(level, BUILTIN_PRESETS, 'fun3');
  assert.ok(p.airport && p.intro.handover === 3 && p.intro.scenes.length > 3, 'intro like fun');
  for (const reason of ['completed', 'timeout']) {
    const tl = prepare(p, 'outro', { reason });
    const cams = tl.blocks.filter((b) => b.track === 'camera'), ec = tl.blocks.find((b) => b.kind === 'endcard');
    assert.ok(cams.some((b) => b.frame === 'all'), reason + ': overview (frame all) camera block');
    assert.ok(ec && cams.every((b) => b.at < ec.at), reason + ': end card after the camera blocks start');
    assert.ok(tl.blocks.every((b) => b.kind === 'endcard' || !b.at || b.at < ec.at));
  }
  const done = prepare(p, 'outro', { reason: 'completed' }).blocks, fx = (k) => done.filter((b) => b.fx === k);
  for (const k of ['confetti', 'fireworks', 'coins', 'stars', 'sunrays', 'rings', 'sparkle', 'beat']) assert.ok(fx(k).length, 'has ' + k);
  const yaws = done.filter((b) => b.frame === 'all').map((b) => b.yaw);
  assert.ok(Math.min(...yaws) < 0 && Math.max(...yaws) > 0, 'orbit: yaw goes from negative to positive');
  assert.ok(done.some((b) => b.kind === 'caption' && b.anim === 'letters'), 'bouncing banner');
  assert.ok(fx('confetti').every((b) => b.count <= 140) && fx('coins').every((b) => b.count <= 60));
  assert.equal(h(p), h(resolvePreset(level, BUILTIN_PRESETS, 'fun3')), 'deterministic');
}
console.log('PASS introoutro_fun3');
