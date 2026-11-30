// Map_04 water + waterfall shots (Scene tab, perspective close to every fall foot + a wide one).
// usage: node tools/lane.mjs -- node tools/map4_water_shot.mjs [outDir=data/_shots/map4]
import { launchBrowser } from './browser.mjs';
import { openStudio } from './tests/scene_util.mjs';
const out = process.argv[2] || 'data/_shots/map4';
const browser = await launchBrowser();
const errors = [];
try {
  const { page } = await openStudio(browser);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.evaluate(() => window.__studio.setMap('map4'));
  await page.waitForTimeout(5000);
  const tiers = await page.evaluate(() => { window.__studio.setWorkspace('scene'); return window.__vp.world.fallTiers(); });
  console.log('tiers', JSON.stringify(tiers));
  const shots = [['wide', null, 0.9, 40, 600], ...tiers.map((t, i) => [`fall${i}`, t, 0.75, 25 + i * 20, Math.max(40, t.h * 2.4)]), ...tiers.map((t, i) => [`fall${i}_side`, t, 0.35, 160, Math.max(40, t.h * 2.4)])];
  for (const [name, t, pitch, yaw, dist] of shots) {
    await page.evaluate(([t, pitch, yaw, dist]) => {
      const vp = window.__vp; vp.setView('persp');
      if (t) vp.target.set(t.x, t.y + t.h * 0.35, t.z); // tiers are in three world space
      else vp.target.set(0, 0, 0);
      Object.assign(vp, { pitch, yaw: yaw * Math.PI / 180, dist }); vp.dirty = true;
    }, [t, pitch, yaw, dist]);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${out}/map4_${name}.png` });
  }
  console.log('errors', JSON.stringify(errors));
} finally { await browser.close(); }
process.exit(0);
