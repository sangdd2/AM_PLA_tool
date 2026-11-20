// Project file (CONTRACTS_V2 §1.1): RFC 7386 merge-patch, diffPatch round-trip, level/1 -> level/2 upgrade,
// normalizeProject idempotence, templates up to date (data/templates/build.mjs --check) and valid.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import {
  defaultLevel, normalizeLevel, applyMergePatch, diffPatch, resolveVariant, projectFromLevel, normalizeProject,
  writeVariantLevel, describePatch, validateLevel, PROJECT_SCHEMA,
} from '../../src/shared/index.js';
import { rng } from '../../src/games/airport/sim.js';
const clone = (x) => JSON.parse(JSON.stringify(x));
import { loadGameplay as __loadGp } from '../../src/games/loader.js';
await __loadGp('airport'); // ThoMoc: register the airport gameplay + view (the exporter / studio read the registry)

// RFC 7386 appendix A examples
const ex = [
  [{ a: 'b' }, { a: 'c' }, { a: 'c' }], [{ a: 'b' }, { b: 'c' }, { a: 'b', b: 'c' }], [{ a: 'b' }, { a: null }, {}],
  [{ a: 'b', b: 'c' }, { a: null }, { b: 'c' }], [{ a: ['b'] }, { a: 'c' }, { a: 'c' }], [{ a: 'c' }, { a: ['b'] }, { a: ['b'] }],
  [{ a: { b: 'c' } }, { a: { b: 'd', c: null } }, { a: { b: 'd' } }], [{ a: [{ b: 'c' }] }, { a: [1] }, { a: [1] }],
  [['a', 'b'], ['c', 'd'], ['c', 'd']], [{ a: 'b' }, ['c'], ['c']], [{ a: 'foo' }, null, null], [{ a: 'foo' }, 'bar', 'bar'],
  [{ e: null }, { a: 1 }, { e: null, a: 1 }], [[1, 2], { a: 'b', c: null }, { a: 'b' }], [{}, { a: { bb: { ccc: null } } }, { a: { bb: {} } }],
];
for (const [t, p, r] of ex) assert.deepEqual(applyMergePatch(t, p), r, `RFC 7386 ${JSON.stringify([t, p])}`);

// diffPatch round-trip on random edits of the default (airport) level, studio fields included (values never set to null: RFC 7386 limit, see project.js)
const base = normalizeLevel(defaultLevel());
const rand = rng(42);
const paths = [];
(function walk(o, p) {
  if (Array.isArray(o)) { if (p.length < 6) o.forEach((v, i) => walk(v, [...p, i])); return; }
  if (o && typeof o === 'object') { for (const k of Object.keys(o)) walk(o[k], [...p, k]); return; }
  if (typeof o === 'number' || typeof o === 'string' || typeof o === 'boolean') paths.push(p);
})(base, []);
assert.ok(paths.length > 100, `leaf paths ${paths.length}`);
for (let trial = 0; trial < 60; trial++) {
  const ed = clone(base);
  for (let k = 0; k < 1 + Math.floor(rand() * 8); k++) {
    const p = paths[Math.floor(rand() * paths.length)];
    let o = ed;
    for (const x of p.slice(0, -1)) o = o[x];
    const leaf = p[p.length - 1], v = o[leaf];
    o[leaf] = typeof v === 'number' ? v + 1 + Math.floor(rand() * 9) : typeof v === 'string' ? `${v}_x` : !v;
  }
  if (trial % 3 === 0) { ed.pacing.newKnob = 5; delete ed.juice.audio; ed.layout.slots = ed.layout.slots.slice(1); }
  if (trial % 4 === 0) ed.layout.gates.push(clone(ed.layout.gates[0]));
  const patch = diffPatch(base, ed);
  assert.deepEqual(resolveVariant(base, patch), ed, `round-trip trial ${trial}`);
}
assert.deepEqual(diffPatch(base, clone(base)), {}, 'no edit -> empty patch');

// project/2: variants, write-back, describePatch, normalize idempotence
const p = projectFromLevel(base, 'test', { id: 'p1', now: '2026-10-19T00:00:00.000Z' });
assert.equal(p.schema, PROJECT_SCHEMA);
assert.equal(p.base.gameplay, 'airport');
const edited = clone(base); edited.params.rewardPerPlane = 700; edited.goal.kind = 'cash'; edited.goal.value = 300;
p.variants.push({ id: 'v1', name: 'V1', description: '', color: '#fff', patch: {} });
const p2 = writeVariantLevel(p, 'v1', edited);
assert.deepEqual(p2.variants[0].patch, { params: { rewardPerPlane: 700 }, goal: { kind: 'cash', value: 300 } });
assert.deepEqual(resolveVariant(p2, 'v1'), edited);
assert.deepEqual(resolveVariant(p2, null), base, 'base untouched');
assert.deepEqual(describePatch(p2.variants[0].patch).map((d) => d.path), ['params.rewardPerPlane', 'goal.kind', 'goal.value']);
const n1 = normalizeProject(JSON.stringify(p2));
assert.deepEqual(normalizeProject(n1), n1, 'normalizeProject idempotent');
assert.equal(normalizeProject(base).schema, PROJECT_SCHEMA, 'a bare level is wrapped into a project');

// templates: up to date with their generator, valid (0 errors) for base and every variant
execFileSync(process.execPath, [decodeURIComponent(new URL('../../data/templates/build.mjs', import.meta.url).pathname), '--check'], { stdio: 'pipe' });
const out = {};
for (const id of ['thomoc_map1']) {
  const t = JSON.parse(fs.readFileSync(new URL(`../../data/templates/${id}.project.json`, import.meta.url), 'utf8'));
  assert.deepEqual(normalizeProject(t), t, `${id} is normalized`);
  for (const v of [null, ...t.variants.map((x) => x.id)]) {
    const errs = validateLevel(resolveVariant(t, v), { deep: true }).filter((i) => i.severity === 'error');
    assert.deepEqual(errs, [], `${id}/${v} has no errors`);
    out[`${id}/${v || 'base'}`] = v ? describePatch(t.variants.find((x) => x.id === v).patch).length : 0;
  }
}
assert.equal(JSON.parse(fs.readFileSync(new URL('../../data/templates/thomoc_map1.project.json', import.meta.url), 'utf8')).variants.length, 1);
console.log('project_merge_test ok', { leafPaths: paths.length, changedFieldsPerVariant: out });
