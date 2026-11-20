// @browser
// Dock layout: no 'Khung' tab in the right dock, game-camera preview pop-up (shown only for free views, movable, resizable,
// hideable), active tab styling. Shot -> data/_shots/dock_popup.png
//   node tools/lane.mjs -- node tools/tests/dock_layout_popup_test.mjs
import path from 'node:path';
import { launchBrowser, openStudio, SHOTS } from './scene_util.mjs';

const browser = await launchBrowser();
let failed = 0;
const ok = (c, m) => { if (!c) { failed++; console.error('FAIL', m); } else console.log('ok', m); };
try {
  const { page, errors } = await openStudio(browser);
  await page.evaluate(() => { window.__studio.setUi({ tab: 'inspector' }); window.__vp.setView('persp'); });
  await page.waitForTimeout(600);
  ok(await page.locator('[data-right="view"]').count() === 0, 'no Khung tab');
  ok(await page.locator('[data-right="inspector"]').count() === 1, 'inspector tab present');
  ok(await page.locator('[data-scene="campreview"]').count() === 1, 'popup visible in persp');
  const b0 = await page.locator('[data-scene="campreview"]').boundingBox();
  await page.mouse.move(b0.x + 40, b0.y + 10); await page.mouse.down(); await page.mouse.move(b0.x - 60, b0.y - 40, { steps: 4 }); await page.mouse.up();
  const b1 = await page.locator('[data-scene="campreview"]').boundingBox();
  ok(Math.abs(b1.x - b0.x + 100) < 3 && Math.abs(b1.y - b0.y + 50) < 3, 'popup moves by dragging title');
  const drag = async (x, y, dx, dy) => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y + dy, { steps: 4 }); await page.mouse.up(); };
  const pop = () => page.locator('[data-scene="campreview"]').boundingBox();
  const vp = await page.locator('.sc-vp').boundingBox();
  await drag(b1.x + b1.width - 3, b1.y + 120, -40, 0); // right edge only: width
  const b2 = await pop();
  ok(Math.abs(b2.width - (b1.width - 40)) < 3 && Math.abs(b2.height - b1.height) < 3, 'width-only resize');
  await drag(b2.x + 60, b2.y + b2.height - 3, 0, -40); // bottom edge only: height
  const b3 = await pop();
  ok(Math.abs(b3.height - (b2.height - 40)) < 3 && Math.abs(b3.width - b2.width) < 3, 'height-only resize');
  await drag(b3.x + b3.width - 5, b3.y + b3.height - 5, 30, 30); // corner: both
  const b4 = await pop();
  ok(b4.width > b3.width + 20 && b4.height > b3.height + 20, 'corner resizes both');
  const painted = await page.evaluate(() => { const c = document.querySelector('[data-scene="campreview"] canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 30) return true; return false; });
  ok(painted, 'popup canvas has game-camera pixels');
  await page.screenshot({ path: path.join(SHOTS, 'dock_popup.png') });
  await page.click('[data-scene="campreview-hide"]');
  ok(await page.locator('[data-scene="campreview"]').count() === 0 && await page.locator('[data-scene="campreview-show"]').count() === 1, 'hide leaves a re-open chip');
  const chip = () => page.locator('[data-scene="campreview-show"]').boundingBox();
  const c0 = await chip();
  ok(vp.x + vp.width - (c0.x + c0.width) < 30 && vp.y + vp.height - (c0.y + c0.height) < 30, 'chip defaults to bottom-right');
  await drag(c0.x + 10, c0.y + 8, -150, -100);
  const c1 = await chip();
  ok(Math.abs(c1.x - (c0.x - 150)) < 3 && Math.abs(c1.y - (c0.y - 100)) < 3, 'chip drags');
  ok(await page.locator('[data-scene="campreview"]').count() === 0, 'drag does not reopen');
  await page.mouse.click(c1.x + 10, c1.y + 8);
  ok(await page.locator('[data-scene="campreview"]').count() === 1, 'click reopens popup');
  await page.click('[data-view="game"]');
  await page.waitForTimeout(300);
  ok(await page.locator('[data-scene="campreview"]').count() === 0, 'hidden in Camera game');
  await page.click('[data-view="top"]');
  await page.waitForTimeout(300);
  ok(await page.locator('[data-scene="campreview"]').count() === 1, 'back in top view');
  ok(errors.length === 0, 'no console errors ' + errors.join('|'));
} finally { await browser.close(); }
process.exit(failed ? 1 : 0);
