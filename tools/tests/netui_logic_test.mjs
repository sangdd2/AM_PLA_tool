// NETUI pure logic (node, no browser): store-link validation and per-network effective links, the fallback run for Rush and
// Builder (size vs limit on the network's basis, findings, artifact name per profile), a broken level blocked with a clear
// refusal, deterministic bundle with SIZES.txt, and no acceptance claim in any NETUI string.
//   node tools/tests/netui_logic_test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';
import {
  checkStoreUrl, effectiveStore, projectWithStore, runFallback, bundleZip, sizesTable, bannedIn, FALLBACK_NETWORKS, STATUS_LABEL, TIER_LABEL,
  pctOf, pctTone, normFinding, statusOf,
} from '../../src/app/publish_net.js';
import { npVi, npEn } from '../../src/app/i18n_np.js';
import { nodeExportDefaults } from '../../build/playable_bundle.mjs';
import { loadGameplay as __loadGp } from '../../src/games/loader.js';
await __loadGp('airport'); // ThoMoc: register the airport gameplay + view (the exporter / studio read the registry)

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const project = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/templates/thomoc_map1.project.json'), 'utf8'));
const results = [];
const step = (name, fn) => {
  try {
    const info = fn();
    results.push([name, 'PASS']);
    console.log(`PASS ${name}${info ? ' ' + JSON.stringify(info) : ''}`);
  } catch (e) {
    results.push([name, 'FAIL']);
    console.log(`FAIL ${name}: ${String(e && e.message).split('\n').slice(0, 4).join(' | ')}`);
  }
};

step('store link validation: empty ok, https host rules, inline codes', () => {
  assert.equal(checkStoreUrl('', 'ios').ok, true);
  assert.equal(checkStoreUrl('http://apps.apple.com/x', 'ios').code, 'store.not_https');
  assert.equal(checkStoreUrl('not a url', 'android').code, 'store.not_url');
  assert.equal(checkStoreUrl('https://play.google.com/store/apps/details?id=a', 'ios').code, 'store.wrong_host');
  assert.equal(checkStoreUrl('https://apps.apple.com/app/id1', 'ios').ok, true);
  assert.equal(checkStoreUrl('https://play.google.com/store/apps/details?id=a', 'android').ok, true);
  assert.equal(checkStoreUrl('https://example.com/x', 'default').ok, true);
  return { ok: 'ios/android/default' };
});

step('effective links: shared links, default fills missing platforms, per-network override wins', () => {
  const p = { ...project, meta: { publish: { storeUrls: { ios: 'https://apps.apple.com/a', android: '', default: 'https://play.google.com/d' } } } };
  const e = effectiveStore(p, 'generic');
  assert.equal(e.ios, 'https://apps.apple.com/a');
  assert.equal(e.android, 'https://play.google.com/d');
  const q = { ...p, meta: { publish: { ...p.meta.publish, overrides: { mraid: { android: 'https://play.google.com/m' } } } } };
  assert.equal(effectiveStore(q, 'mraid').android, 'https://play.google.com/m');
  assert.equal(effectiveStore(q, 'mraid').ios, 'https://apps.apple.com/a');
  assert.deepEqual(effectiveStore(q, 'generic').hasOverride, []);
  const clone = projectWithStore(q, effectiveStore(q, 'mraid'), true);
  assert.equal(clone.base.config.ad.storeUrlAndroid, 'https://play.google.com/m');
  return { android: e.android };
});

const NODE = nodeExportDefaults(); // node has no embedded runtime: pass the bundle parts (as export_test does)
const meta = (id) => FALLBACK_NETWORKS.find((n) => n.id === id);
const eff = { ios: 'https://apps.apple.com/app/id1', android: 'https://play.google.com/store/apps/details?id=a', default: '', hasOverride: [] };

step('fallback run: Nhanh and base export with size vs 5 MB (file basis), artifact named per profile', () => {
  const out = {};
  for (const v of ['nhanh', null]) {
    const r = runFallback(project, v, meta('generic'), eff, NODE);
    assert.ok(r.html && r.html.length > 10000, v + ' html');
    assert.ok(r.artifact.name.endsWith('_' + (v || 'base') + '_generic.html'), r.artifact.name);
    assert.equal(r.limitBytes, 5000000);
    assert.equal(r.limitBasis, 'file');
    assert.ok(r.pctOfLimit > 0 && r.pctOfLimit < 100, 'pct');
    assert.ok(['ok', 'warn'].includes(r.status), 'status ' + r.status + ' ' + JSON.stringify(r.findings.filter((f) => f.severity === 'error')));
    assert.equal(r.tier, 'static');
    out[v || 'base'] = { bytes: r.bytes, pct: r.pctOfLimit, status: r.status, name: r.artifact.name, warn: r.counts.warnings };
  }
  return out;
});

step('no store link at all: no_store_url warning, export still allowed (warning, not error)', () => {
  const r = runFallback(project, 'nhanh', meta('generic'), { ios: '', android: '', default: '', hasOverride: [] }, NODE);
  assert.ok(r.findings.some((f) => f.code === 'no_store_url' && f.severity === 'warn'));
  assert.ok(r.html, 'still exported');
  return { status: r.status };
});

step('broken level (reward 0) is blocked with a clear refusal, no file', () => {
  const broken = JSON.parse(JSON.stringify(project));
  broken.base.params.rewardPerPlane = 0; // airport.param.reward (error)
  const r = runFallback(broken, null, meta('mraid'), eff, NODE);
  assert.equal(r.html, null);
  assert.equal(r.status, 'error');
  assert.ok(r.findings.some((f) => f.code === 'export.refused' && f.severity === 'error' && /blocking errors/.test(f.message_en)));
  assert.ok(r.findings.some((f) => f.code === 'airport.param.reward' && f.severity === 'error'), 'airport.param.reward listed');
  return { errors: r.counts.errors };
});

step('bundle: deterministic, contains artifacts + SIZES.txt + report.json', () => {
  const rs = ['nhanh', null].map((v) => runFallback(project, v, meta('generic'), eff, NODE));
  const a = bundleZip(rs);
  const b = bundleZip(rs);
  assert.equal(Buffer.compare(Buffer.from(a), Buffer.from(b)), 0, 'same bytes');
  const files = Object.keys(unzipSync(a));
  assert.ok(files.includes('SIZES.txt') && files.includes('report.json'));
  assert.equal(files.filter((f) => f.endsWith('.html')).length, 2);
  assert.match(sizesTable(rs).split('\n')[0], /network\s+variant\s+artifact\s+bytes/);
  return { files };
});

step('percent and tone helpers', () => {
  assert.equal(pctOf(2500000, 5000000), 50);
  assert.equal(pctTone(50), 'ok');
  assert.equal(pctTone(90), 'warn');
  assert.equal(pctTone(101), 'bad');
  assert.equal(pctTone(null), 'none');
  const f = normFinding({ severity: 'warning', code: 'x', message: 'm' });
  assert.equal(f.severity, 'warn');
  assert.equal(statusOf(true, [f]), 'warn');
  assert.equal(statusOf(false, []), 'error');
});

step('no acceptance claim in any NETUI string (vi, en, status and tier labels)', () => {
  const all = [...Object.values(npVi), ...Object.values(npEn), ...Object.values(STATUS_LABEL).flatMap((x) => [x.vi, x.en]),
    ...Object.values(TIER_LABEL).flatMap((x) => [x.vi, x.en])];
  const hits = all.flatMap((s) => bannedIn(s));
  assert.deepEqual(hits, [], 'banned words: ' + hits.join(','));
  return { strings: all.length };
});

step('fallback catalog carries metadata for the picker (output, limit, basis, CTA, confidence, tool, requirements)', () => {
  for (const m of FALLBACK_NETWORKS) {
    assert.ok(m.output && m.files.length && m.maxBytes && m.limitBasis && m.ctaCall && m.confidence && m.previewTool, m.id);
    assert.ok(m.requirements.length >= 1 && m.requirements.every((r) => r.text_vi && r.text_en), m.id + ' requirements');
  }
  assert.equal(meta('luna').confidence, 'low');
  return { ids: FALLBACK_NETWORKS.map((m) => m.id) };
});

const failed = results.filter(([, s]) => s !== 'PASS');
console.log(`netui_logic: ${results.length - failed.length}/${results.length} PASS`);
process.exit(failed.length ? 1 : 0);
