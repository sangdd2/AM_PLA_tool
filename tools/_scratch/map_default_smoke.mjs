// scratch: per-map "Set as default" (store API + panel button). usage: node tools/_scratch/map_default_smoke.mjs
import { launchBrowser } from '../browser.mjs';
import { openStudio } from '../tests/scene_util.mjs';
const browser = await launchBrowser();
try {
  const { page } = await openStudio(browser);
  page.on('pageerror', (e) => console.log('PAGEERR', e.message));
  await page.evaluate(() => window.__studio.setMap('map3'));
  await page.waitForTimeout(1500);
  const r = await page.evaluate(() => {
    const S = window.__studio, out = {};
    S.commit('t', (l) => { l.params = { ...l.params, startingCash: 777 }; return l; });
    out.set = S.setMapDefault();
    out.stored = !!localStorage.getItem('tms.mapDefault.map3');
    out.has = !!S.mapDefault('map3');
    S.setMap('map4'); // map3 goes to the stash; drop the stash so the default is what a fresh switch would load
    S.project.mapStash && delete S.project.mapStash.map3;
    out.cash3 = null;
    S.setMap('map3');
    out.cash3 = S.level.params.startingCash;
    S.clearMapDefault();
    out.cleared = !S.mapDefault('map3');
    return out;
  });
  console.log(JSON.stringify(r));
  // panel button
  await page.evaluate(() => window.__studio.setWorkspace('scene'));
  await page.waitForTimeout(800);
  const tab = page.locator('text=/^Map$|^Bản đồ$/').first();
  console.log('map tab found', await tab.count());
  if (await tab.count()) { await tab.click(); await page.waitForTimeout(500); console.log('default btn', await page.locator('[data-map-default-set]').count(), await page.locator('[data-map-default-state]').textContent()); await page.screenshot({ path: '/tmp/md.png' }); }
} finally { await browser.close(); }
process.exit(0);
