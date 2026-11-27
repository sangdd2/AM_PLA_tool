// @browser
// Task bar WYSIWYG: the UI editor's phone frame (iPhone 14 390x844) and the real HUD (createUI as view.js builds it: scaler, no safe override,
// level theme/strings) must place the bar, phase text, boxes and both cards at the same px (<= 3 px). Portrait only (Map4).
//   node tools/lane.mjs -- node tools/tests/ui_taskbar_wysiwyg_test.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { launchBrowser, openPage } from '../browser.mjs';
import { loadGameplay } from '../../src/games/loader.js';
await loadGameplay('airport');

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const bundle = (await esbuild.build({
  entryPoints: [path.join(HERE, 'fixtures', 'ui_editor_entry.jsx')], bundle: true, format: 'esm', write: false, absWorkingDir: ROOT,
  logLevel: 'silent', jsx: 'automatic', jsxImportSource: 'preact', loader: { '.json': 'json' },
})).outputFiles[0].text;
const CSS = fs.readFileSync(path.join(ROOT, 'src/app/app.css'), 'utf8');
const HTML = `<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><style>${CSS}</style><div id="app"></div><script type="module" src="/b.js"></script>`;
const server = http.createServer((req, res) => {
  if (req.url.startsWith('/b.js')) res.writeHead(200, { 'content-type': 'text/javascript' }).end(bundle);
  else if (req.url === '/' || req.url.startsWith('/?')) res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(HTML);
  else res.writeHead(404).end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const level = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/templates/user_default.json'), 'utf8')).base;
const browser = await launchBrowser();
let bad = [];
try {
  const { page, errors } = await openPage(browser, `http://127.0.0.1:${server.address().port}/`, { width: 1440, height: 1000 });
  await page.evaluate(() => window.__ready);
  await page.evaluate((l) => window.__setLevel(l), level);
  for (const [dev, W, H] of [['ip14', 390, 844], ['se', 375, 667], ['pixel7', 412, 915], ['promax', 430, 932]]) {
    await page.selectOption('[data-ue-device]', dev);
    await page.waitForSelector('[data-ue-screen] [data-ui="taskBar"]');
    await page.waitForTimeout(500);
    const res = await page.evaluate(async ([lv, W, H]) => {
      const rt = window.__rt;
      const grab = (root) => {
        const out = {}, br = root.getBoundingClientRect(), z = br.width / W; // the editor frame is CSS-zoomed to fit the stage
        for (const id of ['taskBar', 'fill', 'icon', 'phase', 'percent', 'card', 'card2']) {
          const el = id === 'taskBar' ? root.querySelector('[data-ui="taskBar"]') : root.querySelector(`[data-ui="taskBar"] [data-part="${id}"]`);
          if (el) { const r = el.getBoundingClientRect(); out[id] = [r.x - br.x, r.y - br.y, r.width, r.height].map((v) => Math.round((v / z) * 10) / 10); }
        }
        return out;
      };
      const ed = grab(document.querySelector('[data-ue-screen]'));
      // real HUD: same level, same demo frames, createUI like view.js (scaler, no safe override)
      const host = document.createElement('div');
      host.style.cssText = `position:fixed;left:0;top:0;width:${W}px;height:${H}px;z-index:99999;background:#7fa65a;overflow:hidden`;
      document.body.appendChild(host);
      const root = document.createElement('div'); root.style.cssText = 'position:absolute;inset:0'; host.appendChild(root);
      const theme = rt.overridesFor(lv.ui, 'portrait') ? rt.mergeTheme(rt.resolveTheme(lv.ui.theme || 'lumber_classic'), rt.overridesFor(lv.ui, 'portrait')) : lv.ui.theme || 'lumber_classic';
      const ui = rt.createUI({ root, theme, themeLandscape: theme, layout: lv.view.layouts, strings: { ...(lv.ui.strings || {}) }, lang: 'en', orientation: 'portrait', scaler: true });
      for (const [s, , ctx] of rt.previewFrames(lv, 'play', 'locked', null, {})) ui.update(s, [], { ...ctx, instant: true });
      await new Promise((r) => setTimeout(r, 400));
      const real = grab(host);
      host.remove(); ui.destroy();
      return { ed, real };
    }, [level, W, H]);
    for (const k of Object.keys(res.ed)) { const a = res.ed[k], b = res.real[k]; if (!b || a.some((v, i) => Math.abs(v - b[i]) > 3)) bad.push(`${dev} ${k}: editor ${a} real ${b}`); }
  }
  if (errors.length) bad.push('console errors: ' + errors.slice(0, 3).join(' | '));
} finally { await browser.close(); server.close(); }
if (bad.length) { console.error('FAIL\n' + bad.join('\n')); process.exit(1); }
console.log('ok - task bar editor == real HUD on 4 devices');
