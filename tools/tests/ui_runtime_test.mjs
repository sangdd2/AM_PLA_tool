// @browser
// UI in the real playable (src/runtime + src/ui), both themes, 390x844 and 844x390, bot + fastForward:
// world-anchored unlock buttons or edge chips inside the canvas, wait hint, measure() clean (no overflow / small target /
// outside safe), end card, zero console errors. Shots data/_shots/ui_game_<theme>_<w>x<h>_<t>.png (look at them).
//   node tools/lane.mjs -- node tools/tests/ui_runtime_test.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { launchBrowser, openPage } from '../browser.mjs';
import { makePack } from './fixtures/runtime_pack.mjs';
import { loadGameplay as __loadGp } from '../../src/games/loader.js';
await __loadGp('airport'); // ThoMoc: node-side exports read the registry

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const SHOTS = path.join(ROOT, 'data', '_shots');
const bundle = (await esbuild.build({
  entryPoints: [path.join(HERE, 'fixtures', 'ui_runtime_entry.js')], bundle: true, format: 'esm', write: false, absWorkingDir: ROOT, logLevel: 'silent',
})).outputFiles[0].text;
const HTML = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,">'
  + '<style>html,body{margin:0;background:#000;overflow:hidden}</style><div id="app"></div><script type="module" src="/bundle.js"></script>';
const files = {
  '/': ['text/html', () => HTML], '/bundle.js': ['text/javascript', () => bundle], '/pack.json': ['application/json', () => JSON.stringify(makePack())],
  '/level.json': ['application/json', () => JSON.stringify(JSON.parse(fs.readFileSync(path.join(ROOT, 'data/templates/thomoc_map1.project.json'), 'utf8')).base)],
  '/env.json': ['application/json', () => fs.readFileSync(path.join(ROOT, 'data/env.json'))],
};
const server = http.createServer((req, res) => {
  const f = files[req.url.split('?')[0]];
  if (!f) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': f[0] + '; charset=utf-8' }).end(f[1]());
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;
const checks = [];
const check = (name, ok, detail = '') => checks.push({ name, ok: !!ok, detail });
const browser = await launchBrowser();
const errors = [];
let failed = null;
fs.mkdirSync(SHOTS, { recursive: true });
try {
  for (const theme of ['lumber_classic', 'lumber_bold']) {
    for (const [w, h, o] of [[390, 844, 'portrait'], [844, 390, 'landscape']]) {
      const lang = theme === 'lumber_bold' ? 'vi' : 'en';
      const { page, errors: errs } = await openPage(browser, `${base}?w=${w}&h=${h}&o=${o}&theme=${theme}&lang=${lang}`, { width: w, height: h });
      errors.push(errs);
      await page.evaluate(() => window.__ready);
      const tag = `${theme.replace('lumber_', '')}_${w}x${h}`;
      // first moment with a visible unlock button (guided, after the intro): button or edge chip inside the canvas
      const tb = await page.evaluate(() => { const g = window.__game; for (let i = 0; i < 80; i++) { const s = g.sim.snapshot(); if (!s.intro && g.sim.t > 4 && [...s.slots, ...s.gates].some((x) => !x.unlocked)) break; g.fastForward(0.1); } g.fastForward(0.02); return g.sim.t; });
      const vis = await page.evaluate(() => [...document.querySelectorAll('[data-btn^="unlock."],[data-ind]')].filter((e) => e.style.display !== 'none')
        .map((e) => { const r = e.getBoundingClientRect(); return { id: e.dataset.ui, state: e.dataset.state, inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight }; }));
      check(`${tag}: unlock buttons / chips shown inside the canvas (t=${tb.toFixed(2)})`, vis.length > 0 && vis.every((v) => v.inside), JSON.stringify(vis));
      await page.screenshot({ path: path.join(SHOTS, `ui_game_${tag}_guided.png`) });
      let t = tb;
      for (const target of [8, 20, 43]) {
        await page.evaluate((s) => window.__game.fastForward(s), target - t);
        t = target;
        await page.evaluate(() => window.__game.fastForward(0.6)); // let the HUD settle (no fast-forward flag)
        await page.screenshot({ path: path.join(SHOTS, `ui_game_${tag}_${target}s.png`) });
        const m = await page.evaluate(() => window.__game.view.ui.measure());
        const bad = m.filter((x) => x.overflow || x.tooSmall || x.outsideSafe);
        check(`${tag} t=${target}: no overflow / small target / outside safe`, !bad.length, JSON.stringify(bad.map((x) => [x.elementId, x.minTouchPx, x.rect])));
        const ov = m.filter((x) => x.occludedBy.length && x.interactive);
        check(`${tag} t=${target}: interactive elements not overlapped`, !ov.length, JSON.stringify(ov.map((x) => x.elementId + '>' + x.occludedBy)));
      }
      await page.evaluate(() => window.__game.fastForward(1200));
      await page.evaluate(() => window.__game.fastForward(4));
      await page.screenshot({ path: path.join(SHOTS, `ui_game_${tag}_end.png`) });
      const m = await page.evaluate(() => window.__game.view.ui.measure());
      check(`${tag}: end card CTA visible and >= 44 px`, m.some((x) => x.elementId === 'endcard.cta' && x.minTouchPx >= 44 && !x.outsideSafe), JSON.stringify(m.map((x) => x.elementId)));
      await page.context().close();
    }
  }
} catch (e) { failed = e; } finally { await browser.close(); server.close(); }
const all = errors.flat();
check('zero console errors', all.length === 0, JSON.stringify(all.slice(0, 5)));
if (failed) { console.error(failed); process.exit(1); }
for (const c of checks) console.log((c.ok ? 'PASS ' : 'FAIL ') + c.name + (c.ok ? '' : ' ' + c.detail));
if (checks.some((c) => !c.ok)) process.exit(1);
console.log(`ui_runtime_test ok (${checks.length} checks)`);
