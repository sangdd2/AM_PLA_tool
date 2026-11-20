// Studio build: deterministic bytes (fast and full), no external loads, size reported.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { buildStudio } from '../../build/build.mjs';
import { loadGameplay as __loadGp } from '../../src/games/loader.js';
await __loadGp('airport'); // ThoMoc: register the airport gameplay + view (the exporter / studio read the registry)

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-build-test-'));
const html = (r) => fs.readFileSync(r.file, 'utf8');

for (const fast of [true, false]) {
  const tag = fast ? 'fast' : 'full';
  const a = await buildStudio({ fast, quiet: true, out: path.join(dir, `${tag}-1.html`) });
  const b = await buildStudio({ fast, quiet: true, out: path.join(dir, `${tag}-2.html`) });
  assert.equal(a.sha256, b.sha256, `${tag} build is not deterministic`);
  const text = html(a);
  assert.match(text, /^<!doctype html>/, 'missing doctype');
  // No network loads: no external script/link/img sources or CSS url() fetches.
  assert.doesNotMatch(text, /<script[^>]+src=/i, 'external script tag');
  assert.doesNotMatch(text, /<link[^>]+href=/i, 'external stylesheet');
  assert.doesNotMatch(text, /url\(\s*['"]?https?:/i, 'external css url()');
  // Inline script (the only <script> element; '<script>' text inside it is the exporter's template): its body has no '<!--' and no '</script' (EDITOR R1), and still parses.
  const open = text.indexOf('<script>');
  const close = text.lastIndexOf('</script>');
  assert.ok(open > 0 && close > open, 'inline script not found');
  const body = text.slice(open + 8, close);
  assert.equal(body.indexOf('<!--'), -1, "inline script contains '<!--'");
  assert.doesNotMatch(body, /<\/script/i, "inline script contains '</script'");
  assert.doesNotThrow(() => new vm.Script(body), 'escaped inline script no longer parses');
  console.log(`${tag}: ${a.bytes} bytes, sha256 ${a.sha256.slice(0, 16)}, ${a.ms} ms`);
}

fs.rmSync(dir, { recursive: true, force: true });
console.log('build_test ok');
