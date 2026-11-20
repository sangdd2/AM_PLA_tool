// preflight (CONTRACTS_V2 §6, BUILD): every preflight code is triggered by a broken fixture, the shipped template
// variants have no errors, messages are bilingual, results are cached per project object.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { preflight, scanExternal, layoutProjector } from '../../src/export/preflight.js';
import { exportPlayable } from '../../src/export/index.js';
import { nodeExportDefaults } from '../../build/playable_bundle.mjs';
import { ROOT } from '../../build/pack.mjs';
import { loadGameplay as __loadGp } from '../../src/games/loader.js';
await __loadGp('airport'); // ThoMoc: register the airport gameplay + view (the exporter / studio read the registry)

const d = nodeExportDefaults();
const load = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'data/templates/thomoc_map1.project.json'), 'utf8'));
const codes = (list) => new Set(list.map((i) => i.code));
const hit = new Set();
let n = 0;
function expect(name, list, code, severity) {
  const found = list.filter((i) => i.code === code);
  assert.ok(found.length, `${name}: expected ${code}, got ${[...codes(list)].join(', ')}`);
  if (severity) assert.ok(found.some((i) => i.severity === severity), `${name}: ${code} should be ${severity}, got ${found.map((i) => i.severity)}`);
  for (const i of found) assert.ok(i.message_vi && i.message_en && 'ref' in i, `${code}: message_vi/message_en/ref missing`);
  hit.add(code);
  n++;
}

// 0. shipped variants: no errors, bilingual, cached
{
  const p = load();
  for (const v of [null, ...p.variants.map((x) => x.id)]) {
    const list = preflight(p, v, d);
    const errs = list.filter((i) => i.severity === 'error');
    assert.equal(errs.length, 0, `${v || 'base'}: ${errs.map((e) => e.code + ' ' + e.message_en).join(' | ')}`);
    assert.ok(list.every((i) => ['error', 'warn', 'info'].includes(i.severity) && i.message_vi && i.message_en), 'severity/messages');
    expect(`${v}`, list, 'ui.not_measured', 'info');
    console.log(`${v || 'base'}: ${list.length} items (${list.filter((i) => i.severity === 'warn').length} warn, ${list.filter((i) => i.severity === 'info').length} info)`);
  }
  const t0 = Date.now();
  preflight(p, null, d);
  assert.ok(Date.now() - t0 < 50, 'cached preflight is slow');
}

// 1. missing assets
{
  const p = load();
  p.base.addedNodes = [{ id: 'x1', name: 'Ghost', model: 'no_such_model', parentId: null, pos: [0, 0, 0], rot: [0, 0, 0, 1], scale: [1, 1, 1] }];
  p.base.ui = { ...p.base.ui, theme: 'no_such_theme' };
  expect('model', preflight(p, null, d), 'asset.missing_model', 'error');
  expect('theme', preflight(p, null, d), 'asset.missing_theme', 'error');
}
{
  const p = load();
  const classic = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/themes/lumber_classic.json'), 'utf8'));
  p.themes = { broken: { ...classic, id: 'broken', components: { ...classic.components, 'hud.money': { ...classic.components['hud.money'], icon: { image: 'no_such_image', size: 40 } } } } };
  p.base.ui = { ...p.base.ui, theme: 'broken' };
  expect('ui image', preflight(p, null, d), 'asset.missing_ui', 'error');
}
{
  const assets = { ...d.assets, textures: { ...d.assets.textures } };
  const victim = d.assets.materials.materials.find((m) => m.texture && m.texture.file && assets.textures[m.texture.file]);
  delete assets.textures[victim.texture.file];
  expect('texture', preflight(load(), null, { ...d, assets }), 'asset.missing_texture', 'warn');
  const audioAssets = { ...d.audioAssets, sounds: { ...d.audioAssets.sounds } };
  delete audioAssets.sounds.cash;
  expect('audio', preflight(load(), null, { ...d, audioAssets }), 'asset.missing_audio', 'warn');
  expect('no pack', preflight(load(), null, { ...d, assets: null }), 'asset.not_checked', 'info');
  expect('no pack size', preflight(load(), null, { ...d, assets: null }), 'size.not_measured', 'info');
}

// 2. validator results (routes) + export failure
{
  const p = load();
  // a joined branch re-derives its points from the trunk, so empty a plain route
  p.base.params.rewardPerPlane = 0; // airport validator (SIM: src/games/airport/validate.js)
  const list = preflight(p, null, d);
  assert.ok(list.some((i) => i.code.startsWith('airport.') && i.severity === 'error'), 'airport error not reported');
  hit.add('airport.*');
  expect('bad variant', preflight(load(), 'no_such_variant', d), 'export.failed', 'error');
}

// 3. camera frame: a gate moved far off screen (warn, both orientations; the airport camera has no drag)
{
  const p = load();
  p.base.layout.gates[0].pos = [p.base.layout.gates[0].pos[0] + 2000, 0, p.base.layout.gates[0].pos[2]];
  const list = preflight(p, null, d);
  expect('frame', list, 'frame.outside', 'warn');
  assert.ok(list.some((i) => i.code === 'frame.outside' && i.ref.id === 'gate0' && i.ref.orientation === 'portrait'), 'frame.outside does not name the gate');
  assert.ok(!preflight(load(), null, d).some((i) => i.code === 'frame.outside'), 'template: an anchor outside the frame');
}

// 4. UI measure (createUI().measure() shape) -> ui.* codes
{
  const fake = [
    { elementId: 'cta', rect: { x: 10, y: 10, w: 30, h: 30 }, interactive: true, minTouchPx: 30, tooSmall: true, overflow: true, outsideSafe: true, occludedBy: ['money'] },
    { elementId: 'money', rect: { x: 10, y: 10, w: 100, h: 40 }, interactive: false, minTouchPx: 40, tooSmall: false, overflow: false, outsideSafe: false, occludedBy: ['cta'] },
  ];
  const list = preflight(load(), null, { ...d, measure: { portrait: fake, landscape: [] } });
  for (const c of ['ui.overflow', 'ui.touch_small', 'ui.outside_safe', 'ui.overlap']) expect('ui', list, c, 'warn');
  assert.ok(!list.some((i) => i.code === 'ui.not_measured'), 'not_measured despite a measure');
}

// 6. final page: external refs, sizes, mobile checks
{
  const good = exportPlayable(load(), { ...d }).html;
  const ext = good.replace('<div id="app"></div>', '<div id="app"></div><img src="https://cdn.example.com/x.png"><style>body{background:url(//cdn.example.com/bg.png)}</style><script>fetch("https://api.example.com/t")</script><p>see https://example.org/doc</p>');
  const list = preflight(load(), null, { ...d, html: ext });
  expect('ext', list, 'external.ref', 'error');
  assert.equal(list.filter((i) => i.code === 'external.ref').length, 3, 'expected 3 external refs');
  expect('ext url', list, 'external.url', 'info');
  // store URL of the CTA is allowed
  const p = load();
  p.base.config.ad = { ...p.base.config.ad, storeUrlAndroid: 'https://play.google.com/store/apps/details?id=x' };
  assert.equal(scanExternal(exportPlayable(p, { ...d }).html, ['https://play.google.com/store/apps/details?id=x']).refs.length, 0, 'store URL flagged');
  expect('cap', preflight(load(), null, { ...d, html: good + ' '.repeat(5.3 * 1048576) }), 'size.over_cap', 'error');
  expect('budget', preflight(load(), null, { ...d, html: good + ' '.repeat(2.6 * 1048576) }), 'size.over_budget', 'warn');
  const bare = '<!doctype html><html><head></head><body><script>document.addEventListener("mouseover",()=>{})</script></body></html>';
  const m = preflight(load(), null, { ...d, html: bare });
  expect('viewport', m, 'mobile.viewport', 'error');
  expect('touch', m, 'mobile.touch_action', 'warn');
  expect('dpr', m, 'mobile.dpr_cap', 'warn');
  expect('hover', m, 'mobile.hover_only', 'error');
  // the real page passes every mobile check
  const real = preflight(load(), null, d);
  assert.ok(!real.some((i) => i.code.startsWith('mobile.') && i.severity !== 'info'), 'real page fails a mobile check');
  assert.ok(!real.some((i) => i.code === 'external.ref'), 'real page has external refs');
}

console.log(`codes triggered (${hit.size}): ${[...hit].sort().join(', ')}`);
console.log(`preflight_test ok (${n} expectations)`);
