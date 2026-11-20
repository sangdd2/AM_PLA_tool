// @browser
// EDITOR tutorial tab (Hướng dẫn) in the built studio: default Map4 steps, the live game runs the sequence layer (intro
// camera, hand on the gate-0 unlock button), REAL pointer taps on the hand target advance the steps, pick a target by
// clicking in the game, add / reorder / delete + undo. Screenshots data/_shots/editor_tutorial*.png.
//   node tools/lane.mjs -- node tools/tests/editor_tutorial_test.mjs
import assert from 'node:assert/strict';
import path from 'node:path';
import { launchBrowser, openStudio, stepper, SHOTS } from './editor_util.mjs';

const { step, results } = stepper();
const browser = await launchBrowser();
// screen centre of the tutorial hand target (the sequence overlay's fingertip) in page coordinates
// the doc's tutHand group centre = the target point (or the overlay hand's fingertip when the doc UI is off)
const handTip = (page) => page.evaluate(() => {
  const g = document.querySelector('[data-workspace-tutorial] [data-ui="doc.tutHand"]');
  if (g && getComputedStyle(g).display !== 'none') { const r = g.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
  const h = document.querySelector('[data-workspace-tutorial] [data-sq="hand"]');
  if (!h || h.style.display === 'none') return null;
  const r = h.getBoundingClientRect();
  return { x: r.left + r.width * 0.14, y: r.top + r.height * 0.1 };
});
const seqState = (page) => page.evaluate(() => { const g = window.__tutorialGame; const s = g && g.view.sequence.rules.state; return s ? { step: s.step, id: s.stepId, done: s.done, active: s.active, target: s.target, t: +g.controls.t.toFixed(2), fov: +g.view.camera.fov.toFixed(2) } : null; });
async function tapUntil(page, want, ms = 20000) {
  const t0 = Date.now();
  let taps = 0;
  while (Date.now() - t0 < ms) {
    const s = await seqState(page);
    if (want(s)) return { taps, ...s };
    const p = await handTip(page);
    if (p) { await page.mouse.click(p.x, p.y); taps++; }
    await page.waitForTimeout(400);
  }
  throw new Error('timeout ' + JSON.stringify(await seqState(page)));
}
try {
  const { page, errors } = await openStudio(browser, { width: 1500, height: 950 });
  await step('open Hướng dẫn tab', async () => {
    await page.click('[data-win="tutorial"]');
    await page.waitForSelector('[data-workspace-tutorial]');
    await page.waitForFunction(() => window.__tutorialGame && window.__tutorialGame.view && window.__tutorialGame.view.sequence, null, { timeout: 60000 });
    const n = await page.locator('[data-tu-step]').count();
    assert.equal(n, 5);
    return { steps: n };
  });
  await step('intro camera follows (fov 11) then gameplay (fov 40)', async () => {
    await page.evaluate(() => window.__tutorial.live.restart());
    await page.waitForFunction(() => window.__tutorialGame && window.__tutorialGame.controls.t > 0.6 && window.__tutorialGame.controls.t < 2.5, null, { timeout: 30000 });
    const a = await seqState(page);
    await page.waitForFunction(() => window.__tutorialGame.controls.t > 4.3, null, { timeout: 30000 });
    const b = await seqState(page);
    assert.ok(Math.abs(a.fov - 11) < 0.01, 'intro fov ' + a.fov);
    assert.ok(Math.abs(b.fov - 40) < 0.01, 'gameplay fov ' + b.fov);
    return { introFov: a.fov, at: a.t, gameplayFov: b.fov, at2: b.t };
  });
  await step('hand on gate 0 unlock button after the intro', async () => {
    await page.waitForFunction(() => { const h = document.querySelector('[data-workspace-tutorial] [data-ui="doc.tutHand"]'); return h && getComputedStyle(h).display !== 'none'; }, null, { timeout: 20000 });
    const s = await seqState(page);
    assert.equal(s.id, 'gate0');
    assert.deepEqual([s.target.kind, s.target.index], ['gate', 0]);
    const txt = await page.textContent('[data-workspace-tutorial] [data-ui="doc.tutText"]');
    await page.locator('[data-workspace-tutorial]').screenshot({ path: path.join(SHOTS, 'editor_tutorial.png') });
    return { step: s.id, text: txt, t: s.t };
  });
  await step('real taps on the hand target finish the Map4 steps', async () => {
    const r1 = await tapUntil(page, (s) => s.step >= 1);
    const r2 = await tapUntil(page, (s) => s.step >= 2);
    await page.locator('[data-workspace-tutorial] .tu-phone').screenshot({ path: path.join(SHOTS, 'editor_tutorial_collect.png') });
    const r3 = await tapUntil(page, (s) => s.step >= 3, 30000);
    const r4 = await tapUntil(page, (s) => s.done, 30000);
    return { gate0: r1.t, dispatch: r2.t, collect: r3.t, done: r4.t, taps: r1.taps + r2.taps + r3.taps + r4.taps };
  });
  await step('add, reorder, delete steps + undo', async () => {
    await page.click('[data-tu-step="0"]');
    await page.click('[data-tu="add"]');
    let n = await page.locator('[data-tu-step]').count();
    assert.equal(n, 6);
    const own = await page.evaluate(() => window.__studio.level.tutorial.steps.map((s) => s.id));
    await page.locator('[data-tu-step="1"] button[title]').first().click(); // ↑ : new step to the top
    const moved = await page.evaluate(() => window.__studio.level.tutorial.steps.map((s) => s.id));
    assert.equal(moved[0], own[1]);
    await page.click('[data-tu-del="0"]');
    n = await page.locator('[data-tu-step]').count();
    assert.equal(n, 5);
    await page.evaluate(() => window.__studio.undo());
    n = await page.locator('[data-tu-step]').count();
    assert.equal(n, 6);
    await page.evaluate(() => { window.__studio.undo(); window.__studio.undo(); });
    return { added: own[1], movedFirst: moved[0], afterUndo: n };
  });
  await step('edit text, hand and mask of a step', async () => {
    await page.click('[data-tu-step="1"]');
    await page.fill('[data-tu="text"]', 'Chạm máy bay đi nào!');
    await page.click('[data-tu-mask="spot"]');
    await page.click('[data-tu-anim="bounce"]');
    await page.fill('[data-tu="offX"]', '12');
    await page.locator('[data-tu="offX"]').blur();
    const s = await page.evaluate(() => window.__studio.level.tutorial.steps[1]);
    assert.equal(s.text, 'Chạm máy bay đi nào!');
    assert.equal(s.mask, 'spot');
    assert.equal(s.hand.anim, 'bounce');
    assert.equal(s.hand.offset[0], 12);
    return { text: s.text, mask: s.mask, anim: s.hand.anim, off: s.hand.offset };
  });
  await step('pick a target by clicking the gate unlock button in the game', async () => {
    await page.evaluate(() => window.__tutorial.live.restart()); // fresh game: gate 0 (free) shows its unlock pin
    await page.waitForTimeout(1500);
    await page.waitForFunction(() => window.__tutorialGame && window.__tutorialGame.view && window.__tutorialGame.controls.t > 5, null, { timeout: 30000 });
    await page.click('[data-tu-step="2"]');
    await page.click('[data-tu="pick"]');
    await page.waitForSelector('[data-tu-pick]');
    // the next-gate launcher (unlock.1) of the live game, or the gate 0 position when it is not shown
    const p = await page.evaluate(() => {
      for (const el of document.querySelectorAll('[data-workspace-tutorial] .tu-game [data-btn="unlock.1"]')) {
        const r = el.getBoundingClientRect();
        if (r.width) return { x: r.left + r.width / 2, y: r.top + r.height / 2, how: 'unlock.1' };
      }
      return null;
    });
    assert.ok(p, 'unlock.1 visible');
    await page.mouse.click(p.x, p.y);
    const tg = await page.evaluate(() => window.__studio.level.tutorial.steps[2].target);
    assert.equal(tg.kind, 'gate');
    return { picked: tg, via: p.how };
  });
  await step('zero console errors', async () => { assert.deepEqual(errors, []); return { errors: 0 }; });
} catch (e) {
  results.push(['run', 'FAIL']);
  console.error('FATAL', e.message);
} finally {
  await browser.close();
}
const failed = results.filter((r) => r[1] !== 'PASS').length;
console.log(`editor_tutorial: ${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
