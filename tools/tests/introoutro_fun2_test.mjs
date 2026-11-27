// Node test: preset 'fun2' (Vui nhộn 2): expansion, PAOutroCamera pose + reveal lists per map, 'fun' left byte-identical.
// Run: node tools/lane.mjs -- node tools/tests/introoutro_fun2_test.mjs
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { expandOutroFx } from '../../src/shared/outrofx.js';
import { resolvePreset, BUILTIN_IDS } from '../../src/shared/introoutro.js';
import { BUILTIN_PRESETS } from '../../src/runtime/sequence_presets.js';
import { prepare } from '../../src/runtime/sequence_core.js';
const rd = (f) => JSON.parse(fs.readFileSync(new URL('../../' + f, import.meta.url), 'utf8'));
const lay2 = rd('data/maps/map2/map2.json').layout, lay1 = rd('data/airport_layout.json');
assert.ok(BUILTIN_PRESETS.fun2 && BUILTIN_IDS.includes('fun2') && BUILTIN_PRESETS.fun, 'fun2 registered next to fun');
// 'fun' unchanged: sha of its expansion (re-pinned when the outro Sound blocks were added)
const h = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);
assert.equal(h(expandOutroFx({ ...BUILTIN_PRESETS.fun, id: 'fun' }, { gameplay: 'airport' })), 'd00debb5ac062c26', 'fun expansion unchanged (outro Sound blocks added 2026-11-27; was 7468332a5fb024a2)');
for (const [name, layout] of [['map1', lay1], ['map2', lay2]]) {
  const level = { gameplay: 'airport', layout };
  const p = resolvePreset(level, BUILTIN_PRESETS, 'fun2');
  assert.ok(p.airport && p.intro.handover === 3 && p.intro.scenes.length > 3, name + ' intro like fun');
  const o = layout.camera.outro;
  for (const reason of ['completed', 'timeout']) {
    const tl = prepare(p, 'outro', { reason });
    const cams = tl.blocks.filter((b) => b.track === 'camera');
    const arrive = cams.find((b) => Array.isArray(b.pos));
    assert.deepEqual(arrive.pos, o.point.pos, name + ' camera pose = PAOutroCamera point'); assert.deepEqual(arrive.rot, o.point.rot); assert.equal(arrive.fov, o.fov);
    const ec = tl.blocks.find((b) => b.kind === 'endcard');
    assert.ok(ec && ec.at > arrive.at + arrive.dur, name + ' ' + reason + ' end card after arrival');
    assert.ok(tl.blocks.every((b) => !b.at || b.kind === 'endcard' || b.at < ec.at), 'blocks start before the end card');
    const rev = tl.blocks.find((b) => b.kind === 'reveal');
    const want = [o.hideOnReveal, o.showOnReveal].filter((x) => x && x.node).length;
    assert.equal(!!rev, want > 0, name + ' reveal block only when the map graph has the nodes');
    if (rev) { assert.deepEqual(rev.hide, o.hideOnReveal.node ? [o.hideOnReveal.node] : []); assert.deepEqual(rev.show, o.showOnReveal.node ? [o.showOnReveal.node] : []); }
  }
  const done = prepare(p, 'outro', { reason: 'completed' }).blocks, fx = (k) => done.filter((b) => b.fx === k);
  for (const k of ['confetti', 'fireworks', 'coins', 'stars', 'sunrays', 'rings', 'sparkle']) assert.ok(fx(k).length, 'completed has ' + k);
  assert.ok(done.some((b) => b.kind === 'caption' && b.anim === 'letters'), 'jumping letter banner');
  assert.ok(fx('confetti').every((b) => b.count <= 140) && fx('coins').every((b) => b.count <= 60));
  assert.equal(h(p), h(resolvePreset(level, BUILTIN_PRESETS, 'fun2')), 'deterministic');
  console.log('ok', name, 'reveal:', !!done.find((b) => b.kind === 'reveal'));
}
assert.ok(resolvePreset({ gameplay: 'airport' }, BUILTIN_PRESETS, 'fun2').outro.scenes.length, 'no layout: fallback pull-back still has scenes');
console.log('PASS introoutro_fun2');
