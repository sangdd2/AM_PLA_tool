// @browser
// 'Xem thử' controls: speed 0.5/1/2/4 (sim clock follows wall time x speed, never freezes, back to 1x), replay ('Chơi lại'
// resets sim / tutorial / end card / cash), rotate (Dọc/Ngang swaps the device size, game re-lays out), no console errors.
//   node tools/lane.mjs -- node tools/tests/preview_controls_test.mjs
import assert from 'node:assert/strict';
import { launchBrowser, openShell, ensureProject, stepper } from './shell_util.mjs';
import { pixelStats } from '../browser.mjs';

const browser = await launchBrowser();
const { step, results } = stepper();
let errors = [];
try {
  const shell = await openShell(browser, { width: 1600, height: 1000 });
  const { page } = shell;
  errors = shell.errors;
  await ensureProject(page);
  await page.evaluate(() => window.__studio.setWorkspace('preview'));
  await page.waitForFunction(() => window.__playtest && window.__playtest.sim, null, { timeout: 60000 });
  const simT = () => page.evaluate(() => window.__playtest.sim.t);
  const frames = () => page.evaluate(() => window.__fr || 0);
  await page.evaluate(() => { const v = window.__playtest.view; const u = v.update; v.update = (...a) => { window.__fr = (window.__fr || 0) + 1; return u(...a); }; });

  // sim time per wall second at each speed (the sim must keep running, incl. the way back to 1x)
  const rate = async (sp) => {
    await page.click(`.pv-bar .seg button:text-is("${sp}x")`);
    await page.waitForTimeout(300);
    const [t0, f0, w0] = [await simT(), await frames(), Date.now()];
    await page.waitForTimeout(3000);
    const [t1, f1, w1] = [await simT(), await frames(), Date.now()];
    return { sp, ratio: +((t1 - t0) / ((w1 - w0) / 1000)).toFixed(2), frames: f1 - f0 };
  };
  for (const sp of [1, 0.5, 2, 4, 1]) {
    await step(`speed ${sp}x runs at ~${sp}x`, async () => {
      const r = await rate(sp);
      assert.ok(r.frames > 3, 'view frames keep coming ' + JSON.stringify(r));
      assert.ok(r.ratio > sp * 0.6 && r.ratio < sp * 1.4, 'sim/wall ratio ' + JSON.stringify(r));
      return r;
    });
  }
  await step('pause at 2x holds, resume continues at 2x', async () => {
    await page.click('.pv-bar .seg button:text-is("2x")');
    await page.click('[data-pv="play"]');
    const a = await simT(); await page.waitForTimeout(800); const b = await simT();
    assert.equal(a, b, 'paused');
    await page.click('[data-pv="play"]');
    await page.waitForTimeout(1500);
    assert.ok((await simT()) > b + 1, 'resumed');
    await page.click('.pv-bar .seg button:text-is("1x")');
  });

  await step('replay resets sim, cash, tutorial, end card, intro camera', async () => {
    await page.locator('.pv-bar .tog').click(); // bot on: the playable is rebuilt and plays
    await page.waitForFunction(() => window.__playtest && window.__playtest.sim, null, { timeout: 60000 });
    await page.waitForTimeout(500);
    await page.evaluate(() => window.__preview.seek(60));
    await page.waitForTimeout(600);
    const before = await page.evaluate(() => { const g = window.__playtest; const s = g.sim.snapshot(); return { t: g.sim.t, cash: s.cash, tut: g.view.sequence.rules.state.step, seq: (window.__seq0 = g.view.sequence) && 1 }; });
    assert.ok(before.t > 10 && before.cash > 0, 'played: ' + JSON.stringify(before));
    await page.click('button[aria-label="Chơi lại"]');
    await page.waitForTimeout(400);
    const after = await page.evaluate(() => { const g = window.__playtest; const s = g.sim.snapshot(); const st = g.view.sequence.rules.state;
      return { t: g.sim.t, cash: s.cash, start: g.sim.snapshot().cash === g.level.params.startingCash, tutStep: st.step, tutDone: st.done, endCard: !!st.endCard, newSeq: g.view.sequence !== window.__seq0, done: g.sim.done, running: g.controls.running }; });
    assert.ok(after.t < 1.5 && after.start && after.newSeq && !after.endCard && !after.done && after.running, 'reset: ' + JSON.stringify(after));
    return after;
  });
  await step('replay while paused redraws and stays paused', async () => {
    await page.click('[data-pv="play"]');
    await page.click('button[aria-label="Chơi lại"]');
    await page.waitForTimeout(300);
    const r = await page.evaluate(() => ({ t: window.__playtest.sim.t, running: window.__playtest.controls.running }));
    assert.ok(r.t === 0 && !r.running, JSON.stringify(r));
    await page.click('[data-pv="play"]');
  });
  await step('replay from the end card hides it', async () => {
    await page.evaluate(() => window.__preview.seek(500));
    await page.waitForTimeout(1500);
    const e = await page.evaluate(() => ({ done: window.__playtest.sim.done, end: window.__playtest.view.sequence.rules.state.endCard }));
    await page.click('button[aria-label="Chơi lại"]');
    await page.waitForTimeout(500);
    const a = await page.evaluate(() => ({ done: window.__playtest.sim.done, end: window.__playtest.view.sequence.rules.state.endCard, t: window.__playtest.sim.t }));
    assert.ok(!a.done && !a.end && a.t < 2, JSON.stringify({ e, a }));
    return { e, a };
  });

  const size = () => page.evaluate(() => { const s = document.querySelector('.pv-screen'); const c = s.querySelector('canvas'); return { w: s.clientWidth, h: s.clientHeight, cw: c.clientWidth, ch: c.clientHeight, aspect: +window.__playtest.view.camera.aspect.toFixed(3) }; });
  const nonBlank = async () => pixelStats(await page.locator('.pv-view canvas').screenshot()).then((s) => s.nonBlank);
  await step('rotate to landscape swaps size, game re-lays out and renders', async () => {
    const p = await size();
    assert.ok(p.h > p.w, 'portrait first ' + JSON.stringify(p));
    await page.click('[data-pv-ori="landscape"]');
    await page.waitForTimeout(800);
    const l = await size();
    assert.ok(l.w === p.h && l.h === p.w && l.cw === l.w && l.ch === l.h && l.aspect > 1, JSON.stringify({ p, l }));
    assert.ok(await nonBlank(), 'canvas non-blank');
    return l;
  });
  await step('device select works in landscape', async () => {
    await page.click('[data-device="ipad"]');
    await page.waitForTimeout(800);
    const l = await size();
    assert.ok(l.w === 1080 && l.h === 810 && l.cw === 1080 && l.aspect > 1.3, JSON.stringify(l));
    assert.ok(await nonBlank(), 'canvas non-blank');
    await page.click('[data-device="iphone-14"]');
    await page.waitForTimeout(500);
    assert.deepEqual([(await size()).w, (await size()).h], [844, 390]);
  });
  await step('rotate back to portrait', async () => {
    await page.click('[data-pv-ori="portrait"]');
    await page.waitForTimeout(800);
    const p = await size();
    assert.ok(p.w === 390 && p.h === 844 && p.cw === 390 && p.aspect < 1, JSON.stringify(p));
    assert.ok(await nonBlank(), 'canvas non-blank');
  });
  await step('rotate keeps time moving and the Giao diện (UI) dock has no rotate control', async () => {
    const a = await simT(); await page.waitForTimeout(700);
    assert.ok((await simT()) > a);
    await page.evaluate(() => window.__studio.setWorkspace('ui'));
    await page.waitForTimeout(500);
    assert.equal(await page.locator('[data-workspace="ui"] [data-pv-ori]').count(), 0);
  });
  await step('no console errors', async () => { assert.deepEqual(errors, []); });
} finally {
  await browser.close();
}
const failed = results.filter(([, r]) => r !== 'PASS').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
