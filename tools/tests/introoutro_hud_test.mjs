// @browser
// During the outro (every preset, Map_01 + Map_02, exported ad, portrait 390x844) the HUD is off: no task bar, no unlock / refuel /
// collect buttons, no money bar (the whole gameplay HUD, like PAOutroCamera.hideDuringOutro); the end card still shows; the HUD is
// there before the goal. Shots: data/_shots/hud_<map>_<preset>_<t>.png.   node tools/lane.mjs -- node tools/tests/introoutro_hud_test.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { launchBrowser, openPage } from '../browser.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOTS = path.join(ROOT, 'data', '_shots');
fs.mkdirSync(SHOTS, { recursive: true });
const errs = []; let bad = 0;
const check = (n, ok, d = '') => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : ' ' + d)); };
const STEP = (s) => `(() => { const g = window.__PLAYABLE__.game; const n = Math.round(${s} / 0.02); for (let i = 0; i < n; i++) g.controls.step(0.02); return g.sim.t; })()`;
// visible HUD pieces (anything interactive / HUD-tagged that is painted), end card subtree excluded
const PROBE = `(() => [...document.querySelectorAll('[data-ui],[data-hud],button,[data-btn],[data-part]')].filter((e) => {
  if (e.closest('[data-endcard],[data-ui="endcard"],[data-ui="cta"]')) return false;
  const r = e.getBoundingClientRect(), c = getComputedStyle(e);
  return r.width > 2 && r.height > 2 && c.visibility !== 'hidden' && c.display !== 'none' && +c.opacity > 0.05;
}).map((e) => (e.getAttribute('data-ui') || e.getAttribute('data-hud') || e.getAttribute('data-part') || e.tagName)))()`;
const ECSHOWN = `(() => [...document.querySelectorAll('[data-endcard],[data-ui="endcard"]')].some((e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 20 && r.height > 20 && c.visibility !== 'hidden' && c.display !== 'none' && +c.opacity > 0.5; }))()`;
const browser = await launchBrowser();
for (const map of ['map1', 'map2']) for (const preset of ['fun', 'fun2', 'default']) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-hud-'));
  try {
    const p = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/templates/thomoc_map1.project.json'), 'utf8'));
    if (map !== 'map1') p.map = map;
    if (preset !== 'default') p.base.introOutro = { active: preset, presets: {} };
    const pf = path.join(dir, 'p.json'); fs.writeFileSync(pf, JSON.stringify(p));
    execFileSync('node', [path.join(ROOT, 'build/export-cli.mjs'), pf, '--network', 'generic', '-o', dir], { stdio: 'pipe' });
    const o = await openPage(browser, path.join(dir, fs.readdirSync(dir).find((f) => f.endsWith('.html'))), { width: 390, height: 844, isMobile: true });
    errs.push(...o.errors);
    const page = o.page, tag = `${map}/${preset}`;
    await page.waitForFunction(() => window.__PLAYABLE__ && window.__PLAYABLE__.state === 'running', null, { timeout: 60000 });
    await page.evaluate(() => { const g = window.__PLAYABLE__.game; g.pause(); g.controls.autoplay(true); });
    await page.evaluate(STEP(8));
    const before = await page.evaluate(PROBE);
    check(`${tag} HUD visible before the goal (${before.length} pieces)`, before.length > 0);
    const goal = () => page.evaluate(() => window.__PLAYABLE__.game.view.sequence.goalAt);
    for (let i = 0; i < 400 && (await goal()) === null; i++) await page.evaluate(STEP(1));
    check(`${tag} goal reached`, (await goal()) !== null);
    let e = 0, worst = [];
    for (const at of [0.1, 0.5, 1.0, 1.5, 2.0]) {
      await page.evaluate(STEP(at - e)); e = at;
      const ec = await page.evaluate(ECSHOWN);
      if (ec) break;
      const vis = await page.evaluate(PROBE);
      if (vis.length) worst = [at, vis];
      if (at === 1.0) await page.screenshot({ path: path.join(SHOTS, `hud_${map}_${preset}_1_0.png`) });
    }
    check(`${tag} no HUD / buttons / task bar during the outro`, !worst.length, JSON.stringify(worst));
    await page.evaluate(STEP(6));
    await page.screenshot({ path: path.join(SHOTS, `hud_${map}_${preset}_end.png`) });
    check(`${tag} end card shown`, await page.evaluate(ECSHOWN));
    await page.context().close();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
await browser.close();
check('zero console errors', errs.length === 0, JSON.stringify(errs.slice(0, 5)));
process.exit(bad ? 1 : 0);
