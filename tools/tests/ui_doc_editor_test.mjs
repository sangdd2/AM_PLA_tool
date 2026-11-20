// @browser
// UI tab "Giao diện Map4" usability (EDITOR): screen tabs + element jumps, game behind the stage, lock / reset element /
// reset screen, snap guides, fonts (Lilita One + Liberation Sans loaded, no Arial), Dọc / Ngang independent, no console errors.
// Shots data/_shots/uied_*.png.   node tools/lane.mjs -- node tools/tests/ui_doc_editor_test.mjs
import assert from 'node:assert/strict';
import path from 'node:path';
import { launchBrowser, openStudio, stepper, SHOTS } from './editor_util.mjs';
import { resetElement, resetScreen } from '../../src/playable/ui/ops.mjs';
import { defaultAirportDoc } from '../../src/playable/ui/airport_doc.js';
// SKIPPED: the 'Giao diện Map4' tab was removed from the UI dock (src/app/ui_window.jsx shows only the theme editor), so this editor is
// unreachable from the studio. src/app/ui_doc/* is kept; drop this early exit if the tab is brought back.
console.log('SKIP ui_doc editor tab no longer in the dock'); process.exit(0);

const { step, results } = stepper();
let failed = 0;
const def = defaultAirportDoc();
await step('ops: resetElement / resetScreen restore the default', async () => {
  const d = JSON.parse(JSON.stringify(def)); d.screens.hud[0].x = 999; d.screens.win[0].children[0].y = 777;
  assert.equal(resetElement(d, def, 'moneyBar').screens.hud[0].x, def.screens.hud[0].x);
  assert.equal(resetElement(d, def, 'ecLogo').screens.win[0].children[0].y, def.screens.win[0].children[0].y);
  assert.equal(resetScreen(d, def, 'hud').screens.hud[0].x, def.screens.hud[0].x);
  assert.equal(d.screens.hud[0].x, 999, 'input untouched');
});
const browser = await launchBrowser();
try {
  const { page, errors } = await openStudio(browser, { width: 1440, height: 900 });
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, 'uied_' + n + '.png') });
  const el = (id) => page.evaluate((i) => { let h = null; const w = (l) => { for (const e of l || []) { if (e.id === i) h = e; w(e.children); } }; for (const s of Object.values(window.__uiDoc.doc.screens)) w(s); return h; }, id);
  await step('open: screen chips, game behind (gameplay camera), fonts', async () => {
    await page.click('[data-win="ui"]'); await page.waitForSelector('[data-ud="stage"] .su-el');
    assert.equal(await page.locator('[data-ud="screens"] button[data-ud-screen]').count(), 4);
    await page.waitForFunction(() => window.__uiDocGame, null, { timeout: 60000 });
    const r = await page.evaluate(() => { const c = document.querySelector('[data-ud="game"] canvas'); const b = document.querySelector('[data-ud="stage"]').getBoundingClientRect(); return { canvas: !!c, w: Math.round(b.width), h: Math.round(b.height) }; });
    assert.ok(r.canvas, 'game canvas behind stage');
    const f = await page.evaluate(() => { const n = [...document.querySelectorAll('[data-ud="stage"] .su-text')].find((x) => /Chạm/.test(x.textContent)); return { fonts: [...document.fonts].filter((x) => x.status === 'loaded').map((x) => x.family), css: n ? getComputedStyle(n).fontFamily : '', vi: document.fonts.check('16px "LC Liberation Sans"', 'ể') }; });
    assert.ok(f.fonts.includes('TM Lilita One') && f.fonts.includes('LC Liberation Sans'), f.fonts.join());
    assert.ok(f.css.includes('TM Lilita One') && f.css.includes('LC Liberation Sans'), 'stage text font stack ' + f.css);
    await page.waitForTimeout(3500); await shot('portrait');
    return { stage: r.w + 'x' + r.h, font: f.css.slice(0, 60) };
  });
  await step('sectioned tree: sections, children indented, edited dots', async () => {
    const secs = await page.locator('[data-ud="layers"] .ud-lsec').evaluateAll((l) => l.map((x) => x.dataset.sec));
    assert.ok(secs.includes('money') && secs.includes('tut'), secs.join());
    const kids = await page.locator('[data-ud="layers"] .ud-layer[data-id="cashText"]').evaluate((n) => parseInt(n.style.paddingLeft));
    const top = await page.locator('[data-ud="layers"] .ud-layer[data-id="moneyBar"]').evaluate((n) => parseInt(n.style.paddingLeft));
    assert.ok(kids > top, 'child indented');
    const e0 = await page.locator('[data-ud="layers"] [data-edited="1"]').count();
    await page.click('[data-ud="layers"] .ud-layer[data-id="tutText"]');
    await page.fill('[data-ud="inspector"] input[data-ud="y"]', '123'); await page.keyboard.press('Tab');
    const e1 = await page.locator('[data-ud="layers"] [data-edited="1"]').count();
    assert.equal(e1, e0 + 1, 'edited dot appears');
    await page.click('[data-ud="tool-reset"]');
    assert.equal(await page.locator('[data-ud="layers"] [data-edited="1"]').count(), e0, 'dot clears after reset');
    return { sections: secs.length, editedAtStart: e0 };
  });
  await step('device switch changes the stage size; safe area toggles', async () => {
    const ratio = async () => page.evaluate(() => { const b = document.querySelector('[data-ud="stage"]').getBoundingClientRect(); return b.width / b.height; });
    const r0 = await ratio();
    await page.selectOption('[data-ud="device"]', 'ipad'); await page.waitForTimeout(300);
    const r1 = await ratio(); assert.ok(Math.abs(r1 - 768 / 1024) < 0.02 && Math.abs(r1 - r0) > 0.1, r0 + ' -> ' + r1);
    await page.selectOption('[data-ud="device"]', 'iphone14'); await page.waitForTimeout(300);
    const r2 = await ratio(); assert.ok(Math.abs(r2 - 390 / 844) < 0.02, 'iphone ' + r2);
    assert.equal(await page.locator('[data-ud-aspect]').count(), 0, 'no orientation toggle (portrait only)');
    assert.equal(await page.locator('[data-ud="safe"]').count(), 0);
    await page.click('[data-ud="safe-toggle"]'); assert.equal(await page.locator('[data-ud="safe"]').count(), 1);
    await page.click('[data-ud="safe-toggle"]'); assert.equal(await page.locator('[data-ud="safe"]').count(), 0);
    return { std: +r0.toFixed(3), ipad: +r1.toFixed(3), iphone14: +r2.toFixed(3) };
  });
  await step('state chip changes what is on stage (plane bubble)', async () => {
    await page.click('[data-ud-screen="world:plane"]'); await page.waitForTimeout(500);
    const shown = () => page.evaluate(() => { const o = {}; for (const id of ['plane_InWork', 'plane_Done_1', 'plane_Image']) { const r = window.__uiDocStage.element(id); o[id] = !!(r && r.node.style.display !== 'none' && getComputedStyle(r.node).display !== 'none'); } return o; });
    const all = await shown();
    await page.click('[data-ud-state="collect"]'); await page.waitForTimeout(600);
    const one = await shown();
    assert.deepEqual(all, { plane_InWork: true, plane_Done_1: true, plane_Image: true });
    assert.deepEqual(one, { plane_InWork: false, plane_Done_1: true, plane_Image: false });
    await shot('plane_state');
    await page.click('[data-ud-state="all"]');
    return { all: 3, collect: 1 };
  });
  await step('inspector: undo bar, sub-element chips, collapsible sections, sprite grid, gradient', async () => {
    await page.click('[data-ud-screen="hud"]'); await page.click('[data-ud="layers"] .ud-layer[data-id="tutHand"]');
    assert.equal(await page.locator('[data-ud="subs"] [data-ud-sub="tutHandImg"]').count(), 1);
    await page.click('[data-ud-sub="tutHandImg"]');
    assert.equal(await page.locator('[data-ud="inspector"]').getAttribute('data-el'), 'tutHandImg');
    assert.equal(await page.locator('[data-ud="undobar"] button').count(), 3);
    await page.click('[data-ud-screen="win"]'); await page.click('[data-ud="layers"] .ud-layer[data-id="ctaButton"]');
    const n0 = await page.locator('[data-ud="inspector"] input[data-ud="x"]').count();
    await page.click('[data-sec="ud.sec.transform"] .ud-sec-h'); assert.equal(await page.locator('[data-ud="inspector"] input[data-ud="x"]').count(), 0, 'collapsed');
    await page.click('[data-sec="ud.sec.transform"] .ud-sec-h'); assert.equal(await page.locator('[data-ud="inspector"] input[data-ud="x"]').count(), n0);
    assert.ok(await page.locator('[data-ud="sprites"] .ud-sprite').count() >= 15, 'sprite grid');
    await page.click('[data-sprite="pin_green"]'); await page.waitForTimeout(300);
    const e = await el('ctaButton'); const path = await page.evaluate((k) => window.__uiDoc.doc.assets[k], e.img);
    assert.ok(/pin_green\.webp$/.test(path), 'img -> ' + e.img + ' ' + path);
    assert.equal(await page.locator('[data-sprite="pin_green"].on').count(), 1);
    await page.click('[data-ud-bg="gradient"]'); await page.waitForTimeout(300);
    const g = await el('ctaButton'); assert.ok(String(g.fill).startsWith('linear-gradient') && !g.img, 'gradient ' + g.fill);
    await page.click('[data-ud-bg="none"]'); const z = await el('ctaButton'); assert.ok(!z.fill && !z.img);
    await page.click('[data-ud="tool-reset"]');
    return { sprites: await page.locator('[data-ud="sprites"] .ud-sprite').count() };
  });
  await step('warnings list: overlap / safe area / empty text', async () => {
    await page.click('[data-ud="layers"] .ud-layer[data-id="ecTitle"]');
    await page.fill('[data-ud="inspector"] input[data-ud="text"]', ''); await page.keyboard.press('Tab'); await page.waitForTimeout(500);
    const txt = await page.locator('[data-ud="warns"]').innerText();
    assert.ok(/chưa có chữ/.test(txt), txt);
    await page.click('[data-ud="tool-reset"]'); await page.waitForTimeout(400);
    return { warns: (await page.locator('[data-ud="warns"] .ud-warn').count()) };
  });
  await step('lock: locked element is not dragged; unlock', async () => {
    await page.click('[data-ud-screen="win"]'); await page.waitForTimeout(400);
    await page.click('[data-ud-lock="ecLogo"]');
    assert.equal((await el('ecLogo')).locked, true);
    await page.click('[data-ud="layers"] .ud-layer[data-id="ecLogo"]');
    const b = await page.locator('[data-ud="stage"] [data-id="ecLogo"]').boundingBox();
    const x0 = (await el('ecLogo')).x;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2 + 40, b.y + b.height / 2 + 20, { steps: 4 }); await page.mouse.up();
    assert.equal((await el('ecLogo')).x, x0);
    await page.click('[data-ud-lock="ecLogo"]');
    assert.ok(!(await el('ecLogo')).locked);
  });
  await step('snap guide shows while dragging near the centre', async () => {
    await page.click('[data-ud="layers"] .ud-layer[data-id="ecLogo"]');
    const b = await page.locator('[data-ud="stage"] [data-id="ecLogo"]').boundingBox(), s = await page.locator('[data-ud="stage"]').boundingBox();
    const cx = b.x + b.width / 2, cy = b.y + b.height / 2, tx = s.x + s.width / 2 + 3;
    await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(tx, cy + 5, { steps: 6 });
    const g = await page.locator('[data-guide="v"]').count();
    await page.mouse.up(); await page.waitForTimeout(200);
    assert.equal(g, 1, 'vertical guide');
    const e = await el('ecLogo'); assert.ok(Math.abs(e.x) < 1.5, 'snapped to centre x=' + e.x);
    await page.evaluate(() => window.__studio.undo()); await page.waitForTimeout(500);
    await page.keyboard.down('Alt');
    const b2 = await page.locator('[data-ud="stage"] [data-id="ecLogo"]').boundingBox();
    await page.mouse.move(b2.x + b2.width / 2, b2.y + b2.height / 2); await page.mouse.down(); await page.mouse.move(tx, b2.y + b2.height / 2 + 5, { steps: 6 });
    const g2 = await page.locator('[data-guide="v"]').count();
    await page.mouse.up(); await page.keyboard.up('Alt'); await page.waitForTimeout(200);
    assert.equal(g2, 0, 'Alt = no guide');
    assert.ok(Math.abs((await el('ecLogo')).x) > 1.5, 'Alt: not snapped');
    await page.evaluate(() => window.__studio.undo());
  });
  await step('reset element and reset screen', async () => {
    await page.click('[data-ud="layers"] .ud-layer[data-id="ecTitle"]');
    const x0 = (await el('ecTitle')).y;
    await page.fill('[data-ud="inspector"] input[data-ud="y"]', String(x0 + 123)); await page.keyboard.press('Tab');
    assert.equal((await el('ecTitle')).y, x0 + 123);
    await page.click('[data-ud="tool-reset"]');
    assert.equal((await el('ecTitle')).y, x0);
    await page.fill('[data-ud="inspector"] input[data-ud="y"]', String(x0 + 50)); await page.keyboard.press('Tab');
    await page.click('[data-ud="reset-screen"]');
    assert.equal((await el('ecTitle')).y, x0);
  });
  await step('portrait-only: edit + selection shot', async () => {
    await page.click('[data-ud="layers"] .ud-layer[data-id="ctaButton"]');
    const y0 = (await el('ctaButton')).y;
    await page.fill('[data-ud="inspector"] input[data-ud="y"]', String(y0 + 60)); await page.keyboard.press('Tab');
    assert.equal((await el('ctaButton')).y, y0 + 60);
    assert.ok(!(await page.evaluate(() => JSON.stringify(window.__uiDoc.doc).includes('"landscape"'))), 'no landscape data in the doc');
    await page.click('[data-ud-screen="hud"]');
    await page.click('[data-ud="layers"] .ud-layer[data-id="moneyBar"]'); await page.waitForTimeout(500); await shot('portrait_selected');
  });
  await step('no console errors', async () => { assert.equal(errors.length, 0, errors.join(' | ')); return { errors: 0 }; });
} catch (e) { failed++; console.log('FAIL', e.message); }
await browser.close();
process.exit(failed || results.some((r) => r[1] !== 'PASS') ? 1 : 0);
