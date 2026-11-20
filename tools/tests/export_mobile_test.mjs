// @browser
// Exported variants opened from file:// in phone-emulated contexts (CONTRACTS_V2 §6, BUILD):
//   iPhone 14 390x844 DPR 3, Pixel 7 412x915 DPR 2.625, iPad 820x1180 DPR 2 (portrait), landscape 844x390 DPR 3,
//   all with isMobile + hasTouch. Every request except file:// is blocked and counted (must be 0 attempted).
//   Tap to play with page.touchscreen.tap, then play with REAL taps (guided > affordable unlock > dispatch) for
//   >= 30 s of sim time, 0 console errors, canvas non-blank, first cash (after the first tap) <= pacing.maxFirstRewardSec,
//   then the end card + CTA are reachable by touch and the CTA calls the network adapter (window.open / mraid.open).
// Run under the lane: node tools/lane.mjs -- node tools/tests/export_mobile_test.mjs
//   [--variants base,rush,builder] runs EVERY device for each listed variant (default: one variant per device, below)
//   [--json file] writes the per-run results (first cash after the first tap, sizes, requests) as JSON
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { exportPlayable } from '../../src/export/index.js';
import { resolveVariant } from '../../src/shared/project.js';
import { normalizeLevel } from '../../src/shared/index.js';
import { nodeExportDefaults } from '../../build/playable_bundle.mjs';
import { ROOT } from '../../build/pack.mjs';
import { launchBrowser, pixelStats } from '../browser.mjs';
import { loadGameplay } from '../../src/games/loader.js';
await loadGameplay('airport'); // ThoMoc: the exporter reads the registry

const SPEED = 2; // controls.setSpeed: real-time multiplier only, fixed sim steps (RUNTIME.md)
const PLAY_SIM_S = 30;
const STORE = 'https://play.google.com/store/apps/details?id=com.example.lumbercity';
const project = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/templates/thomoc_map1.project.json'), 'utf8'));
project.base.config.ad = { ...(project.base.config.ad || {}), storeUrlAndroid: STORE, storeUrlIos: STORE.replace('play.google.com', 'apps.apple.com') };
project.base.params.timeLimit = 90; // ThoMoc: the airport has no session timer by default; the test needs an end card after the fast-forward
const defaults = nodeExportDefaults();
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-mobile-'));

const DEVICES = [
  { name: 'iphone14', width: 390, height: 844, dpr: 3, variant: null, network: 'generic', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' },
  { name: 'pixel7', width: 412, height: 915, dpr: 2.625, variant: 'nhanh', network: 'mraid', ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36' },
  { name: 'ipad', width: 820, height: 1180, dpr: 2, variant: 'nhanh', network: 'generic', ua: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' },
  { name: 'landscape', width: 844, height: 390, dpr: 3, variant: null, network: 'luna', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' },
];

// mraid mock (the host would provide it) + window.open recorder; both record what the CTA called
const HOST_MOCK = `(() => {
  window.__opened = [];
  window.open = (u) => { window.__opened.push(String(u)); return null; };
  if (location.hash.includes('mraid')) {
    const l = {};
    window.mraid = { getState: () => 'default', addEventListener: (n, f) => { (l[n] = l[n] || []).push(f); },
      open: (u) => window.__opened.push('mraid:' + u), isViewable: () => true };
  }
})();`;

const argv = process.argv.slice(2);
const argOf = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const RUNS = argOf('--variants')
  ? argOf('--variants').split(',').flatMap((v) => DEVICES.map((d) => ({ ...d, variant: v === 'base' ? null : v })))
  : DEVICES;
const JSON_OUT = argOf('--json');

const browser = await launchBrowser();
const results = [];
let blockedTotal = 0;
try {
  for (const dev of RUNS) {
    const out = exportPlayable(project, { ...defaults, variantId: dev.variant, network: dev.network });
    const file = path.join(dir, `${dev.name}.html`);
    fs.writeFileSync(file, out.html);
    const level = normalizeLevel(resolveVariant(project, dev.variant));
    const limit = level.pacing.maxFirstRewardSec;

    const context = await browser.newContext({ viewport: { width: dev.width, height: dev.height }, deviceScaleFactor: dev.dpr, isMobile: true, hasTouch: true, userAgent: dev.ua });
    const blocked = [];
    const attempted = [];
    await context.route('**/*', (route) => {
      const u = route.request().url();
      if (u.startsWith('file:')) return route.continue();
      blocked.push(u);
      return route.abort();
    });
    const page = await context.newPage();
    page.on('request', (r) => { const u = r.url(); if (!/^(file|data|blob):/.test(u)) attempted.push(u); });
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    await page.addInitScript(HOST_MOCK);
    const t0 = Date.now();
    await page.goto(pathToFileURL(file).href + (dev.network === 'mraid' ? '#mraid' : ''), { waitUntil: 'load' });
    await page.waitForFunction(() => window.__PLAYABLE__ && ['ready', 'running', 'error'].includes(window.__PLAYABLE__.state), null, { timeout: 60000 });
    const loadMs = Date.now() - t0;
    assert.equal(await page.evaluate(() => window.__PLAYABLE__.state), 'running', `${dev.name} (LumberCity starts without a tap): ${await page.evaluate(() => window.__PLAYABLE__.error)}`);

    // tap to play (touch)
    await page.touchscreen.tap(dev.width / 2, dev.height / 2);
    await page.waitForFunction(() => window.__PLAYABLE__.state === 'running', null, { timeout: 10000 });
    await page.evaluate((s) => window.__PLAYABLE__.game.controls.setSpeed(s), SPEED);

    // play with real taps on the button the game asks for
    let taps = 0;
    // FINAL: under load (2 jobs + lane on 2 cores) the sim runs slower than SPEED x wall time (frame dt cap), 240 s was
    // not always enough for 30 s of sim time; the loop exits as soon as the sim time is reached
    const deadline = Date.now() + 480000;
    for (;;) {
      const st = await page.evaluate(() => ({ t: window.__PLAYABLE__.game.controls.t, state: window.__PLAYABLE__.state }));
      if (st.t >= PLAY_SIM_S || st.state === 'ended' || Date.now() > deadline) break;
      const target = await page.evaluate(() => {
        const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 4 && r.height > 4 && cs.display !== 'none' && cs.visibility !== 'hidden' && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight ? r : null; };
        const pick = (sel) => { for (const e of document.querySelectorAll(sel)) { const r = vis(e); if (r) { const x = r.left + r.width / 2, y = r.top + r.height / 2; const hit = document.elementFromPoint(x, y); if (hit && (hit === e || e.contains(hit))) return { x, y, id: e.dataset.btn, state: e.dataset.state || '' }; } } return null; };
        return pick('[data-btn$=".confirm"]') || pick('[data-btn^="truck."][data-guided="1"]') || pick('[data-btn][data-state="guided"]') || pick('[data-btn^="unlock"][data-state="affordable"]') || pick('[data-btn^="truck."][data-state="collect"]') || pick('[data-btn^="truck."][data-state="ready"]') /* UIBTN: confirm first, per-truck buttons */;
      });
      if (target) { await page.touchscreen.tap(target.x, target.y); taps++; }
      await page.waitForTimeout(250);
    }
    const play = await page.evaluate(() => {
      const c = window.__PLAYABLE__.game.controls;
      const ev = c.getEvents();
      const tapsRec = c.getTaps();
      const cash = ev.find((e) => e.type === 'cash_collect' || e.type === 'cash.gain');
      return { t: c.t, taps: tapsRec.length, firstTap: tapsRec.length ? tapsRec[0].t : null, firstCash: cash ? cash.t : null, audioSkipped: window.__PLAYABLE__.audioSkipped, ended: window.__PLAYABLE__.state === 'ended', reason: (window.__PLAYABLE__.game.sim.result || {}).reason || null };
    });
    const png = await page.locator('canvas').first().screenshot();
    const stats = await pixelStats(png);
    await page.screenshot({ path: path.join(ROOT, 'data/_shots', `export_mobile_${dev.name}${RUNS === DEVICES ? "" : "_" + (dev.variant || "base")}.png`) });

    // end card: fast-forward the rest of the session, then reach the CTA by touch
    await page.evaluate(() => { const g = window.__PLAYABLE__.game; g.fastForward(Math.max(0, 1200 - g.controls.t)); });
    await page.evaluate(() => window.__PLAYABLE__.game.controls.setSpeed(4));
    await page.waitForFunction(() => { const e = document.querySelector('[data-endcard]'); const r = e && e.getBoundingClientRect(); return !!(r && r.width > 10 && getComputedStyle(e).display !== 'none'); }, null, { timeout: 30000 });
    await page.waitForTimeout(900); // end card enter animation
    const cta = await page.evaluate(() => {
      for (const e of document.querySelectorAll('[data-endcard] [data-btn="cta"], [data-btn="cta"]')) {
        const r = e.getBoundingClientRect();
        if (r.width > 4 && r.height > 4 && getComputedStyle(e).display !== 'none') {
          const x = r.left + r.width / 2, y = r.top + r.height / 2; const hit = document.elementFromPoint(x, y);
          if (hit && (hit === e || e.contains(hit))) return { x, y, w: r.width, h: r.height };
        }
      }
      return null;
    });
    assert.ok(cta, `${dev.name}: no tappable CTA on the end card`);
    await page.touchscreen.tap(cta.x, cta.y);
    await page.waitForTimeout(300);
    const host = await page.evaluate(() => ({ ctaCount: window.__PLAYABLE__.ctaCount, lastCta: window.__PLAYABLE__.lastCta, opened: window.__opened, state: window.__PLAYABLE__.state }));
    await page.screenshot({ path: path.join(ROOT, 'data/_shots', `export_mobile_${dev.name}${RUNS === DEVICES ? "" : "_" + (dev.variant || "base")}_end.png`) });
    await context.close();

    const r = { device: dev.name, variant: dev.variant || 'base', network: dev.network, bytes: out.bytes, loadMs, simT: play.t, end: play.reason, playerTaps: play.taps, tapsSent: taps,
      firstCashFromTap: play.firstCash !== null && play.firstTap !== null ? +(play.firstCash - play.firstTap).toFixed(2) : null, limit,
      nonBlank: stats.nonBlank, cta: host.ctaCount, opened: host.opened, blocked: blocked.length, attempted: attempted.length, errors, audioSkipped: play.audioSkipped };
    results.push(r);
    blockedTotal += blocked.length + attempted.length;
    console.log(JSON.stringify(r));
    assert.equal(errors.length, 0, `${dev.name}: console errors ${errors.join(' | ')}`);
    assert.equal(blocked.length, 0, `${dev.name}: blocked requests ${blocked.join(', ')}`);
    assert.equal(attempted.length, 0, `${dev.name}: external requests attempted ${attempted.join(', ')}`);
    // >= 30 s of play, or the player reached the goal earlier by touch (Rush: earn $600)
    assert.ok(play.t >= PLAY_SIM_S || (play.ended && /completed/i.test(play.reason || '')), `${dev.name}: only ${play.t} s of sim time (${play.reason})`);
    assert.ok(play.taps >= 2, `${dev.name}: only ${play.taps} player taps reached the game`);
    assert.ok(stats.nonBlank, `${dev.name}: canvas blank`);
    assert.ok(r.firstCashFromTap !== null && r.firstCashFromTap <= limit, `${dev.name}: first cash ${r.firstCashFromTap} s after the first tap (limit ${limit} s)`);
    assert.ok(host.ctaCount >= 1, `${dev.name}: CTA tap not handled`);
    assert.ok(host.lastCta && host.lastCta.ok, `${dev.name}: network adapter did not open the store`);
    assert.ok(host.opened.length >= 1 && (dev.network !== 'mraid' || host.opened[0].startsWith('mraid:')), `${dev.name}: adapter call not seen (${host.opened})`);
  }
} finally {
  await browser.close();
  fs.rmSync(dir, { recursive: true, force: true });
}
if (JSON_OUT) fs.writeFileSync(JSON_OUT, JSON.stringify(results, null, 1));
console.log(`devices ${results.length}, blocked/attempted external requests ${blockedTotal}`);
console.log('export_mobile_test ok');
