// Sea shot of a map (Scene tab, top-down on the Water node). usage: node tools/lane.mjs -- node tools/map3_water_shot.mjs <map1|map3> <out.png>
import { launchBrowser } from './browser.mjs';
import { openStudio } from './tests/scene_util.mjs';
const [map, out] = process.argv.slice(2);
const browser = await launchBrowser();
try {
  const { page } = await openStudio(browser);
  await page.evaluate((m) => window.__studio.setMap(m), map);
  await page.waitForTimeout(3500);
  const oh = +(process.env.OH || 0), n = await page.evaluate((oh) => {
    const vp = window.__vp, w = [...vp.model.byId.values()].filter((x) => x.name === 'Water').map((x) => x.id);
    window.__studio.setWorkspace('scene'); vp.topDown(); vp.focusNodes(w); if (oh) vp.orthoHalf = oh; vp.dirty = true; return w.length;
  }, oh);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: out });
  console.log(map, 'water nodes', n);
} finally { await browser.close(); }
process.exit(0);
