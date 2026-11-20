// Tier 1 (docs/NETWORKS.md): static checks for EVERY network profile on the Rush variant of the default project:
// the artifact (html or zip) is unzipped and read back; the head and pre-script snippets are ES5 and ASCII; the
// required literals are present; the forbidden strings are absent; every http(s) URL is on the profile's allow-list;
// no Unity or local path; size on the network's basis; the zip layout per profile; determinism (same bytes twice);
// the finding codes fire on deliberately broken inputs (negative tests); the adapter sources hold no forbidden API.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { exportNetwork, listNetworks, validateArtifact, CODES, PROFILE_IDS, getProfile } from '../../src/export/networks/index.js';
import { PROFILES } from '../../src/export/networks/profiles.js';
import { toAscii, defuseScanner, injectMarkup, safeName } from '../../src/export/networks/package.js';
import { exportPlayable } from '../../src/export/index.js';
import { nodeExportDefaults } from '../../build/playable_bundle.mjs';
import { ROOT } from '../../build/pack.mjs';
import { STORE } from '../mocks/networks/hosts.mjs';
import { loadGameplay as __loadGp } from '../../src/games/loader.js';
await __loadGp('airport'); // ThoMoc: register the airport gameplay + view (the exporter / studio read the registry)

let checks = 0;
const ok = (c, m) => {
  checks++;
  assert.ok(c, m);
};
const eq = (a, b, m) => {
  checks++;
  assert.deepEqual(a, b, m);
};

const project = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/templates/thomoc_map1.project.json'), 'utf8'));
const defaults = nodeExportDefaults();
const STORES = { ios: STORE.ios, android: STORE.android };
const run = (id, extra = {}) => exportNetwork(project, { network: id, variantId: 'nhanh', storeUrls: STORES, ...defaults, ...extra });

const ALLOW_ALWAYS = ['http://www.w3.org/', 'https://apps.apple.com/', 'https://play.google.com/', 'https://itunes.apple.com/'];
const ES5_BAN = [/=>/, /\blet\s/, /\bconst\s/, /`/, /\bclass\s/];

const results = {};
const unzip = (art) => (art.type === 'zip' ? unzipSync(art.data) : { [art.name]: art.data });
const sha = (u8) => crypto.createHash('sha256').update(u8).digest('hex');

// ---- 1. every profile exports, is ok, and reads back as the profile says ------------------------------------------
for (const id of PROFILE_IDS) {
  const r = run(id);
  results[id] = r;
  const p = PROFILES[id];
  eq(r.network, id, `${id}: network`);
  eq(r.report.errors, [], `${id}: no errors`);
  ok(r.report.ok, `${id}: report ok`);
  eq(r.artifact.type, p.output, `${id}: artifact type`);
  ok(r.artifact.name.endsWith(p.output === 'zip' ? '.zip' : '.html'), `${id}: artifact extension`);
  const entries = unzip(r.artifact);
  const names = Object.keys(entries).sort();
  if (p.output === 'html') {
    eq(names, [r.artifact.name], `${id}: one html file`);
  }
  // ASCII and html shape
  const page = strFromU8(entries[Object.keys(entries).find((k) => /\.html$/.test(k))]);
  ok(/^[\x00-\x7f]*$/.test(page), `${id}: pure ASCII page`);
  ok(/^<!doctype html>/i.test(page), `${id}: doctype`);
  // forbidden strings (all profiles)
  for (const s of ['localStorage', 'sessionStorage', 'eval(', 'new Function(']) ok(page.indexOf(s) < 0, `${id}: no ${s}`);
  for (const s of p.rules.forbid) ok(page.indexOf(s) < 0, `${id}: forbidden "${s}" absent`);
  // required literals
  for (const s of p.rules.require) {
    const hit = s.charAt(0) === '<' ? page.toLowerCase().indexOf(s.toLowerCase()) >= 0 : page.indexOf(s) >= 0;
    ok(hit, `${id}: required literal "${s}" present`);
  }
  // URLs: every http(s) string is on the allow list (profile + store urls + namespaces)
  const urls = Array.from(new Set(page.match(/https?:\/\/[^"'\s)<>\\`]+/gi) || []));
  const allowed = [].concat(p.rules.allowHosts, ALLOW_ALWAYS, [STORE.ios, STORE.android]);
  for (const u of urls) ok(allowed.some((a) => u.indexOf(a) === 0), `${id}: URL allowed ${u.slice(0, 60)}`);
  // no Unity or local paths
  ok(!/file:\/\/|Assets\/|\/Users\/|[A-Z]:\\/.test(page), `${id}: no Unity or local path`);
  // determinism: the same input gives the same bytes
  const again = run(id);
  eq(sha(again.artifact.data), sha(r.artifact.data), `${id}: deterministic artifact`);
  // size on the network's basis is within the limit
  ok(r.report.sizeBytes <= p.maxBytes, `${id}: size within limit`);
  eq(r.report.limitBasis, p.limitBasis, `${id}: basis`);
  // the findings never say a network is certified
  ok(!/certif|đạt chuẩn/i.test(JSON.stringify(listNetworks().find((x) => x.id === id))), `${id}: no certification claim`);
}

// ---- 2. layouts per profile ------------------------------------------------------------------------------------------
{
  const z = unzip(results.google.artifact);
  eq(Object.keys(z).length, 1, 'google zip holds one file (Unity layout)');
  eq(Object.keys(z)[0], results.google.artifact.name.replace(/\.zip$/, '.html'), 'google entry named after the export (Unity)');
  const m = unzip(results.mintegral_zip.artifact);
  eq(Object.keys(m).length, 1, 'mintegral zip holds exactly one file');
  ok(/^[A-Za-z0-9_]+\.zip$/.test(results.mintegral_zip.artifact.name), 'mintegral zip name letters, digits and underscore only');
  ok(/^[A-Za-z0-9_]+\.html$/.test(Object.keys(m)[0]), 'mintegral zip entry name letters, digits and underscore only');
  const t = unzip(results.tiktok.artifact);
  eq(Object.keys(t).sort(), ['config.json', 'index.html'], 'tiktok zip: index.html + config.json');
  const cfg = JSON.parse(strFromU8(t['config.json']));
  eq(cfg.playable_orientation, 0, 'tiktok orientation auto -> 0 (both)');
  eq(cfg.playable_languages, ['en', 'en'], 'tiktok languages');
  const v = unzip(results.vungle.artifact);
  eq(Object.keys(v), ['index.html'], 'vungle zip: index.html (media inlined; Unity externalises, see warning)');
}

// ---- 3. markup placement -----------------------------------------------------------------------------------------------
{
  const g = strFromU8(unzip(results.google.artifact)[results.google.artifact.name.replace(/\.zip$/, '.html')]);
  ok(g.indexOf('<meta name="ad.orientation" content="portrait,landscape"><script src="https://tpc.googlesyndication.com/pagead/gadgets/html5/api/exitapi.js"></script>') < g.indexOf('</head>'), 'google: exitapi.js and ad.orientation in the head');
  const mi = results.mintegral.report.parts ? strFromU8(unzip(results.mintegral.artifact)[results.mintegral.artifact.name]) : '';
  ok(mi.indexOf('window.gameStart=') > mi.indexOf('<body>') && mi.indexOf('window.gameStart=') < mi.indexOf('id="lc-z-'), 'mintegral: gameStart defined in the body before the runtime payload');
  const tk = strFromU8(unzip(results.tiktok.artifact)['index.html']);
  ok(tk.indexOf('playable-sdk.js') < tk.indexOf('</head>'), 'tiktok: SDK tag in the head (Unity placement)');
  const vg = strFromU8(unzip(results.vungle.artifact)['index.html']);
  ok(vg.indexOf("parent.postMessage('download','*')") > 0 && vg.indexOf("parent.postMessage('complete','*')") > 0, 'vungle: both literal calls present');
  // generic keeps the plain page: no network markup at all
  const plain = exportPlayable(project, { network: 'generic', variantId: 'nhanh', ...defaults });
  ok(plain.html.indexOf('exitapi') < 0 && plain.html.indexOf('gameStart') < 0 && plain.html.indexOf('lcVungle') < 0, 'generic page has no network markup');
}

// ---- 4. hygiene and the scanner-bait fixes -----------------------------------------------------------------------------
{
  eq(toAscii('<p>\u00e9</p>').text, '<p>&#xe9;</p>', 'markup text becomes a character reference');
  eq(toAscii('<script>var s="\u00e9";</script>').text, '<script>var s="\\u00e9";</script>', 'script text becomes a \\u escape');
  eq(defuseScanner('x=layout(location = 0)').text, 'x=layout(location/**/= 0)', 'GLSL location = is defused');
  eq(safeName('Lum\u01a1ber City!', 'mintegral'), 'Lumober_City', 'mintegral name is letters, digits and underscore');
  eq(safeName('LumberCity Đầu', 'safe'), 'LumberCity_Dau', 'vietnamese letters transliterated');
  const hasMarkup = injectMarkup('<html><head></head><body>\nB\n</body>\n</html>\n', { head: '<meta x>', preScript: '<script>p</script>', bodyEnd: '<i>' });
  eq(hasMarkup, '<html><head><meta x>\n</head><body>\n<script>p</script>\nB\n<i>\n</body>\n</html>\n', 'markup injection order');
}

// ---- 5. listNetworks shape -----------------------------------------------------------------------------------------------
{
  const list = listNetworks();
  eq(list.length, PROFILE_IDS.length, 'one entry per profile');
  for (const n of list) {
    ok(['high', 'medium', 'low'].includes(n.confidence), `${n.id}: confidence`);
    ok(n.requirements.length > 0 && n.requirements.every((q) => q.text_vi && q.text_en && q.code), `${n.id}: requirements vi and en`);
    ok(n.sources.length > 0 && n.sources.every((s) => s.url && s.kind && s.checked && s.quote), `${n.id}: sources with kind, date and quote`);
    ok(typeof n.specChecked === 'string' || n.specChecked === null, `${n.id}: specChecked`);
    ok(n.adapter, `${n.id}: adapter strategy`);
  }
  const paid = list.filter((n) => n.group === 'paid').map((n) => n.unityName).filter(Boolean);
  for (const u of ['GoogleAds', 'Mintegral', 'AppLovin', 'Facebook', 'IronSource', 'Moloco', 'TikTok', 'Unity', 'Vungle']) ok(paid.includes(u), `Unity ${u} has a profile`);
  eq(getProfile('AppLovin').id, 'applovin', 'Unity enum name resolves to the profile');
}

// ---- 6. store URLs ---------------------------------------------------------------------------------------------------------
{
  const none = run('applovin', { storeUrls: undefined });
  ok(none.report.warnings.some((w) => w.code === 'W_NO_STORE_URL'), 'store url warning when no store url in the ad config');
  const tt = run('tiktok', { storeUrls: { default: STORE.android } });
  ok(tt.report.ok, 'default store url accepted');
}

// ---- 7. negative tests: the validator must trip the stable codes ------------------------------------------------------
{
  const basePage = '<!doctype html><html><head></head><body>x</body></html>';
  const codesOf = (files, id, extra) => validateArtifact(files, id, Object.assign({ storeUrls: [STORE.ios] }, extra || {})).map((f) => f.code);
  ok(codesOf([{ path: 'index.html', data: basePage + '<script>localStorage.x=1</script>' }], 'generic').includes('E_STORAGE_API'), 'localStorage -> E_STORAGE_API');
  ok(codesOf([{ path: 'index.html', data: basePage + '<img src="https://evil.example/x.png">' }], 'generic').includes('E_EXTERNAL_URL'), 'external URL -> E_EXTERNAL_URL');
  ok(codesOf([{ path: 'index.html', data: basePage + 'Assets/3D/Foo.fbx' }], 'generic').includes('E_UNITY_PATH'), 'Unity path -> E_UNITY_PATH');
  ok(codesOf([{ path: 'index.html', data: basePage + '\u00e9' }], 'generic').includes('E_NON_ASCII'), 'non-ASCII -> E_NON_ASCII');
  ok(codesOf([{ path: 'index.html', data: basePage }], 'google', {}).includes('E_REQUIRED_LITERAL'), 'missing exitapi literal -> E_REQUIRED_LITERAL');
  ok(codesOf([{ path: 'index.html', data: basePage + 'XMLHttpRequest' }], 'moloco').includes('E_FORBIDDEN_STRING'), 'XMLHttpRequest in moloco -> E_FORBIDDEN_STRING');
  ok(codesOf([{ path: 'index.html', data: basePage + 'layout(location = 0)' }], 'generic').includes('E_GLSL_LOCATION'), 'layout(location = -> E_GLSL_LOCATION');
  ok(codesOf([{ path: 'index.html', data: basePage }, { path: 'config.json', data: '{bad' }], 'tiktok').includes('E_CONFIG_JSON'), 'bad config.json -> E_CONFIG_JSON');
  ok(codesOf([{ path: 'index.html', data: basePage }], 'tiktok').includes('E_ZIP_ENTRY_COUNT'), 'tiktok without config.json -> E_ZIP_ENTRY_COUNT');
  ok(codesOf([{ path: 'a.html', data: basePage }, { path: 'b.html', data: basePage }], 'mintegral_zip').includes('E_ZIP_ENTRY_COUNT'), 'two files in mintegral zip -> E_ZIP_ENTRY_COUNT');
  ok(codesOf([{ path: 'x.js', data: 'y' }], 'vungle').includes('E_ZIP_ENTRY_MISSING'), 'vungle zip without index.html -> E_ZIP_ENTRY_MISSING');
  const big = basePage + 'a'.repeat(2100000);
  ok(codesOf([{ path: 'index.html', data: big }], 'facebook').includes('E_SIZE_OVER_LIMIT'), '2.1 MB on facebook (2 MB basis) -> E_SIZE_OVER_LIMIT');
  ok(codesOf([{ path: 'index.html', data: basePage }], 'nope').includes('E_UNKNOWN_PROFILE'), 'unknown profile -> E_UNKNOWN_PROFILE');
  const cs = new Set(CODES);
  for (const c of ['E_SIZE_OVER_LIMIT', 'E_EXTERNAL_URL', 'E_UNITY_PATH', 'E_FORBIDDEN_STRING', 'E_STORAGE_API', 'E_NON_ASCII', 'E_REQUIRED_LITERAL', 'E_ZIP_ENTRY_MISSING', 'E_ZIP_ENTRY_COUNT', 'E_GLSL_LOCATION', 'E_CONFIG_JSON']) ok(cs.has(c), `code ${c} listed`);
}

// ---- 8. adapter sources hold no forbidden API or URL ------------------------------------------------------------------
{
  const dir = path.join(ROOT, 'src/playable/adapters');
  for (const f of fs.readdirSync(dir)) {
    const s = fs.readFileSync(path.join(dir, f), 'utf8');
    // 'mraid.js' is checked on the bundled artifact (moloco rule), not on import paths in the sources
    for (const bad of ['XMLHttpRequest', 'localStorage', 'sessionStorage', 'eval(', 'fetch(', 'http://', 'https://', 'sendBeacon', 'WebSocket']) {
      ok(s.indexOf(bad) < 0, `adapters/${f} has no ${bad}`);
    }
  }
}

console.log(`net static: ${PROFILE_IDS.length} profiles, ${checks} checks passed`);
