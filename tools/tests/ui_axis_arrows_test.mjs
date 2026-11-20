// @browser
// UI editor axis arrows (browser): the selected element shows a red X arrow and a green Y arrow. Dragging the X arrow
// changes only the anchor x, the Y arrow only anchor y; a click on an arrow changes neither selection nor layout.
// Writes data/_shots/ui_axis_arrows.png.
//   node tools/lane.mjs -- node tools/tests/ui_axis_arrows_test.mjs
import assert from 'node:assert/strict';
import path from 'node:path';
import { launchBrowser, openStudio, stepper, SHOTS } from './editor_util.mjs';

const { step, results } = stepper();
const browser = await launchBrowser();
try {
  const { page, errors } = await openStudio(browser);
  await page.evaluate(() => window.__studio.setWorkspace('ui'));
  await page.waitForSelector('[data-ue-screen] .lcui-root');
  await page.click('[data-ue-el="cta"]');
  await page.waitForSelector('.ue-ax-x');
  const anchor = () => page.evaluate(() => [...window.__studio.level.view.layouts.portrait.hud.cta.anchor]);
  const commits = () => page.evaluate(() => window.__log ? window.__log.commits.length : -1);
  const arrowAt = (cls) => page.evaluate((c) => { const r = document.querySelector('.' + c).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, cls);
  const drag = async (cls, dx, dy) => {
    const a = await arrowAt(cls);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    for (let i = 1; i <= 6; i++) await page.mouse.move(a.x + (dx * i) / 6, a.y + (dy * i) / 6);
    await page.mouse.up();
    await page.waitForTimeout(150);
  };
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(SHOTS, 'ui_axis_arrows.png') });
  await step('X arrow drag changes only anchor x', async () => {
    const [x0, y0] = await anchor();
    await drag('ue-ax-x', 60, 40);
    const [x1, y1] = await anchor();
    assert.notEqual(x1, x0);
    assert.equal(y1, y0);
    return { x: [x0, x1], y: [y0, y1] };
  });
  await step('Y arrow drag changes only anchor y', async () => {
    const [x0, y0] = await anchor();
    await drag('ue-ax-y', 40, -50);
    const [x1, y1] = await anchor();
    assert.equal(x1, x0);
    assert.notEqual(y1, y0);
    return { x: [x0, x1], y: [y0, y1] };
  });
  await step('click on arrow keeps selection and layout', async () => {
    const [x0, y0] = await anchor();
    const n0 = await commits();
    const crumb0 = await page.evaluate(() => document.querySelector('[data-ue-selbox]').dataset.ueSelbox);
    const a = await arrowAt('ue-ax-x');
    await page.mouse.click(a.x - 15, a.y);
    await page.waitForTimeout(120);
    const crumb1 = await page.evaluate(() => document.querySelector('[data-ue-selbox]').dataset.ueSelbox);
    const [x1, y1] = await anchor();
    assert.equal(crumb1, crumb0);
    assert.deepEqual([x1, y1], [x0, y0]);
    if (n0 >= 0) assert.equal(await commits(), n0);
    return { sel: crumb1 };
  });
  await step('zero console errors', async () => {
    assert.deepEqual(errors, []);
    return { errors: 0 };
  });
} catch (e) {
  results.push(['run', 'FAIL']);
  console.error('FATAL', e.message);
} finally {
  await browser.close();
}
const failed = results.filter((r) => r[1] !== 'PASS').length;
console.log(`ui_axis_arrows: ${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
