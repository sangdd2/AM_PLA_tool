// scratch: Map_02_Noel in Preview with planes. usage: node tools/_scratch/noel_play.mjs <out.png>
import { launchBrowser } from '../browser.mjs';
import { openStudio } from '../tests/scene_util.mjs';
const browser = await launchBrowser();
try {
  const { page } = await openStudio(browser);
  page.on('pageerror', (e) => console.log('PAGEERR', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.log('ERR', m.text()); });
  await page.evaluate(() => window.__studio.setMap('map2noel'));
  await page.waitForTimeout(2500);
  await page.evaluate(() => window.__studio.setWorkspace('preview'));
  await page.waitForFunction(() => window.__playtest && window.__playtest.sim, null, { timeout: 60000 });
  await page.evaluate(() => { const t = [...document.querySelectorAll('label,button')].find((e) => /Bot tự chơi/.test(e.textContent)); t && t.click(); });
  await page.waitForTimeout(30000);
  const urls = await page.evaluate(() => [...document.querySelectorAll('canvas')].map((c) => ({ w: c.width, h: c.height, cls: c.parentElement?.className, url: c.toDataURL('image/png') })));
  const fs = await import('node:fs');
  urls.forEach((u, i) => { console.log(i, u.w, u.h, u.cls); fs.writeFileSync(`${process.argv[2]}_${i}.png`, Buffer.from(u.url.split(',')[1], 'base64')); });
  console.log(await page.evaluate(() => ({ planes: (window.__playtest.sim.snapshot?.().planes || []).length })));
} finally { await browser.close(); }
process.exit(0);
