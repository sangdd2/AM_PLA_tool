// scratch GPA-1168..1172: open an exported playable headless, shots + FPS + console + mraid log.
// usage: node tools/_scratch/w1168_run.mjs <file.html> <outDir> <tag> [seconds]
import fs from 'node:fs';
import sharp from 'sharp';
import { launchBrowser } from '../browser.mjs';
const [file, outDir, tag, secs = '20'] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });
const browser = await launchBrowser();
const res = {};
for (const [name, w, h] of [['port', 390, 844], ['land', 844, 390]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errs = [], log = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push('pageerror ' + e.message));
  page.on('requestfailed', (r) => errs.push('reqfail ' + r.url().slice(0, 80)));
  await page.exposeFunction('__log', (s) => log.push(s));
  await page.addInitScript(() => {
    const t0 = performance.now(), L = (s) => window.__log(((performance.now() - t0) / 1000).toFixed(1) + 's ' + s);
    window.mraid = { getState: () => 'default', isViewable: () => true, addEventListener: (e, f) => { if (e === 'ready') setTimeout(f, 0); }, removeEventListener() {}, open: (u) => L('mraid.open ' + u), getVersion: () => '2.0', useCustomClose() {}, close() {} };
    const wo = window.open; window.open = (u) => { L('window.open ' + u); return null; };
    window.__fps = []; let last = performance.now(), n = 0, acc = 0;
    const loop = (t) => { const d = t - last; last = t; acc += d; n++; if (acc >= 1000) { window.__fps.push(Math.round(n * 1000 / acc)); n = 0; acc = 0; } requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  });
  await page.goto('file://' + file);
  const shots = [];
  const total = +secs;
  for (let s = 0; s < total; s += 5) {
    await page.waitForTimeout(5000);
    const b = await page.screenshot();
    const f = `${outDir}/${tag}_${name}_t${s + 5}.png`;
    await sharp(b).png({ palette: true, colors: 128 }).toFile(f);
    shots.push(f);
  }
  const fps = await page.evaluate(() => window.__fps);
  res[name] = { errs, log, fps, shots };
  await ctx.close();
}
await browser.close();
fs.writeFileSync(`${outDir}/${tag}_run.json`, JSON.stringify(res, null, 1));
for (const k in res) console.log(k, 'errs', res[k].errs.length, 'fps', res[k].fps.join(','), res[k].log.join(' | '));
process.exit(0);
