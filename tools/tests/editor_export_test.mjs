// @browser
// EDITOR in the EXPORTED ad (generic + applovin HTML, phone 390x844 touch): intro camera (follow fov 11 -> gameplay fov 40),
// HUD money bar from the Map4 UI document, tutorial hand + text, REAL touch taps on the hand target advance the Map4 steps,
// tracking events (window.__PLAYABLE__.events + adapter ring buffer / ALPlayableAnalytics), end card after N taps with
// "button only" (a card tap is refused, the CTA button opens the store), outro camera + end card at the goal.
// Screenshots data/_shots/editor_export_*.png.   node tools/lane.mjs -- node tools/tests/editor_export_test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { exportPlayable } from '../../src/export/index.js';
import { nodeExportDefaults } from '../../build/playable_bundle.mjs';
import { ROOT } from '../../build/pack.mjs';
import { launchBrowser } from '../browser.mjs';
import { loadGameplay } from '../../src/games/loader.js';
import { stepper, SHOTS } from './editor_util.mjs';
await loadGameplay('airport');

const { step, results } = stepper();
const STORE = 'https://play.google.com/store/apps/details?id=com.horus.airport.tycoon';
const tpl = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/templates/thomoc_map1.project.json'), 'utf8'));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-editor-'));
const MOCK = `(() => { window.__opened = []; window.open = (u) => { window.__opened.push(String(u)); return null; };
  window.__al = []; if (location.hash.includes('al')) window.ALPlayableAnalytics = { trackEvent: (e) => window.__al.push(e) }; })();`;
function build(patch, network = 'generic') {
  const p = JSON.parse(JSON.stringify(tpl));
  p.base.config.ad = { ...p.base.config.ad, storeUrlAndroid: STORE };
  patch(p.base);
  const out = exportPlayable(p, { ...nodeExportDefaults(), network });
  const file = path.join(dir, `ad_${network}_${Math.random().toString(36).slice(2, 7)}.html`);
  fs.writeFileSync(file, out.html);
  return { file, bytes: out.bytes };
}
const browser = await launchBrowser();
async function open(file, hash = '') {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(MOCK);
  await page.goto(pathToFileURL(file).href + hash);
  await page.waitForFunction(() => window.__PLAYABLE__ && window.__PLAYABLE__.state === 'running' && window.__PLAYABLE__.game.view.sequence, null, { timeout: 90000 });
  return { page, ctx, errors };
}
const st = (page) => page.evaluate(() => { const g = window.__PLAYABLE__.game, s = g.view.sequence.rules.state; return { t: +g.controls.t.toFixed(2), step: s.step, id: s.stepId, done: s.done, end: s.endCard, why: s.endReason, fov: +g.view.camera.fov.toFixed(2), taps: s.taps }; });
const handTip = (page) => page.evaluate(() => {
  const n = document.querySelector('[data-ui="doc.tutHandImg"]') || document.querySelector('[data-sq="hand"]');
  const g = document.querySelector('[data-ui="doc.tutHand"]');
  const vis = (e) => e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0;
  if (!vis(g || n)) return null;
  const r = (g || n).getBoundingClientRect(); // tutHand group: its centre is the target point
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
});
async function tapUntil(page, want, ms = 30000) {
  const t0 = Date.now(); let taps = 0;
  while (Date.now() - t0 < ms) {
    const s = await st(page);
    if (want(s)) return { ...s, taps };
    const p = await handTip(page);
    if (p) { await page.touchscreen.tap(p.x, p.y); taps++; }
    await page.waitForTimeout(350);
  }
  throw new Error('timeout ' + JSON.stringify(await st(page)));
}

try {
  const A = build(() => {});
  console.log('export generic bytes', A.bytes);
  const { page, ctx, errors } = await open(A.file);
  await step('export < 5 MB', async () => { assert.ok(A.bytes < 5e6); return { bytes: A.bytes }; });
  await step('intro camera follows the first plane, then gameplay', async () => {
    await page.waitForFunction(() => window.__PLAYABLE__.game.controls.t > 0.5, null, { timeout: 20000 });
    const a = await st(page);
    await page.screenshot({ path: path.join(SHOTS, 'editor_export_intro.png') });
    await page.waitForFunction(() => window.__PLAYABLE__.game.controls.t > 4.5, null, { timeout: 30000 });
    const b = await st(page);
    assert.equal(a.fov, 11); assert.equal(b.fov, 40);
    return { introFov: a.fov, at: a.t, gameplayFov: b.fov, at2: b.t };
  });
  await step('Map4 UI doc: money bar shown, built-in money hidden', async () => {
    const r = await page.evaluate(() => {
      const d = document.querySelector('[data-ui="doc.moneyBar"]'); const b = document.querySelector('[data-ui="money"]');
      return { doc: d && getComputedStyle(d).display !== 'none' && d.getBoundingClientRect().width > 10, docText: document.querySelector('[data-ui="doc.cashText"]')?.textContent, builtin: b ? getComputedStyle(b).visibility : 'none' };
    });
    assert.ok(r.doc); assert.equal(r.builtin, 'hidden');
    return r;
  });
  await step('tutorial hand + Vietnamese text on gate 0 after the intro', async () => {
    await page.waitForFunction(() => { const g = document.querySelector('[data-ui="doc.tutHand"]'); return g && getComputedStyle(g).display !== 'none'; }, null, { timeout: 20000 });
    const s = await st(page);
    const text = await page.evaluate(() => document.querySelector('[data-ui="doc.tutText"]')?.textContent);
    await page.screenshot({ path: path.join(SHOTS, 'editor_export_tutorial.png') });
    assert.equal(s.id, 'gate0');
    return { step: s.id, text };
  });
  await step('real touch taps on the hand finish the tutorial', async () => {
    const r1 = await tapUntil(page, (s) => s.step >= 2);
    const r2 = await tapUntil(page, (s) => s.step >= 3);
    await page.screenshot({ path: path.join(SHOTS, 'editor_export_unlock.png') });
    const r3 = await tapUntil(page, (s) => s.done, 40000);
    return { dispatchDone: r1.t, collectDone: r2.t, allDone: r3.t, taps: r1.taps + r2.taps + r3.taps };
  });
  await step('tracking events in the ad', async () => {
    const ev = await page.evaluate(() => window.__PLAYABLE__.events.map((e) => e.name));
    const ring = await page.evaluate(() => window.__PLAYABLE__.adapterLog().filter((c) => c[1] === 'track').length);
    for (const n of ['game_start', 'first_interaction', 'tutorial_step', 'tutorial_done', 'unlock']) assert.ok(ev.includes(n), n);
    return { events: [...new Set(ev)], ringTrack: ring };
  });
  await step('goal: outro camera fov 15 then the Map4 end card + CTA', async () => {
    // play on greedily (buy everything) until the goal
    for (let i = 0; i < 300; i++) {
      const s = await st(page);
      if (s.end) break;
      await page.evaluate(() => { const g = window.__PLAYABLE__.game, snap = g.sim.snapshot(); const p = snap.planes.find((q) => q.tappable); if (p) g.view.press('truck.' + p.id); for (const k of ['gate', 'slot']) { const x = snap[k + 's'].find((q) => q.canUnlock); if (x) g.controls && window.__PLAYABLE__.game.sim.cmd.unlock(k, x.index); } });
      await page.waitForTimeout(200);
      if (await page.evaluate(() => window.__PLAYABLE__.game.view.sequence.goalAt != null)) break;
    }
    await page.waitForFunction(() => window.__PLAYABLE__.game.view.sequence.goalAt != null, null, { timeout: 60000 });
    await page.waitForFunction(() => { const s = window.__PLAYABLE__.game.view.sequence; return window.__PLAYABLE__.game.controls.t - s.goalAt > 1.1; }, null, { timeout: 20000 });
    const fov = await page.evaluate(() => +window.__PLAYABLE__.game.view.camera.fov.toFixed(2));
    await page.waitForFunction(() => { const e = document.querySelector('[data-ui="doc.endCard"]'); return e && getComputedStyle(e.closest('.su-screen')).display !== 'none'; }, null, { timeout: 20000 });
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(SHOTS, 'editor_export_endcard.png') });
    const cta = await page.evaluate(() => { const e = document.querySelector('[data-ui="doc.ctaButton"]'); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; });
    await page.touchscreen.tap(cta.x, cta.y);
    await page.waitForTimeout(300);
    const r = await page.evaluate(() => ({ opened: window.__opened, cta: window.__PLAYABLE__.ctaCount, ev: window.__PLAYABLE__.events.map((e) => e.name).filter((n) => ['goal', 'endcard', 'cta_click', 'end'].includes(n)) }));
    assert.equal(fov, 15);
    assert.ok(r.opened.includes(STORE));
    return { outroFov: fov, ctaPx: [Math.round(cta.w), Math.round(cta.h)], ...r };
  });
  await step('zero console errors (generic)', async () => { assert.deepEqual(errors, []); return { errors: 0 }; });
  await ctx.close();

  // ---- end card after 3 taps, button only, AppLovin analytics
  const B = build((l) => { l.config.ad.endCard = { afterTaps: 3, tap: 'button', color: '#e0301e', textColor: '#ffffff', pulse: false }; l.ui.strings.cta = 'Tải ngay'; }, 'applovin');
  const o2 = await open(B.file, '#al');
  await step('end card after 3 taps; card tap refused, CTA button opens the store (AppLovin events)', async () => {
    const p = o2.page;
    await tapUntil(p, (s) => s.end, 60000);
    await p.waitForTimeout(800);
    await p.screenshot({ path: path.join(SHOTS, 'editor_export_endcard_taps.png') });
    const before = await p.evaluate(() => window.__PLAYABLE__.ctaCount);
    await p.touchscreen.tap(60, 120); // the card, away from the button
    await p.waitForTimeout(300);
    const afterCard = await p.evaluate(() => window.__PLAYABLE__.ctaCount);
    const cta = await p.evaluate(() => { const e = document.querySelector('[data-ui="doc.ctaButton"]'); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, bg: getComputedStyle(e.firstChild).backgroundColor, text: document.querySelector('[data-ui="doc.ctaText"]').textContent }; });
    await p.touchscreen.tap(cta.x, cta.y);
    await p.waitForTimeout(400);
    const r = await p.evaluate(() => ({ cta: window.__PLAYABLE__.ctaCount, al: window.__al, why: window.__PLAYABLE__.game.view.sequence.rules.state.endReason }));
    assert.equal(afterCard, before, 'card tap refused');
    assert.equal(r.cta, before + 1);
    assert.equal(r.why, 'taps');
    assert.ok(r.al.includes('ENDCARD_SHOWN') && r.al.includes('CTA_CLICKED') && r.al.includes('DISPLAYED'));
    return { why: r.why, ctaText: cta.text, ctaBg: cta.bg, al: r.al, bytes: B.bytes };
  });
  await step('zero console errors (applovin)', async () => { assert.deepEqual(o2.errors, []); return { errors: 0 }; });
} catch (e) {
  results.push(['run', 'FAIL']);
  console.error('FATAL', e.message);
} finally {
  await browser.close();
}
const failed = results.filter((r) => r[1] !== 'PASS').length;
console.log(`editor_export: ${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
