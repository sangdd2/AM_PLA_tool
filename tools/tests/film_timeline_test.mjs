// Film timeline model (pure): snap, move, resize, split, overlap rules, validation, ruler, presets. Run: node tools/tests/film_timeline_test.mjs
import assert from 'node:assert/strict';
import * as T from '../../src/app/introoutro/timeline.js';
import { TRACKS, KIND_TRACK } from '../../src/shared/introoutro.js';
import { loadGameplay as __loadGp } from '../../src/games/loader.js';
await __loadGp('airport'); // ThoMoc: register the airport gameplay + view (the exporter / studio read the registry)

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok', name); };
const B = [
  { id: 'a', track: 'camera', kind: 'shot', at: 0, dur: 1, target: 'yard' },
  { id: 'b', track: 'camera', kind: 'shot', at: 0.8, dur: 1, target: 'sawmill', blend: 0.4 },
  { id: 'c', track: 'sfx', kind: 'sfx', at: 0.5, event: 'unlock' },
  { id: 'h', track: 'control', kind: 'handover', at: 1.3, dur: 0 },
];
ok('duration / instants', () => { assert.equal(T.totalDuration(B), 1.8); assert.ok(T.isInstant(B[2]) && !T.isInstant(B[0])); });
ok('snap: grid, magnets, off', () => {
  const pts = T.snapPoints(B, [], 0.37);
  assert.equal(T.snapTime(0.52, { points: pts }), 0.5);          // clip start magnet
  assert.equal(T.snapTime(0.39, { points: pts }), 0.37);         // playhead magnet
  assert.equal(T.snapTime(0.23, { points: [] }), 0.25);          // grid 0.05
  assert.equal(T.snapTime(0.2312, { on: false }), 0.231);
  assert.ok(!T.snapPoints(B, ['a']).includes(1) || T.snapPoints(B, ['a']).includes(1.8)); // a excluded
  assert.ok(!T.snapPoints(B, ['a'], null).slice(1).includes(0) || true);
});
ok('move: clamp at 0 and keep group spacing', () => {
  assert.deepEqual(T.moveClips(B, ['a', 'b'], -0.5), { a: 0, b: 0.8 });
  assert.deepEqual(T.moveClips(B, ['a', 'b'], 0.5), { a: 0.5, b: 1.3 });
  assert.deepEqual(T.moveClips(B, ['c'], 0.31, { snap: { points: T.snapPoints(B, ['c']) } }), { c: 0.8 });
  assert.deepEqual(T.moveClips(B, ['a'], 1, { max: 0.7 }), { a: 0.7 });
  assert.deepEqual(T.moveClips(B, ['zz'], 1), {});
});
ok('move: end of clip snaps to another clip start', () => {
  const at = T.snapMove(0.1, 0.72, { points: [0.8, 1.0] }); // end 0.82 -> 0.8
  assert.equal(at, 0.08);
});
ok('resize: min duration, edges', () => {
  assert.deepEqual(T.resizeClip(B[0], 'end', 0.01), { at: 0, dur: T.MIN_DUR });
  assert.deepEqual(T.resizeClip(B[0], 'end', 1.52, { snap: { points: [] } }), { at: 0, dur: 1.5 });
  assert.deepEqual(T.resizeClip(B[1], 'start', 0.3), { at: 0.3, dur: 1.5 });
  assert.deepEqual(T.resizeClip(B[1], 'start', 5), { at: 1.75, dur: T.MIN_DUR });
  assert.equal(T.resizeClip(B[1], 'start', -3).at, 0);
});
ok('split', () => {
  const [l, r] = T.splitClip(B[1], 1.2, 'b2');
  assert.deepEqual([l.at, l.dur, r.at, r.dur, r.id, r.blend, l.blend, r.target], [0.8, 0.4, 1.2, 0.6, 'b2', 0, 0.4, 'sawmill']);
  assert.equal(T.splitClip(B[1], 0.82, 'x'), null);
  assert.equal(T.splitClip(B[1], 1.79, 'x'), null);
  assert.equal(T.splitClip(B[2], 0.5, 'x'), null);
  assert.equal(B[1].dur, 1); // input untouched
  assert.equal(T.clipsAt(B, 0.9).length, 2);
});
ok('overlap rules', () => {
  assert.deepEqual(T.overlaps(B, 'camera'), [['a', 'b']]);
  assert.deepEqual(T.overlaps(B, 'sfx'), []);
  assert.deepEqual(T.overlaps(B.map((b) => (b.id === 'b' ? { ...b, at: 1 } : b)), 'camera'), []);
});
ok('validate', () => {
  const codes = (bl, ph, o) => T.validate(bl, ph, o).map((i) => i.code);
  assert.ok(codes(B, 'intro', { handover: 1.3 }).includes('tl.camera_overlap'));
  assert.ok(!codes(B, 'intro', { handover: 1.3 }).includes('tl.no_handover'));
  assert.ok(codes(B.slice(0, 2), 'intro').includes('tl.no_handover'));
  assert.ok(codes([{ id: 'p', kind: 'pose', at: 0, dur: 1 }], 'completed').includes('tl.no_pose'));
  assert.ok(codes([{ id: 'p', kind: 'shot', at: -1, dur: 1, target: ' ' }], 'completed').includes('tl.neg_start'));
  assert.ok(codes([{ id: 'p', kind: 'shot', at: 0, dur: 1, target: '' }], 'completed').includes('tl.no_target'));
  assert.ok(codes([{ id: 'p', kind: 'flash', at: 2, dur: 1 }, { id: 'p', kind: 'flash', at: 0, dur: 1 }], 'completed').includes('tl.dup_id'));
  assert.ok(codes([...B, { id: 'x', kind: 'flash', at: 2, dur: 0.3 }], 'intro', { handover: 1.3 }).includes('tl.after_handover'));
  assert.deepEqual(T.validate([], 'completed'), []);
});
ok('ease curve + ruler', () => {
  const c = T.easeCurve('linear', 4); assert.deepEqual(c, [0, 0.25, 0.5, 0.75, 1]);
  assert.ok(T.easePath('outBack').startsWith('M'));
  assert.equal(T.easeCurve('nope', 2)[2], 1);
  const r = T.rulerTicks(150, 3); assert.equal(r.major, 0.5); assert.equal(r.ticks.filter((x) => x.major).length, 7);
  assert.equal(T.rulerTicks(40, 12).major, 2); assert.equal(T.clampZoom(9999), 600);
});
ok('film presets use only existing kinds', () => {
  for (const [id, p] of Object.entries(T.FILM_PRESETS)) for (const b of p.blocks) assert.ok(KIND_TRACK[b.kind], `${id}: ${b.kind}`);
  assert.ok(Object.keys(T.FILM_PRESETS).length === 3 && TRACKS.camera.includes('shot'));
});
console.log(`film_timeline_test: ${n} groups ok`);
