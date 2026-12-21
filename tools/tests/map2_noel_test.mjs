// Map_02_Noel: derived from Map_02 (no data copy), gameplay identical, decoration only in level.noel / noel:* nodes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerMapBundle, mapBaseLevel, mapEnv, MAPS } from '../../src/shared/maps.js';
import { makeMap2Noel, NOEL_ID, NOEL_NODES } from '../../src/shared/map2_noel.js';
import { applyMergePatch } from '../../src/shared/project.js';
import { noelConfig } from '../../src/runtime/noel.js';

const b2 = JSON.parse(fs.readFileSync(new URL('../../data/maps/map2/map2.json', import.meta.url), 'utf8'));
registerMapBundle('map2', b2);
const bn = makeMap2Noel(b2);
registerMapBundle(NOEL_ID, bn);
assert.ok(MAPS.some((m) => m.id === NOEL_ID));
assert.equal(bn.sceneGraph, b2.sceneGraph); assert.equal(bn.layout, b2.layout); assert.equal(bn.models, b2.models);

const base = { name: 'x', params: { a: 1 }, view: {}, sceneOverrides: { z: 1 }, addedNodes: [] };
const l2 = mapBaseLevel(base, 'map2', applyMergePatch), ln = mapBaseLevel(base, NOEL_ID, applyMergePatch);
assert.deepEqual(ln.layout, l2.layout); assert.deepEqual(ln.params, l2.params); assert.deepEqual(ln.view, l2.view);
assert.equal(ln.noel.enabled, true); assert.equal(l2.noel, undefined);
assert.deepEqual(ln.addedNodes.map((n) => n.id), NOEL_NODES.map((n) => n.id));
assert.equal(new Set(ln.addedNodes.map((n) => n.id)).size, ln.addedNodes.length, 'unique ids');
assert.ok(ln.addedNodes.every((n) => n.model.startsWith('noel:')));
assert.equal(ln.sceneOverrides['#h9d7ee6d22d'].hidden, true, 'M5_tower (1) hidden');
assert.ok(b2.sceneGraph.nodes.some((n) => n.i === '#h9d7ee6d22d' && n.n === 'M5_tower (1)'), 'tower id exists');
assert.ok(ln.addedNodes.some((n) => n.id === 'noel_maintree'));
assert.equal(ln.noel.workers.enabled, true);
assert.equal(mapEnv({ models: [] }, NOEL_ID).graph, b2.sceneGraph);

assert.equal(ln.noel.warm.enabled, true);
assert.ok(noelConfig(ln).warm && noelConfig(ln).warm.sunIntensity > 0, 'warm light on by default');
assert.equal(noelConfig({ noel: { warm: { enabled: false } } }).warm, null);
assert.equal(noelConfig(l2), null);
assert.equal(noelConfig({ noel: { enabled: false } }), null);
const c = noelConfig({ noel: { snow: { enabled: false }, trees: { star: false } } });
assert.equal(c.snow, null); assert.equal(c.trees.star, false); assert.ok(c.buildings && c.planes);
console.log('map2_noel_test ok');
// GPA-1172 panel edits (src/shared/noel_ops.js): level fields change exactly as the panel promises
{
  const { setNoel, setSign, hasSign, setCta, setActivePreset, setIntroTitle } = await import('../../src/shared/noel_ops.js');
  await import('../../src/runtime/sequence_presets.js');
  const { resolvePreset } = await import('../../src/shared/introoutro.js');
  const l = structuredClone(ln);
  setNoel(l, 'snow', 'count', 300); assert.equal(noelConfig(l).snow.count, 300);
  setNoel(l, 'warm', 'enabled', false); assert.equal(noelConfig(l).warm, null);
  setNoel(l, null, 'enabled', false); assert.equal(noelConfig(l), null);
  assert.ok(hasSign(l)); setSign(l, false); assert.ok(!hasSign(l)); setSign(l, true); assert.ok(hasSign(l));
  setCta(l, 'ctaText', 'Go'); assert.equal(l.config.ad.ctaText, 'Go');
  assert.ok(resolvePreset(ln).intro.scenes.length > 0, 'map2noel intro has scenes');
  setIntroTitle(l, 'Hi'); assert.equal(resolvePreset(l).intro.scenes.find((s) => s.kind === 'caption').text.en, 'Hi');
  setActivePreset(l, 'fun'); assert.equal(l.introOutro.active, 'fun');
  console.log('noel panel ops ok');
}
