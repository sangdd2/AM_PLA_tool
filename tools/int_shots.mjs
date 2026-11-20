// INTEGRATE (docs/INTEGRATE.md): exported ad checks + shots data/_shots/int_*.png.
//   node tools/lane.mjs -- node tools/int_shots.mjs
// Exports the template with a UI-tab style edit of the world `plane` template (collect text) and plays it by real touch
// taps (portrait 1080x1920, landscape 1920x1080): the edited bubble text shows (EDITOR R2), coins fly to the VISIBLE
// wallet (doc `data-fx="coin"`), the wallet number = sim cash at rest, Vietnamese text uses Liberation per glyph, the end
// card is the Map4 doc's `win` screen (built-in hidden). Prints one JSON line per orientation; exits 1 on a failed check.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { exportPlayable } from '../src/export/index.js';
import { nodeExportDefaults } from '../build/playable_bundle.mjs';
import { ROOT } from '../build/pack.mjs';
import { launchBrowser } from './browser.mjs';
import { loadGameplay } from '../src/games/loader.js';
import { defaultAirportDoc } from '../src/playable/ui/airport_doc.js';
await loadGameplay('airport');

const p = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/templates/thomoc_map1.project.json'), 'utf8'));
const doc = defaultAirportDoc();
const walk = (l, f) => { for (const e of l || []) { f(e); walk(e.children, f); } };
walk(doc.world.plane.elements, (e) => { if (e.id === 'plane_Done_1_Text_TMP') e.text = '+{reward|int}'; }); // UI-tab edit
p.base.ui.doc = doc; p.base.ui.map4Doc = true; // the Map4 doc UI is opt-in (default: built-in theme UI)
p.base.params.timeLimit = 60;
const out = exportPlayable(p, { ...nodeExportDefaults(), network: 'generic' });
const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tm-int-')), 'ad.html');
fs.writeFileSync(file, out.html);
const SH = path.join(ROOT, 'data/_shots');
const browser = await launchBrowser();
let fail = 0;
const check = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } };

const PICK = () => {
  const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 4 && cs.display !== 'none' && cs.visibility !== 'hidden' && r.left < innerWidth && r.top < innerHeight && r.right > 0 && r.bottom > 0 ? r : null; };
  const pick = (sel) => { for (const e of document.querySelectorAll(sel)) { const r = vis(e); if (r) { const x = r.left + r.width / 2, y = r.top + r.height / 2, h = document.elementFromPoint(x, y); if (h && (h === e || e.contains(h))) return { x, y, id: e.dataset.btn, state: e.dataset.state }; } } return null; };
  return pick('[data-btn^="truck."][data-state="collect"]') || pick('[data-btn^="truck."][data-guided="1"]') || pick('[data-btn][data-state="guided"]') || pick('[data-btn^="unlock"][data-state="affordable"]') || pick('[data-btn^="truck."][data-state="ready"]');
};
for (const [name, w, h] of [['portrait', 360, 640], ['landscape', 640, 360]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(pathToFileURL(file).href);
  await page.waitForFunction(() => window.__PLAYABLE__ && window.__PLAYABLE__.state === 'running', null, { timeout: 60000 });
  await page.touchscreen.tap(w / 2, h / 2);
  const r = { name, collects: 0, coinShot: false, editedText: null };
  for (let i = 0; i < 400; i++) {
    const t = await page.evaluate(() => window.__PLAYABLE__.game.controls.t);
    if (t > 30 || r.coinShot) break;
    const tg = await page.evaluate(PICK);
    if (tg && tg.state === 'collect' && !r.coinShot) {
      r.editedText = await page.evaluate((id) => { const b = document.querySelector(`[data-btn="${id}"]`); const tx = b && b.parentNode.querySelector('[data-wd="plane_Done_1_Text_TMP"] .wd-tx'); return tx && tx.textContent; }, tg.id);
      await page.touchscreen.tap(tg.x, tg.y);
      r.collects++;
      await page.waitForTimeout(350);
      r.fx = await page.evaluate(() => { const fx = document.querySelector('canvas').parentNode.__fx; const c = document.querySelector('[data-fx="coin"]'); const b = c && c.getBoundingClientRect(); const s = fx.stats(); return { pending: s.pending, scale: s.scale, coin: b && { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2), vis: getComputedStyle(c).visibility }, lcuiCoins: document.querySelectorAll('.lcui-coin').length }; });
      await page.screenshot({ path: path.join(SH, `int_${name}_cash_collect.png`) });
      r.coinShot = true;
      continue;
    }
    if (tg) await page.touchscreen.tap(tg.x, tg.y);
    await page.waitForTimeout(200);
  }
  await page.waitForTimeout(2500); // coins landed, count-up settled
  r.wallet = await page.evaluate(() => { const el = document.querySelector('[data-ui="doc.cashText"]'); return { shown: el && el.textContent.trim(), cash: window.__PLAYABLE__.game.sim.snapshot().cash }; });
  r.bubbles = await page.evaluate(() => document.querySelectorAll('.wd-item').length);
  await page.screenshot({ path: path.join(SH, `int_${name}_mid.png`) });
  r.font = await page.evaluate(async () => { await document.fonts.ready; const t = [...document.querySelectorAll('.sq-text,[data-ui="doc.tutText"]')].map((e) => getComputedStyle(e).fontFamily); return { liberation: document.fonts.check('900 20px "LC Liberation Sans"', 'ạể'), lilita: document.fonts.check('900 20px "TM Lilita One"', 'A'), families: t.slice(0, 2) }; });
  // end card: fast-forward to the timeout
  await page.evaluate(() => { const g = window.__PLAYABLE__.game; g.fastForward(Math.max(0, 70 - g.controls.t)); });
  await page.waitForFunction(() => [...document.querySelectorAll('[data-screen="win"],[data-screen="lose"]')].some((s) => s.style.display !== 'none' && s.getBoundingClientRect().width > 10), null, { timeout: 30000 });
  await page.waitForTimeout(1200);
  r.end = await page.evaluate(() => ({ doc: [...document.querySelectorAll('[data-screen="win"],[data-screen="lose"]')].filter((s) => s.style.display !== 'none').map((s) => s.dataset.screen), builtinHidden: [...document.querySelectorAll('[data-ui="endcard"]')].every((e) => getComputedStyle(e).visibility === 'hidden') }));
  await page.screenshot({ path: path.join(SH, `int_${name}_end.png`) });
  r.errors = errors;
  console.log(JSON.stringify(r));
  check(r.coinShot && r.collects >= 1, `${name}: no cash collect tap`);
  check(r.editedText === '+600', `${name}: world bubble ignores the doc edit (${r.editedText})`);
  check(r.fx && r.fx.coin && r.fx.coin.vis !== 'hidden' && r.fx.lcuiCoins === 0, `${name}: coin target / DOM coins ${JSON.stringify(r.fx)}`);
  check(r.wallet.shown === String(Math.round(r.wallet.cash)), `${name}: wallet ${r.wallet.shown} != sim cash ${r.wallet.cash}`);
  check(r.font.liberation, `${name}: Liberation Sans not loaded`);
  check(r.end.doc.length === 1 && r.end.builtinHidden, `${name}: end card ${JSON.stringify(r.end)}`);
  check(!errors.length, `${name}: console errors`);
  await ctx.close();
}
await browser.close();
console.log(fail ? `int_shots: ${fail} failed` : 'int_shots: all checks OK');
process.exit(fail ? 1 : 0);
