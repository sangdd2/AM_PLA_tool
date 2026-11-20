// Landscape / portrait end card + HUD measure of the exported ad (CTA >= 44 CSS px, no overlap, inside the screen) + shots data/_shots/final2_land_*.png.
//   node tools/lane.mjs -- node tools/land_check.mjs   (exit 1 on a failed check)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { exportPlayable } from '../src/export/index.js';
import { nodeExportDefaults } from '../build/playable_bundle.mjs';
import { ROOT } from '../build/pack.mjs';
import { launchBrowser } from './browser.mjs';
import { loadGameplay } from '../src/games/loader.js';
await loadGameplay('airport');
const p = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/templates/thomoc_map1.project.json'), 'utf8'));
p.base.params.timeLimit = 60;
p.base.ui = { ...p.base.ui, map4Doc: true }; // measures the Map4 doc end card (opt-in; default export draws the built-in theme UI)
const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tm-land-')), 'ad.html');
fs.writeFileSync(file, exportPlayable(p, { ...nodeExportDefaults(), network: 'generic' }).html);
const SH = path.join(ROOT, 'data/_shots'); fs.mkdirSync(SH, { recursive: true });
const browser = await launchBrowser();
let fail = 0;
const check = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } };
for (const [name, w, h, dpr] of [['1920x1080', 1920, 1080, 1], ['844x390', 844, 390, 2], ['390x844', 390, 844, 2]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, isMobile: w < 1000, hasTouch: w < 1000 });
  const page = await ctx.newPage();
  await page.goto(pathToFileURL(file).href);
  await page.waitForFunction(() => window.__PLAYABLE__ && window.__PLAYABLE__.state === 'running', null, { timeout: 60000 });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: path.join(SH, `final2_land_${name}_hud.png`) });
  await page.evaluate(() => { const g = window.__PLAYABLE__.game; g.fastForward(Math.max(0, 70 - g.controls.t)); });
  await page.waitForFunction(() => [...document.querySelectorAll('[data-screen="win"],[data-screen="lose"]')].some((s) => s.style.display !== 'none' && s.getBoundingClientRect().width > 10), null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  const r = await page.evaluate(() => {
    const sc = [...document.querySelectorAll('[data-screen="win"],[data-screen="lose"]')].find((s) => s.style.display !== 'none');
    const box = (id) => { const e = sc.querySelector(`[data-id="${id}"]`); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
    const s = sc.dataset.screen === 'win' ? '' : '_lose';
    return { screen: sc.dataset.screen, logo: box('ecLogo' + s), title: box('ecTitle' + s), cta: box('ctaButton' + s), plane: box('ecPlane' + s), band: box('ecBand' + s), hand: box('ecHand' + s), W: innerWidth, H: innerHeight };
  });
  console.log(name, JSON.stringify(r));
  const inside = (b) => b.x >= -1 && b.y >= -1 && b.x + b.w <= r.W + 1 && b.y + b.h <= r.H + 1;
  const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  check(r.cta.h >= 44, `${name}: CTA ${r.cta.h.toFixed(1)} px < 44`);
  for (const k of ['logo', 'title', 'cta']) check(inside(r[k]), `${name}: ${k} outside the screen`);
  check(!hit(r.logo, r.title) && !hit(r.logo, r.cta) && !hit(r.title, r.cta), `${name}: logo / title / CTA overlap`);
  await page.screenshot({ path: path.join(SH, `final2_land_${name}_end.png`) });
  await ctx.close();
}
await browser.close();
console.log(fail ? `land_check: ${fail} failed` : 'land_check: all OK');
process.exit(fail ? 1 : 0);
