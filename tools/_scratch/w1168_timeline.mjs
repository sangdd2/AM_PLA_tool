// scratch GPA-1172: timeline of a real export (state, lc:track events) + CTA -> mraid.open log. usage: node w1168_timeline.mjs <file.html> <out.json> [seconds]
import fs from 'node:fs';
import { launchBrowser } from '../browser.mjs';
const [file, out, secs = '60'] = process.argv.slice(2);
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
  let st = ''; setInterval(() => { const s = window.__PLAYABLE__ && window.__PLAYABLE__.state; if (s !== st) { st = s; L('state ' + s); } }, 200);
});
await page.goto('file://' + file);
await page.waitForTimeout(+secs * 1000);
await page.evaluate(() => window.__PLAYABLE__.cta('tap'));
await page.waitForTimeout(500);
const info = await page.evaluate(() => ({ state: window.__PLAYABLE__.state, ctaCount: window.__PLAYABLE__.ctaCount, lastCta: window.__PLAYABLE__.lastCta, events: window.__PLAYABLE__.events.map((e) => e.name) }));
fs.writeFileSync(out, JSON.stringify({ log, errs, info }, null, 1));
console.log(log.join('\n'), '\nerrs', errs.length, JSON.stringify(info));
await browser.close();
process.exit(0);
