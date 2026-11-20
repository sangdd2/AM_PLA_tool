// @browser
// UI editor (browser): UIEditorPanel with an in-memory commit. Select by click in the phone frame, drag to move,
// state switcher renders each unlock state with the real createUI, checks list, style edit, save/apply theme,
// reset element, device presets, zero console errors. Shots data/_shots/ui_editor_*.png.
//   node tools/lane.mjs -- node tools/tests/ui_editor_test.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { launchBrowser, openPage } from '../browser.mjs';
import { loadGameplay as __loadGp } from '../../src/games/loader.js';
await __loadGp('airport'); // ThoMoc: node-side exports read the registry

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const SHOTS = path.join(ROOT, 'data', '_shots');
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
const checks = [];
const check = (name, ok, detail = '') => checks.push({ name, ok: !!ok, detail });
const browser = await launchBrowser();
let failed = null, errors = [];
try {
  const { page, errors: errs } = await openPage(browser, `http://127.0.0.1:${server.address().port}/`, { width: 1440, height: 900 });
  errors = errs;
  await page.evaluate(() => window.__ready);
  await page.waitForSelector('[data-ue-screen] .lcui-root');
  fs.mkdirSync(SHOTS, { recursive: true });
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, `ui_editor_${n}.png`) });
  const center = (sel) => page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel);
  await page.waitForTimeout(300);
  await shot('default');
  // click the money pill in the frame selects it
  const money = await center('[data-ue-screen] [data-ui="money"]');
  await page.mouse.click(money.x, money.y);
  await page.waitForTimeout(100);
  const insp = await page.evaluate(() => document.querySelector('[data-ue-inspector] .ue-crumb').textContent);
  check('click in frame selects element', /Tiền/.test(insp), insp);
  // drag the CTA button (UIBTN: no global dispatch button) 60 px up -> layout anchor changes (one commit)
  const d = await center('[data-ue-screen] [data-ui="cta"]');
  const y0 = await page.evaluate(() => window.__level.view.layouts.portrait.hud.cta.anchor[1]);
  const n0 = await page.evaluate(() => window.__log.commits.length);
  await page.mouse.move(d.x, d.y);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(d.x, d.y - i * 10);
  await page.mouse.up();
  await page.waitForTimeout(150);
  const y1 = await page.evaluate(() => window.__level.view.layouts.portrait.hud.cta.anchor[1]);
  const n1 = await page.evaluate(() => window.__log.commits.length);
  check('drag moves the element (one undo step)', y1 < y0 - 0.03 && n1 === n0 + 1, `${y0} -> ${y1}, commits ${n1 - n0}`);
  // state switcher: each unlock state rendered by createUI
  for (const st of ['locked', 'poor', 'affordable', 'guided', 'unlocked']) {
    await page.click(`[data-ue-state="${st}"]`);
    await page.waitForTimeout(120);
    const has = await page.evaluate((s) => [...document.querySelectorAll('[data-ue-screen] [data-state]')]
      .some((e) => e.style.display !== 'none' && e.dataset.ui.startsWith('unlock') && e.dataset.state === s), st);
    check(`state switcher renders ${st}`, has);
    await shot('state_' + st);
  }
  // style edit through the inspector: select CTA, change font size
  await page.click('[data-ue-el="cta"]');
  await page.waitForTimeout(100);
  let edited = false;
  for (const inp of await page.$$('[data-ue-inspector] input[type=number]')) {
    const lab = await inp.evaluate((e) => (e.closest('.ue-row') ? e.closest('.ue-row').firstChild.textContent : ''));
    if (lab === 'Cỡ chữ') { await inp.fill('34'); await inp.press('Enter'); edited = true; break; }
  }
  await page.waitForTimeout(150);
  const ov = await page.evaluate(() => window.__level.ui && window.__level.ui.overridesBy && window.__level.ui.overridesBy.portrait);
  check('style edit writes level.ui.overridesBy.portrait', edited && ov && ov.components.cta.font.size === 34, JSON.stringify(ov));
  // checks list (portrait only: no landscape device)
  check('no landscape / wide device in the picker', await page.evaluate(() => ![...document.querySelectorAll('[data-ue-device] option')].some((o) => o.value === 'land' || o.value === 'wide')));
  const ck = await page.evaluate(() => document.querySelector('[data-ue-checks]').textContent);
  check('checks list renders', ck.length > 0, ck.slice(0, 120));
  // reset all (cta) removes its override
  await page.click('[data-ue-reset]');
  await page.waitForTimeout(100);
  const ov2 = await page.evaluate(() => window.__level.ui && window.__level.ui.overridesBy && window.__level.ui.overridesBy.portrait);
  check('reset element clears the override', !ov2 || !ov2.components || !ov2.components.cta, JSON.stringify(ov2));
  // save as theme -> saveTheme + applyTheme
  await page.click('[data-ue-save]');
  await page.fill('[data-ue-savename]', 'Theme thu');
  await page.click('[data-ue-saveok]');
  await page.waitForTimeout(200);
  const log = await page.evaluate(() => window.__log);
  check('save as theme saves and applies', log.saved.length === 1 && log.applied[0] === log.saved[0], JSON.stringify(log.saved.concat(log.applied)));
  // apply the built-in bold theme, end card preview on iPhone 14
  await page.selectOption('[data-ue-theme]', 'lumber_bold');
  await page.selectOption('[data-ue-device]', 'ip14');
  await page.click('[data-ue-scen="end"]');
  await page.waitForTimeout(250);
  const th = await page.evaluate(() => window.__level.ui.theme);
  check('apply theme sets level.ui.theme', th === 'lumber_bold', th);
  await shot('bold_end');
  // no horizontal overflow of the panel at 1280 / 1440 / 1920 wide (CTA selected: paired inputs in the inspector)
  await page.click('[data-ue-el="cta"]');
  for (const w of [1280, 1440, 1920]) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.waitForTimeout(250);
    const o = await page.evaluate(() => {
      const W = document.documentElement.clientWidth;
      const out = [...document.querySelectorAll('.ue *')].filter((e) => e.offsetParent && e.getBoundingClientRect().width > 0)
        .filter((e) => { const r = e.getBoundingClientRect(); return r.right > W + 0.5 || r.left < -0.5; })
        .filter((e) => !e.closest('.ue-stage')) // the scaled phone frame is clipped by design
        .map((e) => e.tagName + '.' + e.className + ':' + Math.round(e.getBoundingClientRect().right - W));
      return { W, scroll: document.documentElement.scrollWidth, out: out.slice(0, 5) };
    });
    check(`no horizontal overflow at ${w}px`, o.scroll <= o.W && o.out.length === 0, JSON.stringify(o));
    if (w === 1440) {
      await shot('1440');
      // inspector controls fully inside the right column (nothing clipped)
      const clip = await page.evaluate(() => { const col = document.querySelector('[data-ue-inspector]').getBoundingClientRect();
        return [...document.querySelectorAll('[data-ue-inspector] input,[data-ue-inspector] select,[data-ue-inspector] button')]
          .filter((e) => e.offsetParent).filter((e) => { const r = e.getBoundingClientRect(); return r.right > col.right + 0.5 || r.left < col.left - 0.5; }).length; });
      check('1440x900: inspector controls not clipped', clip === 0, String(clip));
    }
  }
} catch (e) { failed = e; } finally { await browser.close(); server.close(); }
check('zero console errors', errors.length === 0, JSON.stringify(errors.slice(0, 5)));
if (failed) { console.error(failed); process.exit(1); }
for (const c of checks) console.log((c.ok ? 'PASS ' : 'FAIL ') + c.name + (c.ok ? '' : ' ' + c.detail));
if (checks.some((c) => !c.ok)) process.exit(1);
console.log(`ui_editor_test ok (${checks.length} checks)`);
