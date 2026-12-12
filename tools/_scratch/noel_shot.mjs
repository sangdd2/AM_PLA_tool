// scratch: Map_02_Noel shots. usage: node tools/_scratch/noel_shot.mjs <outPrefix> [top|persp|play]
import { launchBrowser } from '../browser.mjs';
import { openStudio } from '../tests/scene_util.mjs';
const [out, mode = 'persp'] = process.argv.slice(2);
const browser = await launchBrowser();
try {
  const { page } = await openStudio(browser);
  page.on('console', (m) => { if (m.type() === 'error') console.log('ERR', m.text()); });
  page.on('pageerror', (e) => console.log('PAGEERR', e.message));
  await page.evaluate(() => window.__studio.setMap('map2noel'));
  await page.waitForTimeout(3000);
  await page.evaluate((mode) => { window.__studio.setWorkspace('scene'); const vp = window.__vp; if (mode === 'top') vp.topDown(); if (mode === 'at') { vp.target.set(-120, 0, 200); vp.dist = 110; vp.pitch = 0.9; vp.yaw = 0.5; } vp.dirty = true; }, mode);
  await page.waitForTimeout(1500);
  await page.evaluate(() => { window.__vp.dirty = true; });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}_${mode}.png` });
  console.log('trees', await page.evaluate(() => { const g = window.__vp.world.root.getObjectByName('noel-trees'); return g && g.children.map((c) => c.count); }));
  console.log('ok', await page.evaluate(() => window.__vp.world.nodeIds().filter((i) => i.startsWith('noel_'))));
} finally { await browser.close(); }
process.exit(0);
