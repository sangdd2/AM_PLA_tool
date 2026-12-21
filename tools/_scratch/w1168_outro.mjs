// scratch GPA-1172: bot + forceEnd('completed') -> log state/track (endcard/end) + CTA. usage: node w1168_outro.mjs <file.html> <out.json> <shotPrefix>
import fs from 'node:fs';
import sharp from 'sharp';
import { launchBrowser } from '../browser.mjs';
const [file, out, pre] = process.argv.slice(2);
const browser = await launchBrowser();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
const page = await ctx.newPage();
const log = [], errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
page.on('pageerror', (e) => errs.push('pageerror ' + e.message));
await page.exposeFunction('__log', (s) => log.push(s));
await page.addInitScript(() => {
  const t0 = performance.now(), L = (s) => window.__log(((performance.now() - t0) / 1000).toFixed(1) + 's ' + s);
  window.mraid = { getState: () => 'default', isViewable: () => true, addEventListener: (e, f) => { if (e === 'ready') setTimeout(f, 0); }, removeEventListener() {}, open: (u) => L('mraid.open ' + u), getVersion: () => '2.0', useCustomClose() {}, close() {} };
  window.addEventListener('lc:track', (e) => L('track ' + e.detail.name));
  window.addEventListener('lc:cta', (e) => L('lc:cta ' + e.detail.source));
  let st = ''; setInterval(() => { const s = window.__PLAYABLE__ && window.__PLAYABLE__.state; if (s !== st) { st = s; L('state ' + s); } }, 100);
});
await page.goto('file://' + file + '?lcbot=1');
await page.waitForTimeout(12000);
const c = await page.evaluate(() => { const g = window.__PLAYABLE__.game, k = g && g.controls; return { has: !!g, keys: k ? Object.keys(k) : null }; });
log.push('controls ' + JSON.stringify(c));
await page.evaluate(() => { const k = window.__PLAYABLE__.game.controls; window.__log('forceEnd call'); if (k.forceEnd) k.forceEnd('completed'); else { let n = 0; while (!k.done && n++ < 3000) k.step(0.5); window.__log('stepped ' + n + ' x0.5s done=' + k.done + ' result=' + JSON.stringify(k.result)); } });
for (const s of [1, 3, 6]) { await page.waitForTimeout(s === 1 ? 1000 : 2500); await sharp(await page.screenshot()).png({ palette: true, colors: 64 }).toFile(`${pre}_outro_${s}.png`); }
await page.evaluate(() => window.__PLAYABLE__.cta('tap'));
await page.waitForTimeout(500);
fs.writeFileSync(out, JSON.stringify({ log, errs }, null, 1));
console.log(log.join('\n'), '\nerrs', errs.length);
await browser.close();
process.exit(0);
