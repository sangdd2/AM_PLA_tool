// Screenshots of the built studio (dist/ThoMocStudio.html): samples/shots/studio_*.png. node tools/lane.mjs -- node tools/studio_shots.mjs
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { launchBrowser } = await import(pathToFileURL(path.join(ROOT, 'tools/browser.mjs')).href);
const SHOTS = path.join(ROOT, 'samples/shots');
const browser = await launchBrowser();
const errors = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(pathToFileURL(path.join(ROOT, 'dist/ThoMocStudio.html')).href, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__studio && window.__studio.ready, null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(SHOTS, 'studio_home.png') });
  await page.evaluate(() => { window.__studio.newProject('thomoc_map1'); window.__studio.setWorkspace('scene'); });
  await page.waitForFunction(() => document.querySelector('[data-workspace="scene"] canvas'), null, { timeout: 90000 });
  await page.waitForTimeout(4000);
  await page.screenshot({ path: path.join(SHOTS, 'studio_canh.png') });
  const ws = async (id, name) => { await page.evaluate((w) => window.__studio.setWorkspace(w), id); await page.waitForTimeout(3000); await page.screenshot({ path: path.join(SHOTS, `studio_${name}.png`) }); };
  await ws('ui', 'giaodien');
  const dock = async (sel, name) => {
    const l = page.locator(sel).first();
    if (!(await l.count())) { console.log('missing', sel); return; }
    await l.click({ force: true }); await page.waitForTimeout(2500);
    await page.screenshot({ path: path.join(SHOTS, `studio_${name}.png`) });
  };
  await dock('[data-win="tutorial"], .dk-tab[title="Hướng dẫn"] .dk-tt', 'huongdan');
  for (let k = 0; k < 6; k++) { const x = page.locator('.dk-b[title="Close"]').first(); if (!(await x.count())) break; await x.click(); await page.waitForTimeout(300); } // close the floating windows over the bottom dock
  await dock('.dk-tab[title="Hiệu ứng"] .dk-tt', 'hieuung');
  await dock('.dk-tab[title="Tối ưu"]', 'toiuu');
  await ws('publish', 'xuat');
  await page.waitForTimeout(4000);
  await page.screenshot({ path: path.join(SHOTS, 'studio_xuat.png') });
  console.log('errors', JSON.stringify(errors));
} finally {
  await browser.close();
}
