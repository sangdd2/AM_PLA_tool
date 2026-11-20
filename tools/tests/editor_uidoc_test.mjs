// @browser
// EDITOR UI document editor (UI window, tab "Giao diện Map4") in the built studio: every Map4 doc element listed and
// selectable, drag on the stage = ONE undo step, portrait only, inspector edits (text colour,
// visibility), world bubble templates, the edit reaches the Preview (same runtime). Shots data/_shots/editor_ui_doc*.png.
//   node tools/lane.mjs -- node tools/tests/editor_uidoc_test.mjs
import assert from 'node:assert/strict';
import path from 'node:path';
import { launchBrowser, openStudio, stepper, SHOTS } from './editor_util.mjs';
// SKIPPED: the 'Giao diện Map4' tab was removed from the UI dock (src/app/ui_window.jsx shows only the theme editor), so this editor is
// unreachable from the studio. src/app/ui_doc/* is kept; drop this early exit if the tab is brought back.
console.log('SKIP ui_doc editor tab no longer in the dock'); process.exit(0);

const { step, results } = stepper();
const browser = await launchBrowser();
const docEl = (page, id) => page.evaluate((i) => {
  const d = window.__studio.level.ui.doc; if (!d) return null;
  let hit = null; const walk = (l) => { for (const e of l || []) { if (e.id === i) hit = e; walk(e.children); } };
  for (const s of Object.values(d.screens)) walk(s);
  for (const w of Object.values(d.world || {})) walk(w.elements);
  return hit;
}, id);
try {
  const { page, errors } = await openStudio(browser, { width: 1600, height: 950 });
  await step('open UI window, Map4 document tab', async () => {
    await page.click('[data-win="ui"]');
    await page.waitForSelector('[data-uw-tab="doc"]');
    await page.click('[data-uw-tab="doc"]');
    await page.waitForSelector('[data-ud="stage"] .su-el');
    const n = await page.locator('[data-ud="layers"] .ud-layer').count();
    assert.ok(n >= 7, 'hud layers ' + n);
    return { hudLayers: n };
  });
  await step('every requested Map4 element is listed (HUD, tutorial, end card, logo, CTA, world)', async () => {
    const found = {};
    for (const [scr, ids] of [['hud', ['moneyBar', 'cashText', 'tutHand', 'tutText']], ['win', ['endCard', 'ecLogo', 'ecTitle', 'ctaButton', 'ctaText', 'ecHand']], ['world:plane', ['plane_InWork']], ['world:slot', ['slot_SlotP_UP2']]]) {
      await page.selectOption('[data-ud="screen"]', scr);
      for (const id of ids) { found[id] = await page.locator(`[data-ud="layers"] .ud-layer[data-id="${id}"]`).count(); assert.equal(found[id], 1, id); }
    }
    await page.selectOption('[data-ud="screen"]', 'win');
    await page.waitForTimeout(400);
    await page.locator('[data-ud="editor"]').screenshot({ path: path.join(SHOTS, 'editor_ui_doc_endcard.png') });
    return { elements: Object.keys(found).length };
  });
  await step('drag the logo on the stage = one undo step', async () => {
    await page.click('[data-ud="layers"] .ud-layer[data-id="ecLogo"]');
    const h0 = await page.evaluate(() => window.__studio.history?.length ?? window.__studio.undoCount ?? null);
    const box = await page.locator('[data-ud="stage"] [data-id="ecLogo"]').boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.mouse.move(x, y); await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(x + i * 5, y + i * 3);
    await page.mouse.up();
    await page.waitForTimeout(200);
    const e = await docEl(page, 'ecLogo');
    assert.ok(e && e.x !== 0, 'moved x=' + (e && e.x));
    assert.ok(!e.responsive, 'no landscape / responsive data');
    await page.evaluate(() => window.__studio.undo());
    const back = await page.evaluate(() => window.__studio.level.ui.doc);
    assert.ok(!back, 'one undo removes the drag (doc back to default)');
    await page.evaluate(() => window.__studio.redo());
    return { x: e.x, y: e.y };
  });
  await step('inspector: CTA text colour + hide the gem bar', async () => {
    await page.click('[data-ud="layers"] .ud-layer[data-id="ctaText"]');
    await page.evaluate(() => { const i = document.querySelector('[data-ud="inspector"] [data-ud="color"]'); i.value = '#ff0000'; i.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.selectOption('[data-ud="screen"]', 'hud');
    const gem0 = (await docEl(page, 'gemBar')).visible !== false;
    await page.click('[data-ud-eye="gemBar"]');
    const c = await docEl(page, 'ctaText'), g = await docEl(page, 'gemBar');
    assert.equal(c.color, '#ff0000');
    assert.equal(g.visible !== false, !gem0, 'eye toggles the gem bar');
    await page.click('[data-ud="layers"] .ud-layer[data-id="moneyBar"]');
    await page.locator('[data-ud="editor"]').screenshot({ path: path.join(SHOTS, 'editor_ui_doc.png') });
    return { ctaColor: c.color, gemBefore: gem0, gemAfter: g.visible !== false };
  });
  await step('the Preview draws the edited document (same runtime)', async () => {
    await page.click('[data-win="preview"]');
    await page.waitForFunction(() => window.__playtest && window.__playtest.view && window.__playtest.view.sequence && window.__playtest.view.sequence.ui, null, { timeout: 60000 });
    await page.waitForTimeout(1500);
    const r = await page.evaluate(() => {
      const ui = window.__playtest.view.sequence.ui;
      const gem = ui.element('gemBar'), money = ui.element('moneyBar');
      const d = window.__studio.level.ui.doc; const want = d.screens.hud.find((e) => e.id === 'gemBar').visible !== false;
      return { want, gemShown: !!(gem && getComputedStyle(gem.node).display !== 'none'), moneyShown: !!(money && getComputedStyle(money.node).display !== 'none') };
    });
    assert.equal(r.gemShown, r.want);
    return r;
  });
  await step('zero console errors', async () => { assert.deepEqual(errors, []); return { errors: 0 }; });
} catch (e) {
  results.push(['run', 'FAIL']);
  console.error('FATAL', e.message);
} finally {
  await browser.close();
}
const failed = results.filter((r) => r[1] !== 'PASS').length;
console.log(`editor_uidoc: ${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
