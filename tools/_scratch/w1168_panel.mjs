// scratch GPA-1172: Studio shots of the Noel panel (Noel on / Intro / Outro / CTA) + field-write check. usage: node w1168_panel.mjs <outDir>
import sharp from 'sharp';
import { launchBrowser } from '../browser.mjs';
import { openStudio } from '../tests/scene_util.mjs';
const out = process.argv[2];
const browser = await launchBrowser();
try {
  const { page } = await openStudio(browser);
  page.on('pageerror', (e) => console.log('PAGEERR', e.message));
  await page.evaluate(() => window.__studio.setMap('map2noel'));
  await page.waitForTimeout(3000);
  await page.evaluate(() => window.__studio.setWorkspace('noel'));
  await page.waitForSelector('[data-panel="noel"]', { timeout: 20000 });
  const shot = async (name, sel) => {
    if (sel) await page.evaluate((s) => document.querySelector(s)?.scrollIntoView({ block: 'start' }), sel);
    await page.waitForTimeout(700);
    await sharp(await page.screenshot()).resize({ width: 1000 }).png({ palette: true, colors: 32, effort: 10 }).toFile(`${out}/panel_${name}.png`);
  };
  await shot('noel', '[data-group="noel"]');
  // change fields through the real controls
  await page.evaluate(() => { const r = document.querySelector('[data-noel="snow.count"]'); r.value = 400; r.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.evaluate(() => document.querySelector('[data-noel="warm"]').click()); await page.waitForTimeout(300);
  const after = await page.evaluate(() => { const n = window.__studio && window.__studio.level ? window.__studio.level.noel : null; return n; }).catch(() => null);
  await shot('noel_edited', '[data-group="noel"]');
  await shot('intro', '[data-group="intro"]');
  await shot('cta', '[data-group="cta"]');
  console.log('noel after edit', JSON.stringify(after && { snow: after.snow.count, warm: after.warm }));
  console.log('introInfo', await page.textContent('[data-noel="introInfo"]'), '| outro', await page.textContent('[data-noel="outroInfo"]'));
  await page.fill('[data-noel="ctaText"]', 'Play Noel'); await page.keyboard.press('Tab'); await page.waitForTimeout(300);
  await shot('cta_edited', '[data-group="cta"]');
  await page.screenshot({ path: `${out}/panel_full_raw.png` });
} finally { await browser.close(); }
process.exit(0);
