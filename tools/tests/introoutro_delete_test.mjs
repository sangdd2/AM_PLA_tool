// @browser
// Regression: deleting a block of a parametric (fx) preset ('fun'): pure expansion honours fx.removed; in the studio the
// inspector button, toolbar trash and Delete key all remove it, undo restores it, and it stays gone after re-reads.
// Run: node tools/lane.mjs -- node tools/tests/introoutro_delete_test.mjs
import assert from 'node:assert/strict';
import { expandOutroFx } from '../../src/shared/outrofx.js';
import { resolvePreset } from '../../src/shared/introoutro.js';
import { BUILTIN_PRESETS } from '../../src/runtime/sequence_presets.js';
import { loadGameplay as __loadGp } from '../../src/games/loader.js';
await __loadGp('airport');
const ids = (p, ph) => ((p[ph] && p[ph].scenes) || []).map((b) => b.id);
assert.ok(!ids(resolvePreset({ gameplay: 'airport' }, BUILTIN_PRESETS, 'fun'), 'intro').includes('f_t'), 'built-in fun has no f_t');
const raw = { ...BUILTIN_PRESETS.fun, fx: { kind: 'fun', params: {} } }; // a copy saved before fx.removed existed
assert.ok(ids(expandOutroFx(raw, {}), 'intro').includes('f_t'));
assert.ok(!ids(resolvePreset({ gameplay: 'airport', introOutro: { active: 'fun', presets: { fun: raw } } }, BUILTIN_PRESETS, 'fun'), 'intro').includes('f_t'), 'old saved copy honours the deletion');
const e = expandOutroFx({ ...raw, fx: { kind: 'fun', params: {}, removed: ['f_h', 'c_end'] } }, {});
assert.ok(!ids(e, 'intro').includes('f_h') && !ids(e, 'outro').includes('c_end') && ids(e, 'outro').includes('t_end'));
console.log('ok pure');

const { openShell, ensureProject, launchBrowser, stepper } = await import('./shell_util.mjs');
const { step, results } = stepper();
const browser = await launchBrowser();
try {
  const { page, errors } = await openShell(browser, { width: 1440, height: 900 });
  await ensureProject(page);
  await page.evaluate(() => { window.__studio.commit('t', (lv) => { lv.introOutro = { active: 'fun', presets: {} }; }); window.__studio.setWorkspace('introoutro'); });
  await page.waitForTimeout(1500); await page.waitForSelector('[data-io-timeline] [data-block]', { timeout: 60000 });
  const cur = () => page.$$eval('[data-io-timeline] [data-block]', (e) => e.map((x) => x.dataset.block));
  const intro0 = await cur();
  assert.ok(intro0.length >= 3 && !intro0.includes('f_t'), 'fresh fun intro has no f_t');
  const victim = intro0.find((x) => x === 'f_h') || intro0[0];
  await step('toolbar trash deletes, undo restores, redo-delete persists after re-render', async () => {
    await page.click(`[data-block="${victim}"]`);
    await page.click('[data-tl="del"]');
    assert.ok(!(await cur()).includes(victim));
    await page.evaluate(() => window.__studio.undo());
    assert.ok((await cur()).includes(victim));
    await page.click(`[data-block="${victim}"]`);
    await page.click('[data-tl="del"]');
    await page.evaluate(() => window.__studio.setWorkspace('scene'));
    await page.evaluate(() => window.__studio.setWorkspace('introoutro'));
    await page.waitForSelector('[data-io-timeline]');
    assert.ok(!(await cur()).includes(victim), 'still gone after leaving / re-entering');
    const saved = await page.evaluate(() => JSON.stringify(window.__studio.level.introOutro));
    assert.ok(saved.includes(victim));
  });
  await step('Delete key and inspector button delete too', async () => {
    const [a, b] = await cur();
    await page.click(`[data-block="${a}"]`);
    await page.mouse.move(5, 5);
    await page.keyboard.press('Delete');
    assert.ok(!(await cur()).includes(a), 'Delete key');
    await page.click(`[data-block="${b}"]`);
    await page.$eval('[data-io-inspector] [data-act="delblock"]', (x) => x.click());
    assert.ok(!(await cur()).includes(b), 'inspector button');
  });
  await step('no console errors', async () => { assert.deepEqual(errors, [], errors.slice(0, 3).join(' | ')); });
} finally { await browser.close(); }
const failed = results.filter((r) => r[1] !== 'PASS');
console.log(`introoutro_delete: ${results.length - failed.length}/${results.length}`);
if (failed.length) process.exit(1);
