// Map_04 route shots: Scene tab > Duong di, top-down, one shot per route group. usage: node tools/lane.mjs -- node tools/map4_route_shot.mjs <outDir>
import { launchBrowser } from './browser.mjs';
import { openStudio } from './tests/scene_util.mjs';
const out = process.argv[2];
const browser = await launchBrowser();
try {
  const { page } = await openStudio(browser, { width: 1080, height: 1920 });
  await page.evaluate(() => window.__studio.setMap('map4'));
  await page.waitForTimeout(3500);
  await page.locator('[data-right="routepath"]').click();
  await page.waitForSelector('[data-scene="routes"]');
  const ids = await page.locator('[data-route]').evaluateAll((e) => e.map((x) => x.getAttribute('data-route')));
  console.log(ids.join(' '));
  await page.evaluate(() => { window.__vp.topDown(); window.__vp.dirty = true; });
  for (const id of ['toSlot:0', 'slotToGate:0>0', 'slotToGate:1>1', 'slotToGate:2>2', 'slotToGate:3>3', 'gateToExit:0', 'gateToExit:1', 'gateToExit:2', 'gateToExit:3', 'bypass']) {
    if (!ids.includes(id)) continue;
    await page.locator(`[data-route="${id}"]`).click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/route_${id.replace(/[:>]/g, '_')}.png` });
  }
} finally { await browser.close(); }
