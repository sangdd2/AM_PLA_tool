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
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, `endcard_split_${n}.png`) });
  const center = (sel) => page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel);
  const ROW = (sec, label) => `[data-ue-sec="${sec}"] .ue-row:has(> span:first-child:text-is("${label}"))`;
  const setNum = async (sec, label, v) => { const i = page.locator(ROW(sec, label) + ' input[type=number]').first(); await i.fill(String(v)); await i.press('Enter'); await page.waitForTimeout(80); };
  const pick = async (id) => { if (id.startsWith('endcard.') && !(await page.locator(`[data-ue-el="${id}"]`).count())) await page.click('[data-ue-el="endcard"]'); await page.click(`[data-ue-el="${id}"]`); await page.waitForTimeout(120); };
  const rotate = async () => { await page.click('[data-ue-rotate]'); await page.waitForTimeout(250); };
  const J = (v) => JSON.stringify(v ?? null);
  // both sides of the level's UI data: style overrides + layouts
  const side = (o) => page.evaluate((o) => { const l = window.__level; return { ov: l.ui?.overridesBy?.[o] ?? null, lay: l.view?.layouts?.[o] ?? null }; }, o);
  const shape = async () => ({ p: J(await side('portrait')), l: J(await side('landscape')) });
  const rowText = (sec, label) => page.locator(ROW(sec, label) + ' input[type=number]').first().inputValue();
  await page.waitForTimeout(300);
  await page.click('[data-ue-scen="end"]');
  await pick('endcard');
  const base = await shape();
  // 1) portrait edits (panel scale = layout, CTA font size = style)
  await setNum('layout', 'Tỉ lệ', 1.2);
  await pick('endcard.cta');
  await setNum('text', 'Cỡ chữ', 33);
  const P1 = await shape();
  const emp = (x) => { const o = JSON.parse(x); return J({ ov: o.ov && Object.keys(o.ov).length ? o.ov : null, sc: o.lay?.hud?.endcard?.scale ?? 1 }); };
  check('portrait edit changes portrait only', P1.p !== base.p && emp(P1.l) === emp(base.l));
  await shot('portrait_1');
  // 2) rotate: end card selected -> indicator says Ngang and edits go to landscape only
  await rotate();
  check('side indicator shows landscape for end card', await page.locator('[data-ue-side="landscape"] [data-ue-side-btn="landscape"].on').count() === 1);
  await pick('endcard');
  check('panel visibility row says landscape', await page.locator(ROW('layout', 'Hiện (ngang)')).count() === 1);
  const landScale0 = await rowText('layout', 'Tỉ lệ');
  check('landscape starts from default landscape layout (not portrait edit)', landScale0 === '1', landScale0);
  await setNum('layout', 'Tỉ lệ', 0.8);
  await pick('endcard.cta');
  const landFont0 = await rowText('text', 'Cỡ chữ');
  check('landscape CTA font starts from theme default, not portrait 33', landFont0 !== '33', landFont0);
  await setNum('text', 'Cỡ chữ', 41);
  const L1 = await shape();
  check('landscape edit: portrait overrides+layout byte-identical', L1.p === P1.p, '');
  check('landscape edit changed landscape overrides', J(JSON.parse(L1.l).ov).includes('41'));
  check('landscape edit changed landscape layout scale', JSON.parse(L1.l).lay.hud.endcard.scale === 0.8);
  // move a piece (offset style) and the panel position in landscape
  await setNum('layout', 'Lệch ngang', 25);
  await pick('endcard');
  await page.locator(ROW('layout', 'Neo X') + ' input[type=number]').first().fill('0.4'); await page.locator(ROW('layout', 'Neo X') + ' input[type=number]').first().press('Enter'); await page.waitForTimeout(100);
  const L2 = await shape();
  check('landscape position+offset keep portrait untouched', L2.p === P1.p);
  await shot('landscape_1');
  // 3) non-endcard in landscape preview: hint + edits go to portrait
  await pick('money');
  check('hint shown for non-endcard in landscape', await page.locator('[data-ue-landhint]').count() === 1);
  check('side indicator hidden for non-endcard', await page.locator('[data-ue-side]').count() === 0);
  const m0 = await shape();
  await setNum('layout', 'Tỉ lệ', 1.3);
  const m1 = await shape();
  check('non-endcard edit in landscape preview writes portrait only', m1.p !== m0.p && m1.l === m0.l);
  // 4) undo of the money edit leaves landscape alone; Discard (end card selected, landscape) clears landscape styles only
  await pick('endcard.cta');
  const before = await shape();
  await page.click('[data-ue-discard]');
  await page.waitForTimeout(150);
  const afterD = await shape();
  check('discard in landscape touches only landscape overrides', afterD.p === before.p && JSON.parse(afterD.l).ov && Object.keys(JSON.parse(afterD.l).ov).length === 0, afterD.l.slice(0, 120));
  check('discard keeps landscape layout', J(JSON.parse(afterD.l).lay) === J(JSON.parse(before.l).lay));
  await page.evaluate(() => window.__undo());
  await page.waitForTimeout(150);
  const afterU = await shape();
  check('undo restores landscape overrides, portrait untouched', afterU.l === before.l && afterU.p === before.p);
  // 5) reverse: edit portrait end card again, landscape must not change
  await rotate();
  await pick('endcard.cta');
  check('side indicator shows portrait', await page.locator('[data-ue-side-btn="portrait"].on').count() === 1);
  const R0 = await shape();
  await setNum('text', 'Cỡ chữ', 36);
  await pick('endcard');
  await setNum('layout', 'Tỉ lệ', 1.1);
  const R1 = await shape();
  check('portrait edit: landscape overrides+layout byte-identical', R1.l === R0.l && R1.p !== R0.p);
  // 6) runtime: same level data, 390x844 vs 844x390 -> different CTA style
  const rt = await page.evaluate(() => {
    const { createUI, overridesFor, mergeTheme, resolveTheme, previewFrames } = window.__rt;
    const lv = window.__level, base = resolveTheme(lv.ui.theme || 'lumber_classic');
    const mk = (o) => { const ov = overridesFor(lv.ui, o); return ov ? mergeTheme(base, ov) : base; };
    const out = {};
    for (const [k, w, h] of [['portrait', 390, 844], ['landscape', 844, 390]]) {
      const host = document.createElement('div');
      host.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${h}px;z-index:9`;
      document.body.appendChild(host);
      const ui = createUI({ root: host, theme: mk('portrait'), themeLandscape: mk('landscape'), layout: lv.view.layouts, orientation: 'portrait', safeArea: { top: 0, right: 0, bottom: 0, left: 0 } });
      for (const [s, ev, ctx] of previewFrames(lv, 'end', null, null, {})) ui.update(s, [], { ...ctx, instant: true });
      const tx = host.querySelector('[data-ui="endcard.cta"] .lcui-tx'), panel = host.querySelector('[data-ui="endcard"]').firstChild;
      out[k] = { fs: getComputedStyle(tx).fontSize, tr: panel.style.translate, dir: panel.style.flexDirection };
      window.__rtShot = window.__rtShot || {};
      ui.destroy(); host.remove();
    }
    return out;
  });
  check('runtime: 390x844 uses portrait CTA font (36px)', rt.portrait.fs === '36px', J(rt));
  check('runtime: 844x390 uses landscape CTA font (41px)', rt.landscape.fs === '41px', J(rt));
  check('runtime: landscape row layout vs portrait column', rt.landscape.dir === 'row' && rt.portrait.dir === 'column', J(rt));
  // reset element in portrait leaves landscape alone
  await page.click('[data-ue-reset]').catch(() => {});
  await page.waitForTimeout(150);
  check('reset in portrait leaves landscape untouched', (await shape()).l === R0.l);
  // 7) screenshots of the end card in both orientations at distinct edits (editor preview)
  await pick('endcard.cta'); await shot('editor_portrait');
  await rotate(); await shot('editor_landscape');
  await rotate();
} catch (e) { failed = e; } finally { await browser.close(); server.close(); }
check('zero console errors', errors.length === 0, JSON.stringify(errors.slice(0, 5)));
if (failed) { console.error(failed); process.exit(1); }
for (const c of checks) console.log((c.ok ? 'PASS ' : 'FAIL ') + c.name + (c.ok ? '' : ' ' + c.detail));
if (checks.some((c) => !c.ok)) process.exit(1);
console.log(`ui_endcard_split_test ok (${checks.length} checks)`);
