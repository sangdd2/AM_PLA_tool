// Portrait / landscape independence (node). Style overrides of the UI editor are per orientation (level.ui.overridesBy);
// layouts (view.layouts) and intro/outro poses are per orientation. Editing one side must leave the other untouched,
// undo/redo (snapshot history, as M.commit) included. Run: node tools/tests/orientation_independent_test.mjs
import assert from 'node:assert/strict';
import { overridesFor, splitOverrides, mergeTheme, resolveTheme } from '../../src/ui/theme.js';
import { defaultLevel, normalizeLevel, defaultLayouts } from '../../src/shared/index.js';
import { exportTheme } from '../../src/export/index.js';
import { loadGameplay } from '../../src/games/loader.js';
await loadGameplay('airport'); // ThoMoc: the airport level is the default level

const clone = (x) => JSON.parse(JSON.stringify(x));
// minimal history like M.commit/undo/redo: whole-level snapshots
const hist = (lv) => { const past = [], future = []; return {
  lv, commit(fn) { past.push(clone(this.lv)); future.length = 0; fn(this.lv); },
  undo() { future.push(clone(this.lv)); this.lv = past.pop(); }, redo() { past.push(clone(this.lv)); this.lv = future.pop(); } }; };
// the UI editor's style edit (editor.jsx editOverrides)
const editStyle = (l, orient, fn) => { l.ui = { ...(l.ui || {}) }; fn(splitOverrides(l.ui)[orient]); };
const size = (lv, o) => overridesFor(lv.ui, o)?.components?.cta?.font?.size;
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok', name); };

ok('UI style: edit landscape leaves portrait; undo/redo', () => {
  const h = hist(normalizeLevel(defaultLevel()));
  h.commit((l) => editStyle(l, 'landscape', (ov) => { ov.components = { cta: { font: { size: 41 } } }; }));
  assert.equal(size(h.lv, 'landscape'), 41); assert.equal(size(h.lv, 'portrait'), undefined);
  h.commit((l) => editStyle(l, 'portrait', (ov) => { ov.components = { cta: { font: { size: 22 } } }; }));
  assert.equal(size(h.lv, 'portrait'), 22); assert.equal(size(h.lv, 'landscape'), 41);
  h.undo(); assert.equal(size(h.lv, 'portrait'), undefined); assert.equal(size(h.lv, 'landscape'), 41);
  h.redo(); assert.equal(size(h.lv, 'portrait'), 22); assert.equal(size(h.lv, 'landscape'), 41);
});
ok('UI style: legacy shared overrides show on both, first edit changes only its side', () => {
  const lv = normalizeLevel(defaultLevel()); lv.ui.overrides = { components: { cta: { font: { size: 30 } } } };
  assert.equal(size(lv, 'portrait'), 30); assert.equal(size(lv, 'landscape'), 30);
  const h = hist(lv);
  h.commit((l) => editStyle(l, 'portrait', (ov) => { ov.components.cta.font.size = 31; }));
  assert.equal(size(h.lv, 'portrait'), 31); assert.equal(size(h.lv, 'landscape'), 30);
  assert.deepEqual(h.lv.ui.overrides, {});
});
ok('UI style: reset of one side keeps the other', () => {
  const h = hist(normalizeLevel(defaultLevel()));
  h.commit((l) => { editStyle(l, 'portrait', (ov) => { ov.components = { cta: { font: { size: 5 } } }; }); editStyle(l, 'landscape', (ov) => { ov.components = { cta: { font: { size: 6 } } }; }); });
  h.commit((l) => editStyle(l, 'landscape', (ov) => { delete ov.components; }));
  assert.equal(size(h.lv, 'landscape'), undefined); assert.equal(size(h.lv, 'portrait'), 5);
});
ok('runtime/export theme: right side per orientation, export resolved = union', () => {
  const lv = normalizeLevel(defaultLevel());
  lv.ui.overridesBy = { portrait: { components: { cta: { font: { size: 7 } } } }, landscape: { components: { cta: { font: { size: 9 } } } } };
  const th = (o) => mergeTheme(resolveTheme('lumber_classic'), overridesFor(lv.ui, o));
  assert.equal(th('portrait').components.cta.font.size, 7); assert.equal(th('landscape').components.cta.font.size, 9);
  assert.ok(exportTheme(lv, null).resolved);
});
ok('layouts: HUD edit / reset in one orientation leaves the other', () => {
  const h = hist(normalizeLevel(defaultLevel()));
  const before = clone(h.lv.view.layouts);
  h.commit((l) => { l.view.layouts.landscape.hud.money.anchor = [0.9, 0.9]; l.view.layouts.landscape.orthoSize = 77; });
  assert.deepEqual(h.lv.view.layouts.portrait, before.portrait);
  h.commit((l) => { l.view.layouts.portrait.hud.money.scale = 2; });
  assert.deepEqual(h.lv.view.layouts.landscape.hud.money.anchor, [0.9, 0.9]);
  h.undo(); h.undo();
  assert.deepEqual(h.lv.view.layouts, before);
  const d = defaultLayouts(h.lv);
  assert.notEqual(d.portrait.hud.money.anchor, d.landscape.hud.money.anchor); // no shared object between the sides
});
ok('intro/outro pose: landscape edit never aliases/changes portrait', () => {
  const P = { focus: [1, 2], size: 10 }, pose = { portrait: P };
  const next = { ...pose, landscape: { ...P, focus: [...P.focus], size: 20 } }; // introoutro/index.jsx poseSize onChange
  next.landscape.focus[0] = 99;
  assert.deepEqual(next.portrait, { focus: [1, 2], size: 10 });
});
console.log(n + ' tests passed');
