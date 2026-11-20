// @browser
// ONE canvas scaler for the built-in theme UI (src/ui/scaler.js): in an exported playable every UI element (HUD money,
// world pins, tutorial hand / text, end card) must have the SAME authored size (rect / uiScale) on every device, so its
// size in reference px (rect / canvasUnit, Unity CanvasScaler 1080x1920, match height) is a constant ratio.
// Portrait 360x640, 390x844, 412x915, 768x1024, 390x844@dpr3 and landscape 844x390, 1024x768.
//   node tools/lane.mjs -- node tools/tests/ui_scale_test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { launchBrowser, openPage } from '../browser.mjs';
import { uiScale, canvasUnit } from '../../src/ui/scaler.js';

// pure checks: iPhone 14 is the authoring stage (1), match height, landscape = the reference turned
assert.ok(Math.abs(uiScale(390, 844) - 844 / 844) < 0.01);
assert.ok(Math.abs(canvasUnit(1080, 1920) - 1) < 1e-9 && Math.abs(canvasUnit(1920, 1080) - 1) < 1e-9);
assert.ok(Math.abs(uiScale(780, 1688) / uiScale(390, 844) - 2) < 1e-9);
assert.equal(uiScale(0, 0), 1);

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-scale-'));
execFileSync('node', [path.join(ROOT, 'build/export-cli.mjs'), path.join(ROOT, 'data/templates/thomoc_map1.project.json'), '--network', 'generic', '-o', dir], { stdio: 'pipe' });
const html = path.join(dir, fs.readdirSync(dir).find((f) => f.endsWith('.html')));
const STEP = (s) => `(() => { const g = window.__PLAYABLE__.game; const n = Math.round(${s} / 0.02); for (let i = 0; i < n; i++) g.controls.step(0.02); return g.sim.t; })()`;
const SEL = { money: '[data-ui="money"]', pin: '[data-btn^="truck."],[data-btn^="unlock."]', hand: '.sq-hand,[data-ui="hand"]', tip: '.sq-text,[data-ui="tutorialText"]', endCta: '[data-ui="endcard.cta"]' };
const rectOf = (sel) => { // first visible match: layout rect in px (no CSS fit transform in the export)
  for (const el of document.querySelectorAll(sel)) { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); if (r.width > 0 && cs.display !== 'none' && cs.visibility !== 'hidden') return { w: r.width, h: r.height }; }
  return null;
};
const ALL = [[360, 640, 1], [390, 844, 1], [412, 915, 1], [768, 1024, 1], [390, 844, 3], [844, 390, 1], [1024, 768, 1]];
// each view autoplays to the end card in software GL (~2 min): `node ui_scale_test.mjs 0,1,2` runs a subset
const VIEWS = process.argv[2] ? process.argv[2].split(',').map((i) => ALL[+i]) : ALL;
const rows = [];
const browser = await launchBrowser();
try {
  for (const [w, h, dpr] of VIEWS) {
    const { page, errors } = await openPage(browser, html, { width: w, height: h, dpr, isMobile: true });
    await page.waitForFunction(() => window.__PLAYABLE__ && window.__PLAYABLE__.state === 'running', null, { timeout: 60000 });
    await page.evaluate(() => window.__PLAYABLE__.game.pause());
    const got = {};
    const grab = async () => { for (const [k, sel] of Object.entries(SEL)) { const r = await page.evaluate(`(${rectOf})(${JSON.stringify(sel)})`); if (r && !got[k]) got[k] = r; } };
    for (let i = 0; i < 12; i++) { await page.evaluate(STEP(0.5)); await grab(); }
    await page.evaluate(() => window.__PLAYABLE__.game.controls.autoplay(true));
    for (let i = 0; i < 40 && (await page.evaluate(() => window.__PLAYABLE__.game.sim.snapshot().phase)) !== 'ended'; i++) await page.evaluate(STEP(3));
    await page.evaluate(STEP(1.2));
    await grab();
    const s = uiScale(w, h), u = canvasUnit(w, h);
    console.error(`view ${w}x${h}@${dpr} done ${JSON.stringify(got)}`);
    rows.push({ view: `${w}x${h}${dpr > 1 ? '@' + dpr : ''}`, s, u, got, errors });
    await page.context().close();
  }
} finally { await browser.close(); fs.rmSync(dir, { recursive: true, force: true }); }

const keys = Object.keys(SEL);
console.log('size of each element as authored px (rect / uiScale) and as reference px (rect / canvasUnit; ref 1080x1920)');
for (const k of keys) {
  const have = rows.filter((r) => r.got[k]);
  for (const r of rows) console.log(`${k.padEnd(7)} ${r.view.padEnd(11)} scale ${r.s.toFixed(3)}  ` + (r.got[k] ? `w ${r.got[k].w.toFixed(1)}px = ${(r.got[k].w / r.s).toFixed(1)} authored = ${(r.got[k].w / r.u).toFixed(1)} ref` : 'not on screen'));
  if (have.length < 2) continue;
  const a = have.map((r) => r.got[k].w / r.s), med = [...a].sort((x, y) => x - y)[a.length >> 1];
  // end card: the panel is also fitted into the safe rect (a narrower aspect may shrink it), pins / hand have fixed px
  const tol = k === 'endCta' ? 0.12 : 0.05;
  for (let i = 0; i < a.length; i++) assert.ok(Math.abs(a[i] / med - 1) <= tol, `${k} ${have[i].view}: ${a[i].toFixed(1)} authored px vs median ${med.toFixed(1)}`);
}
for (const k of ['money', 'endCta']) assert.equal(rows.filter((r) => r.got[k]).length, rows.length, `${k} on every device`);
assert.equal(rows.flatMap((r) => r.errors).length, 0, 'zero console errors');
console.log('ui_scale_test ok');
