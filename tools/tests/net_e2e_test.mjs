// @browser
// Tier 3 (docs/NETWORKS.md): every network profile x the Rush and Builder variants, exported with exportNetwork (zips are
// unzipped to a temp dir and the entry page is opened from file://), run in headless Edge/Chrome with a mock container:
// SDK script tags are served from tools/mocks/networks (route interception), every other request is blocked and
// recorded (must be 0), tap to play, >= 30 s of sim time with REAL taps on the per-truck buttons, the end card, the CTA by
// touch, then the adapter's record: ctaCount, the host's call, zero console and page errors, canvas drawn.
// AppLovin: a DOM spy counts every document/DOM access before the MRAID 'ready' event (must be 0).
// Vungle: the page runs in an iframe of a host page; the host records the postMessage calls ('download', 'complete').
// Options: --profiles a,b  --variants rush,builder  --sim 30  --json file   (default: all profiles, both variants)
// Run under the lane: node tools/lane.mjs -- node tools/tests/net_e2e_test.mjs --profiles google --variants rush
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { unzipSync } from 'fflate';
import { exportNetwork, listNetworks } from '../../src/export/networks/index.js';
import { nodeExportDefaults } from '../../build/playable_bundle.mjs';
import { ROOT } from '../../build/pack.mjs';
import { launchBrowser, pixelStats } from '../browser.mjs';
import { STORE, UA } from '../mocks/networks/hosts.mjs';
import { loadGameplay as __loadGp } from '../../src/games/loader.js';
await __loadGp('airport'); // ThoMoc: node-side exports read the registry

const argv = process.argv.slice(2);
const argOf = (k, d) => {
  const i = argv.indexOf(k);
  return i >= 0 ? argv[i + 1] : d;
};
const PROFILES = (argOf('--profiles', '') || '').split(',').filter(Boolean);
const VARIANTS = (argOf('--variants', 'base,nhanh') || 'base,nhanh').split(',');
const SIM_S = Number(argOf('--sim', 30));
const JSON_OUT = argOf('--json', null);
const SPEED = 2;
// what each network's CTA must reach on the container mock (prefix of the recorded call)
const EXPECT_HOST = {
  generic: 'window.open:', mraid: 'mraid.open:', luna: 'Luna.InstallFullGame', google: 'ExitApi.exit', mintegral: 'install', mintegral_zip: 'install',
  applovin: 'mraid.open:', facebook: 'FbPlayableAd.onCTAClick', ironsource: 'mraid.open:', moloco: 'FbPlayableAd.onCTAClick', tiktok: 'openAppStore',
  unity: 'mraid.open:', vungle: 'download',
};

const project = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/templates/thomoc_map1.project.json'), 'utf8'));
// FINAL: like export_mobile. The base has no session timer: when 30 s of taps under load did not reach the goal, the
// tap-less fastForward never ends the round (sim checked: bot stopped at 20 s -> not done at 1200 s) and the end-card wait timed out
project.base.params.timeLimit = 90;
const defaults = nodeExportDefaults();
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-net-e2e-'));
const ids = PROFILES.length ? PROFILES : listNetworks().map((n) => n.id);

// SDK tags the profile allows: served from here (the mock), never from the network
const SDK_STUBS = {
  'https://tpc.googlesyndication.com/pagead/gadgets/html5/api/exitapi.js':
    "window.ExitApi={exit:function(){window.__opened.push('ExitApi.exit')}};",
  'https://sf16-muse-va.ibytedtos.com/obj/union-fe-nc-i18n/playable/sdk/playable-sdk.js':
    "window.openAppStore=function(){window.__opened.push('openAppStore')};",
};

// container mock injected before the page scripts (the host would provide these)
function hostMock(id) {
  return `(() => {
  window.__opened = [];
  window.__domBeforeReady = 0;
  window.__mraidReady = false;

  window.open = function (u) { window.__opened.push('window.open:' + String(u)); return null; };
  const DOM = ['createElement', 'getElementById', 'querySelector', 'querySelectorAll'];
  const spy = (proto, name) => {
    const f = proto[name];
    if (typeof f !== 'function') return;
    proto[name] = function () { if (!window.__mraidReady && ${JSON.stringify(id === 'applovin')}) window.__domBeforeReady++; return f.apply(this, arguments); };
  };
  for (const n of DOM) spy(Document.prototype, n);
  spy(Node.prototype, 'appendChild');
  spy(Element.prototype, 'setAttribute');
  const mraidListeners = {};
  const mraid = {
    state: ${JSON.stringify(id === 'applovin' ? 'loading' : 'default')},
    viewable: true,
    getState() { return this.state; },
    isViewable() { return this.viewable; },
    open(u) { window.__opened.push('mraid.open:' + String(u)); },
    addEventListener(n, f) { (mraidListeners[n] = mraidListeners[n] || []).push(f); },
    removeEventListener() {},
  };
  window.mraid = mraid;
  const fire = (n, v) => (mraidListeners[n] || []).forEach((f) => f(v));
  if (mraid.state === 'loading') setTimeout(() => { window.__mraidReady = true; mraid.state = 'default'; fire('ready'); }, 900);
  window.FbPlayableAd = { onCTAClick() { window.__opened.push('FbPlayableAd.onCTAClick'); } };
  window.Luna = { Unity: { LifeCycle: { ready() {} }, Playable: { InstallFullGame() { window.__opened.push('Luna.InstallFullGame'); } } } };
  window.gameReady = function () { window.__opened.push('gameReady'); setTimeout(() => { if (window.gameStart) window.gameStart(); }, 300); };
  window.gameEnd = function () { window.__opened.push('gameEnd'); };
  window.install = function () { window.__opened.push('install'); };
  window.__mraidFire = fire;

})();`;
}

const DEVICE = { name: 'iphone14', width: 390, height: 844, dpr: 2, ua: UA.iphone.userAgent };
const STORES = { ios: STORE.ios, android: STORE.android };

const browser = await launchBrowser();
const rows = [];
let failures = 0;
try {
  for (const id of ids) {
    for (const variant of VARIANTS) {
      const label = `${id}/${variant}`;
      const t0 = Date.now();
      const r = exportNetwork(project, { network: id, variantId: variant === 'base' ? null : variant, storeUrls: STORES, ...defaults });
      const net = listNetworks().find((n) => n.id === id);
      const dir = path.join(work, `${id}_${variant}`);
      fs.mkdirSync(dir, { recursive: true });
      let entry;
      if (r.artifact.type === 'html') {
        fs.writeFileSync(path.join(dir, r.artifact.name), r.artifact.data);
        entry = path.join(dir, r.artifact.name);
      } else {
        for (const [name, data] of Object.entries(unzipSync(r.artifact.data))) fs.writeFileSync(path.join(dir, name), data);
        const htmlName = Object.keys(unzipSync(r.artifact.data)).find((k) => k === 'index.html') || Object.keys(unzipSync(r.artifact.data)).find((k) => /.html$/.test(k));
        entry = path.join(dir, htmlName);
      }
      const row = { profile: id, variant, sizeBytes: r.report.artifactBytes, limitBasis: r.report.limitBasis, pctOfLimit: r.report.pctOfLimit,
        exportErrors: r.report.errors.length, tier: 'static', ok: false, simS: 0, taps: 0, ctaCount: 0, host: null, requestsAttempted: [],
        requestsBlocked: 0, consoleErrors: [], domBeforeReady: null, canvas: null, sdkStubs: 0, error: null, ms: 0 };
      rows.push(row);
      const context = await browser.newContext({ viewport: { width: DEVICE.width, height: DEVICE.height }, deviceScaleFactor: DEVICE.dpr, isMobile: true, hasTouch: true, userAgent: DEVICE.ua });
      try {
        await context.route('**/*', (route) => {
          const u = route.request().url();
          if (u.startsWith('file:') || u.startsWith('data:') || u.startsWith('blob:')) return route.continue();
          if (SDK_STUBS[u]) {
            row.sdkStubs++;
            return route.fulfill({ status: 200, contentType: 'application/javascript', body: SDK_STUBS[u] });
          }
          row.requestsBlocked++;
          row.requestsAttempted.push(u);
          return route.abort();
        });
        const page = await context.newPage();
        page.on('console', (m) => { if (m.type() === 'error') row.consoleErrors.push(m.text()); });
        page.on('pageerror', (e) => row.consoleErrors.push(`pageerror: ${e.message}`));
        await page.addInitScript(hostMock(id));
        let target = pathToFileURL(entry).href;
        if (id === 'vungle') {
          const host = path.join(dir, 'host.html');
          fs.writeFileSync(host, `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;background:#000"><iframe id="pl" src="${path.basename(entry)}" style="border:0;width:${DEVICE.width}px;height:${DEVICE.height}px"></iframe><script>window.__msgs=[];window.addEventListener('message',function(e){window.__msgs.push(String(e.data))});</script></body></html>`);
          target = pathToFileURL(host).href;
        }
        await page.goto(target, { waitUntil: 'load' });
        const frame = id === 'vungle' ? page.frames().find((f) => f.url().endsWith(path.basename(entry))) || page.frames()[1] : page.mainFrame();
        const evalIn = (fn, arg) => frame.evaluate(fn, arg);
        await frame.waitForFunction(() => window.__PLAYABLE__ && ['ready', 'running', 'error'].includes(window.__PLAYABLE__.state), null, { timeout: 90000 });
        const st = await evalIn(() => window.__PLAYABLE__.state);
        assert.equal(st, 'running', `${label} (LumberCity starts without a tap): state ${st} ${await evalIn(() => window.__PLAYABLE__.error)}`);
        await page.touchscreen.tap(DEVICE.width / 2, DEVICE.height / 2);
        await frame.waitForFunction(() => window.__PLAYABLE__.state === 'running', null, { timeout: 15000 });
        await evalIn((s) => window.__PLAYABLE__.game.controls.setSpeed(s), SPEED);
        const deadline = Date.now() + 900000;
        for (;;) {
          const cur = await evalIn(() => ({ t: window.__PLAYABLE__.game.controls.t, state: window.__PLAYABLE__.state }));
          row.simS = cur.t;
          if (cur.t >= SIM_S || cur.state === 'ended' || Date.now() > deadline) break;
          const target2 = await evalIn(() => {
            const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 4 && r.height > 4 && cs.display !== 'none' && cs.visibility !== 'hidden' && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight ? r : null; };
            const pick = (sel) => { for (const e of document.querySelectorAll(sel)) { const r = vis(e); if (r) { const x = r.left + r.width / 2, y = r.top + r.height / 2; const hit = document.elementFromPoint(x, y); if (hit && (hit === e || e.contains(hit))) return { x, y }; } } return null; };
            return pick('[data-btn$=".confirm"]') || pick('[data-btn^="truck."][data-guided="1"]') || pick('[data-btn][data-state="guided"]') || pick('[data-btn^="unlock"][data-state="affordable"]') || pick('[data-btn^="truck."][data-state="collect"]') || pick('[data-btn^="truck."][data-state="ready"]');
          });
          if (target2) {
            await page.touchscreen.tap(target2.x, target2.y);
            row.taps++;
          }
          await page.waitForTimeout(250);
        }
        row.endReason = await evalIn(() => { const g = window.__PLAYABLE__.game; const s = g && (g.sim || (g.game && g.game.sim)); return ((s && s.result) || {}).reason || null; });
        row.state = await evalIn(() => window.__PLAYABLE__.state);
        const canvas = await frame.locator('canvas').first().screenshot();
        row.canvas = await pixelStats(canvas);
        // end card: fast-forward and tap the CTA by touch
        await evalIn(() => { const g = window.__PLAYABLE__.game; g.fastForward(Math.max(0, 1200 - g.controls.t)); });
        await evalIn(() => window.__PLAYABLE__.game.controls.setSpeed(4));
        await frame.waitForFunction(() => { const e = document.querySelector('[data-endcard]'); const rr = e && e.getBoundingClientRect(); return !!(rr && rr.width > 10 && getComputedStyle(e).display !== 'none'); }, null, { timeout: 60000 });
        await page.waitForTimeout(900);
        const cta = await evalIn(() => {
          for (const e of document.querySelectorAll('[data-endcard] [data-btn="cta"], [data-btn="cta"]')) {
            const rr = e.getBoundingClientRect();
            if (rr.width > 4 && rr.height > 4 && getComputedStyle(e).display !== 'none') {
              const x = rr.left + rr.width / 2, y = rr.top + rr.height / 2; const hit = document.elementFromPoint(x, y);
              if (hit && (hit === e || e.contains(hit))) return { x, y };
            }
          }
          return null;
        });
        assert.ok(cta, `${label}: no tappable CTA on the end card`);
        await page.touchscreen.tap(cta.x, cta.y);
        await page.waitForTimeout(400);
        const host = await evalIn(() => ({ opened: window.__opened, cta: window.__PLAYABLE__.ctaCount, lastCta: window.__PLAYABLE__.lastCta,
          adapter: window.__PLAYABLE__.adapter, dom: window.__domBeforeReady }));
        row.ctaCount = host.cta;
        row.host = { opened: host.opened, adapterSdk: host.adapter && host.adapter.sdk, lastCta: host.lastCta };
        row.domBeforeReady = host.dom;
        if (id === 'vungle') {
          const msgs = await page.evaluate(() => window.__msgs || []);
          row.host.messages = msgs;
          assert.ok(msgs.filter((m) => m === 'download').length >= 1, `${label}: download message from the CTA`);
        }
        // checks
        // a level that the game completes before SIM_S is reported (deviation), not hidden: it must have ended as completed
        assert.ok(row.simS >= SIM_S || /completed/i.test(row.endReason || ''), `${label}: sim ${row.simS} s < ${SIM_S} s and not completed (reason ${row.endReason})`);
        assert.ok(row.taps > 0, `${label}: no real taps were made`);
        assert.equal(row.requestsBlocked, row.requestsAttempted.length, 'bookkeeping');
        assert.equal(row.requestsAttempted.length, 0, `${label}: blocked requests ${row.requestsAttempted.slice(0, 3).join(' ')}`);
        assert.deepEqual(row.consoleErrors, [], `${label}: console errors ${row.consoleErrors.slice(0, 3).join(' | ')}`);
        assert.ok(row.canvas.nonBlank !== false, `${label}: canvas looks blank`);
        assert.ok(row.ctaCount >= 1, `${label}: CTA did not reach the adapter`);
        const want = EXPECT_HOST[id];
        if (id !== 'vungle') assert.ok(host.opened.some((x) => x.startsWith(want)), `${label}: host did not get ${want}: ${host.opened.join(' ')}`);
        if (id === 'applovin') assert.equal(row.domBeforeReady, 0, `applovin: ${row.domBeforeReady} DOM accesses before the MRAID ready event`);
        row.ok = true;
        row.tier = 'e2e';
        row.ms = Date.now() - t0;
        console.log(`  ok   ${label}: ${r.artifact.type} ${r.artifact.bytes} B (${r.report.pctOfLimit} % of ${r.report.limitBasis}), sim ${row.simS.toFixed(1)} s, taps ${row.taps}, cta ${row.ctaCount}, host ${JSON.stringify(row.host.opened)}, blocked 0, errors 0, ${(row.ms / 1000).toFixed(0)} s`);
      } catch (e) {
        failures++;
        row.error = String((e && e.message) || e).split('\n')[0];
        row.ms = Date.now() - t0;
        console.log(`  FAIL ${label}: ${row.error}`);
      } finally {
        await context.close();
      }
    }
  }
} finally {
  await browser.close();
}
if (JSON_OUT) fs.writeFileSync(JSON_OUT, JSON.stringify(rows, null, 1));
const passed = rows.filter((x) => x.ok).length;
console.log(`net e2e: ${passed}/${rows.length} runs passed (tier 3)`);
if (failures) process.exit(1);
