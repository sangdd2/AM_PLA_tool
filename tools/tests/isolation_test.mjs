// Test isolation (node, no browser): every browser suite starts from a fresh browser profile and a fresh context per
// page, and only browser suites (run under the lane, one at a time) write the shared dist/ThoMocStudio.html.
// A node suite that rebuilt dist/ outside the lane could replace the studio file while a browser suite loads it.
// Static checks on the sources: the Playwright launch path cannot carry state from one suite to the next.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGameplay as __loadGp } from '../../src/games/loader.js';
await __loadGp('airport'); // ThoMoc: register the airport gameplay + view (the exporter / studio read the registry)

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TESTS = HERE;
const ROOT = path.resolve(HERE, '../..');
const read = (f) => fs.readFileSync(f, 'utf8');
const self = path.basename(fileURLToPath(import.meta.url)); // this file spells the forbidden names in its own checks
const suites = fs.readdirSync(TESTS).filter((f) => f.endsWith('_test.mjs') && f !== self).map((f) => path.join(TESTS, f));
const isBrowser = (f) => read(f).split('\n', 1)[0].trim() === '// @browser';

// 1. the browser launch never uses a persistent profile (no userDataDir / launchPersistentContext)
const browserSrc = read(path.join(ROOT, 'tools/browser.mjs'));
assert.ok(!/userDataDir|launchPersistentContext/.test(browserSrc), 'tools/browser.mjs reuses a browser profile');
assert.ok(/chromium\.launch\(/.test(browserSrc), 'tools/browser.mjs no longer launches a fresh browser');

// 2. openPage makes a new context per page (fresh localStorage / IndexedDB for every opened studio)
assert.match(browserSrc, /const context = await browser\.newContext\(/, 'openPage must create its own context');

// 3. no suite or helper opens a persistent profile
for (const f of [...suites, ...fs.readdirSync(TESTS).filter((x) => x.endsWith('.mjs') && !x.endsWith('_test.mjs') && x !== self).map((x) => path.join(TESTS, x))]) {
  assert.ok(!/launchPersistentContext|userDataDir/.test(read(f)), `${path.basename(f)} opens a persistent browser profile`);
}

// 4. only browser suites may write the shared studio file (dist/ThoMocStudio.html) or build into it
const writers = [];
for (const f of suites) {
  if (isBrowser(f)) continue;
  const src = read(f);
  const touchesDist = /ThoMocStudio\.html|'dist'|ROOT,\s*'dist/.test(src);
  const buildsIntoTemp = /mkdtemp|tmpdir/.test(src);
  if ((/buildStudio\(/.test(src) || /writeFileSync\([^)]*dist/.test(src)) && !buildsIntoTemp) writers.push(path.basename(f));
  if (touchesDist && /buildStudio\(|writeFileSync|copyFileSync|renameSync/.test(src)) writers.push(path.basename(f) + ' (dist path)');
}
assert.deepEqual(writers, [], `node suites write the shared studio build outside the lane: ${writers.join(', ')}`);

// 5. the runner sends every browser suite through the lane (one headless job at a time, machine-wide)
const runner = read(path.join(ROOT, 'tools/test_all.mjs'));
assert.match(runner, /s\.browser \? \[LANE, '--', process\.execPath, s\.file\]/, 'test_all must run browser suites under tools/lane.mjs');

// 6. the studio builders reuse dist/ only when a *_NO_BUILD flag is set explicitly (never implicitly)
for (const helper of ['scene_util.mjs', 'shell_util.mjs', 'editor_util.mjs']) {
  const src = read(path.join(TESTS, helper));
  assert.ok(/_NO_BUILD === '1'/.test(src), `${helper} reuses dist/ without an explicit *_NO_BUILD=1`);
}

console.log(`isolation_test ok (${suites.length} suites checked, ${suites.filter(isBrowser).length} browser)`);
