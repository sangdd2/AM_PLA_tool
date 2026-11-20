// @browser
// Intro/Outro timeline multi-select: pure helpers (toggle, group-move clamping) + a browser probe on the built studio
// (Shift+click, group drag = ONE undo step, Ctrl+A, Delete, inspector '<n> clips đã chọn'). Screenshot: data/_shots/io_multiselect.png
// Run: node tools/lane.mjs -- node tools/tests/introoutro_multiselect_test.mjs
import assert from 'node:assert/strict';
import { toggleId, groupDelta, rectsHit } from '../../src/app/introoutro/select.js';
import { loadGameplay as __loadGp } from '../../src/games/loader.js';
await __loadGp('airport'); // ThoMoc: node-side exports read the registry

const snap = (v) => Math.round(v / 0.05) * 0.05;
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
assert.deepEqual(toggleId(['a'], 'b'), ['a', 'b']);
assert.deepEqual(toggleId(['a', 'b'], 'a'), ['b']);
close(groupDelta([1, 2], 1, 0.52, snap), 0.5);            // snapped on the dragged clip
close(groupDelta([0.3, 2], 2, -1, snap), -0.3);           // clamped: earliest clip stops at 0
close(groupDelta([0.3, 2], 0.3, 10, snap, 8), 8 - 2);      // clamped at the max (latest clip stops at maxAt)
close(groupDelta([1], 1, -0.5, snap), -0.5);
assert.ok(rectsHit({ left: 0, right: 10, top: 0, bottom: 10 }, { left: 9, right: 20, top: 9, bottom: 20 }));
assert.ok(!rectsHit({ left: 0, right: 10, top: 0, bottom: 10 }, { left: 10, right: 20, top: 0, bottom: 10 }));
console.log('ok pure helpers');

const { openShell, ensureProject, launchBrowser, stepper, SHOTS } = await import('./shell_util.mjs');
const path = await import('node:path');
const { step, results } = stepper();
const browser = await launchBrowser();
let page, errors;
try {
  ({ page, errors } = await openShell(browser, { width: 1440, height: 900 }));
  await ensureProject(page);
  await page.evaluate(() => window.__studio.setWorkspace('introoutro'));
  await page.waitForSelector('[data-io-timeline] [data-block]', { timeout: 60000 });
  const ats = () => page.$$eval("[data-io-timeline] [data-block]", (e) => Object.fromEntries(e.map((x) => [x.dataset.block, parseFloat(x.style.left)]))); // px; a built-in preset has no own copy until the first edit
  const ids = await page.$$eval('[data-io-timeline] [data-block]', (e) => e.map((x) => x.dataset.block));
  assert.ok(ids.length >= 3, 'need >= 3 clips');
  const [a, b, c] = ids;
  await step('shift+click selects several; plain click selects one', async () => {
    await page.click(`[data-block="${a}"]`);
    assert.equal(await page.$$eval('.io-clip.sel', (e) => e.length), 1);
    await page.click(`[data-block="${b}"]`, { modifiers: ['Shift'] });
    await page.click(`[data-block="${c}"]`, { modifiers: ['Control'] });
    assert.equal(await page.$$eval('.io-clip.sel', (e) => e.length), 3);
    assert.match(await page.textContent('[data-io-inspector]'), /3 clip/);
    await page.click(`[data-block="${a}"]`, { modifiers: ['Shift'] });
    assert.equal(await page.$$eval('.io-clip.sel', (e) => e.length), 2);
  });
  await step('dragging one selected clip moves all by the same delta = one undo step', async () => {
    await page.click(`[data-block="${a}"]`, { modifiers: ['Shift'] }); // a, b, c selected
    const before = await ats();
    const r = await page.$eval(`[data-block="${c}"]`, (e) => { const q = e.getBoundingClientRect(); return { x: q.left + Math.min(30, q.width / 2), y: q.top + q.height / 2 }; });
    await page.mouse.move(r.x, r.y); await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(r.x + i * 5, r.y);
    await page.mouse.up();
    const after = await ats();
    const d = [a, b, c].map((k) => +(after[k] - before[k]).toFixed(1));
    assert.ok(d[0] > 0 && d[0] === d[1] && d[1] === d[2], JSON.stringify(d));
    await page.evaluate(() => window.__studio.undo());
    assert.deepEqual(await ats(), before, 'one undo restores every clip');
    await page.evaluate(() => window.__studio.redo());
  });
  await step('Ctrl+A selects all, screenshot, Delete removes all selected', async () => {
    await page.mouse.click(5, 5); // focus away from inputs
    await page.keyboard.press('Control+a');
    assert.equal(await page.$$eval('.io-clip.sel', (e) => e.length), ids.length);
    await page.screenshot({ path: path.join(SHOTS, 'io_multiselect.png') });
    await page.keyboard.press('Delete');
    assert.equal(await page.$$eval('[data-io-timeline] [data-block]', (e) => e.length), 0);
    await page.evaluate(() => window.__studio.undo());
    assert.equal(await page.$$eval('[data-io-timeline] [data-block]', (e) => e.length), ids.length);
  });
  await step('no console errors', async () => { assert.deepEqual(errors, [], errors.slice(0, 3).join(' | ')); });
} finally { await browser.close(); }
const failed = results.filter((r) => r[1] !== 'PASS');
console.log(`introoutro_multiselect: ${results.length - failed.length}/${results.length}`);
if (failed.length) process.exit(1);
