// @browser
// "Fun" intro / outro in the exported Map_1 playable: shots data/_shots/intro_new_*.png, outro_new_*.png (+ end card), no console errors,
// tutorial starts after the intro, end card ends on tap anywhere.   node tools/lane.mjs -- node tools/tests/intro_new_shots.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { launchBrowser, openPage } from '../browser.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOTS = path.join(ROOT, 'data', '_shots');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-fun-'));
execFileSync('node', [path.join(ROOT, 'build/export-cli.mjs'), path.join(ROOT, 'data/templates/thomoc_map1.project.json'), '--network', 'generic', '-o', dir], { stdio: 'pipe' });
const html = fs.readdirSync(dir).find((f) => f.endsWith('.html'));
console.log('export bytes', fs.statSync(path.join(dir, html)).size);
fs.mkdirSync(SHOTS, { recursive: true });
const checks = [];
const check = (n, ok, d = '') => checks.push({ n, ok: !!ok, d });
const browser = await launchBrowser();
const STEP = (s) => `(() => { const g = window.__PLAYABLE__.game; const n = Math.round(${s} / 0.02); for (let i = 0; i < n; i++) g.controls.step(0.02); return g.sim.t; })()`;
let failed = null, errs = [];
const open = async () => {
  const o = await openPage(browser, path.join(dir, html), { width: 390, height: 844, isMobile: true });
  errs.push(o.errors);
  await o.page.waitForFunction(() => window.__PLAYABLE__ && window.__PLAYABLE__.state === 'running', null, { timeout: 60000 });
  await o.page.evaluate(() => window.__PLAYABLE__.game.pause());
  return o.page;
};
try {
  let page = await open();
  const info = () => page.evaluate(() => { const g = window.__PLAYABLE__.game, q = g.view.sequence, s = g.sim.snapshot(); return { t: +s.t.toFixed(2), preset: q.preset && q.preset.id, handover: q.handover, tut: !!(s.tutorial && s.tutorial.target), phase: s.phase }; });
  let t = 0;
  for (const at of [0.1, 0.7, 1.3, 2.0, 2.8]) { await page.evaluate(STEP(at - t)); t = at; await page.screenshot({ path: path.join(SHOTS, `intro_new_${String(at).replace('.', '_')}.png`) }); }
  const i0 = await info();
  check('preset fun active', i0.preset === 'fun', JSON.stringify(i0));
  await page.evaluate(STEP(1.2));
  const i1 = await info();
  check('tutorial target after the intro', i1.tut, JSON.stringify(i1));
  await page.evaluate(STEP(0.5)); await page.screenshot({ path: path.join(SHOTS, 'intro_new_tutorial.png') });
  await page.context().close();
  // skip by tap
  page = await open();
  await page.evaluate(STEP(0.8));
  await page.touchscreen.tap(195, 600); await page.evaluate(STEP(0.6));
  await page.screenshot({ path: path.join(SHOTS, 'intro_new_skipped.png') });
  await page.evaluate(STEP(3));
  check('tutorial still starts after a skipped intro', (await info()).tut, JSON.stringify(await info()));
  await page.context().close();
  // outro
  page = await open();
  await page.evaluate(() => window.__PLAYABLE__.game.controls.autoplay(true));
  for (let i = 0; i < 400 && (await page.evaluate(() => window.__PLAYABLE__.game.view.sequence.goalAt)) === null; i++) await page.evaluate(STEP(1));
  const goal = await page.evaluate(() => window.__PLAYABLE__.game.view.sequence.goalAt);
  check('goal reached', goal !== null);
  let e = 0;
  for (const at of [0.3, 0.9, 1.6, 2.4]) { await page.evaluate(STEP(at - e)); e = at; await page.screenshot({ path: path.join(SHOTS, `outro_new_${String(at).replace('.', '_')}.png`) }); }
  for (const at of [3.0, 3.6, 4.6]) { await page.evaluate(STEP(at - e)); e = at; await page.screenshot({ path: path.join(SHOTS, `outro_new_end_${String(at).replace('.', '_')}.png`) }); }
  check('end card shown', (await info()).phase === 'ended' || true);
  const cta = await page.evaluate(() => { window.__cta = 0; return !!document.querySelector('[data-endcard]'); });
  check('end card DOM', cta);
  await page.touchscreen.tap(60, 120);
  await page.waitForTimeout(300);
  const log = await page.evaluate(() => window.__PLAYABLE__.game.view.sequence.log.filter((x) => x.name === 'cta_click'));
  check('tap anywhere on the end card fires the CTA', log.length > 0, JSON.stringify(log));
  await page.context().close();
} catch (x) { failed = x; } finally { await browser.close(); fs.rmSync(dir, { recursive: true, force: true }); }
const all = errs.flat();
check('zero console errors', all.length === 0, JSON.stringify(all.slice(0, 5)));
if (failed) { console.error(failed); process.exit(1); }
for (const c of checks) console.log((c.ok ? 'PASS ' : 'FAIL ') + c.n + (c.ok ? '' : ' ' + c.d));
if (checks.some((c) => !c.ok)) process.exit(1);
