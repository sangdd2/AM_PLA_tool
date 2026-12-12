// scratch: close-up of the Santa worker in the Scene viewport. usage: node tools/_scratch/noel_worker_shot.mjs <out.png>
import { launchBrowser } from '../browser.mjs';
import { openStudio } from '../tests/scene_util.mjs';
const browser = await launchBrowser();
try {
  const { page } = await openStudio(browser);
  page.on('pageerror', (e) => console.log('PAGEERR', e.message));
  await page.evaluate(() => window.__studio.setMap('map2noel'));
  await page.waitForTimeout(2500);
  await page.evaluate(() => {
    window.__studio.setWorkspace('scene');
    const vp = window.__vp, rig = vp.bank.cloneScene('worker');
    window.__noel.santaWorker(rig, { workers: { enabled: true } });
    const holder = new vp.world.root.constructor(); holder.scale.setScalar(5.5); holder.position.set(60, 40, 40); holder.add(rig); holder.rotation.y = 0;
    vp.scene.add(holder);
    vp.target.set(60, 48, 40); vp.dist = 22; vp.pitch = 0.25; vp.yaw = 0; vp.dirty = true;
  });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { window.__vp.dirty = true; });
  await page.waitForTimeout(800);
  await page.screenshot({ path: process.argv[2] });
} finally { await browser.close(); }
process.exit(0);
