// @browser
// UI property inspector (UI owner, docs/UI.md §7-9). Two phases:
//  A) editor fixture (UIEditorPanel + in-memory store with coalescing undo history): edits through the real inspector
//     controls - CTA text / colour / radius / custom shadow / font, unlock button per-state background + label colour
//     (guided, poor), HUD money pill amount font size + child coin icon; reset one property, reset all, undo / redo;
//     checks react at once (overflow, touch < 44 px); child selection by click in the frame; layouts at 1280/1440/1920
//     (nothing clipped); phone frame portrait 390x844 shows the edits.
//  B) built studio (dist, SHELL store, IndexedDB): the same overrides on a VARIANT through the UI tab inspector, undo/redo
//     with the shell buttons, save -> reload -> reopen: overrides deep-equal; Studio Preview renders them; the variant is
//     exported with exportPlayable(project, {variantId}) (the Publish path) and the exported HTML in headless phone
//     viewports 390x844 / 844x390 shows the same computed styles as the editor preview (+ a pixel compare).
// Shots data/_shots/ui_inspector_*.png. Zero console errors.
//   node tools/lane.mjs -- node tools/tests/ui_inspector_test.mjs        (SHELL_NO_BUILD=1 reuses dist/)
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';
import sharp from 'sharp';
import { launchBrowser, openPage } from '../browser.mjs';
import { loadGameplay as __loadGp } from '../../src/games/loader.js';
await __loadGp('airport'); // ThoMoc: node-side exports read the registry

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const SHOTS = path.join(ROOT, 'data', '_shots');
fs.mkdirSync(SHOTS, { recursive: true });
const PHASE = process.argv.includes('--phase') ? process.argv[process.argv.indexOf('--phase') + 1] : 'AB';
const checks = [];
const check = (name, ok, detail = '') => { checks.push({ name, ok: !!ok, detail }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail && (!ok || process.env.VERBOSE) ? ' ' + String(detail).slice(0, 400) : '')); };
const deepEq = (a, b) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));
function sortKeys(v) { if (Array.isArray(v)) return v.map(sortKeys); if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])); return v; }

// ---- inspector helpers (page side) ------------------------------------------------------------------------------
// row(section, label) -> the .ue-row in [data-ue-sec=section] whose first span text is label
const ROW = (sec, label) => `[data-ue-sec="${sec}"] .ue-row:has(> span:first-child:text-is("${label}"))`;
async function setNum(page, sec, label, v) { const i = page.locator(ROW(sec, label) + ' input[type=number]').first(); await i.fill(String(v)); await i.press('Enter'); await page.waitForTimeout(60); }
async function setText(page, sec, label, v) { const i = page.locator(ROW(sec, label) + ' input[type=text]').first(); await i.fill(String(v)); await i.press('Enter'); await page.waitForTimeout(60); }
async function resetRow(page, sec, label) { await page.locator(ROW(sec, label) + ' [data-ue-reset-prop]').click(); await page.waitForTimeout(60); }
const sel = (page, id) => page.click(`[data-ue-el="${id}"], [data-ue-child="${id}"]`).then(() => page.waitForTimeout(120));
const OV = (page) => page.evaluate(() => { const u = window.__level.ui || {}; return JSON.parse(JSON.stringify((u.overridesBy && u.overridesBy.portrait) || u.overrides || {})); }); // the editor writes ui.overridesBy[orientation] (portrait/landscape independent)

// computed styles of the edited elements inside a root ('[data-ue-screen]' in the editor, 'body' in the ad)
const STYLE_PROBE = (rootSel) => {
  const q = (s) => document.querySelector(rootSel + ' ' + s);
  const cs = (n, props) => (n ? Object.fromEntries(props.map((p) => [p, getComputedStyle(n)[p]])) : null);
  const vis = (n) => n && n.offsetParent !== null;
  const unlock = [...document.querySelectorAll(rootSel + ' [data-ui^="unlock."][data-state="guided"]')].find(vis);
  const ecta = q('[data-ui="endcard.cta"] .lcui-body');
  return {
    endcta: ecta && vis(ecta) ? { body: cs(ecta, ['borderRadius', 'boxShadow', 'color', 'fontSize', 'fontWeight']), text: cs(ecta.querySelector('.lcui-tx'), ['fontFamily', 'color']), label: ecta.textContent } : null,
    money: q('[data-ui="money"]') && vis(q('[data-ui="money"]')) ? { amount: cs(q('[data-ui="money"] [data-part="amount"]'), ['fontSize', 'color', 'fontWeight']), coin: { src: (q('[data-ui="money"] [data-part="coin"]').getAttribute('src') || '').slice(-40), ...cs(q('[data-ui="money"] [data-part="coin"]'), ['width', 'height']) } } : null,
    guided: unlock ? { body: cs(unlock.querySelector('.lcui-body'), ['backgroundColor', 'borderRadius']), label: cs(unlock.querySelector('[data-part="label"]'), ['color', 'fontSize']) } : null,
  };
};

async function cropMean(png, rect, out) {
  const img = sharp(png).extract({ left: Math.max(0, Math.round(rect.x)), top: Math.max(0, Math.round(rect.y)), width: Math.max(2, Math.round(rect.w)), height: Math.max(2, Math.round(rect.h)) }).resize(48, 16, { fit: 'fill' }).removeAlpha();
  if (out) await img.clone().resize(Math.round(rect.w), Math.round(rect.h), { fit: 'fill' }).png().toFile(out);
  const { data } = await img.raw().toBuffer({ resolveWithObject: true });
  return data;
}
const meanDiff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };

const browser = await launchBrowser();
let failed = null;
const allErrors = [];
const editorStyles = {};
const editorShots = {};
let fixtureOverrides = null;
try {
  // =============================================== A) editor fixture ===============================================
  if (PHASE.includes('A')) {
    const bundle = (await esbuild.build({
      entryPoints: [path.join(HERE, 'fixtures', 'ui_editor_entry.jsx')], bundle: true, format: 'esm', write: false, absWorkingDir: ROOT,
      logLevel: 'silent', jsx: 'automatic', jsxImportSource: 'preact', loader: { '.json': 'json' },
    })).outputFiles[0].text;
    const CSS = fs.readFileSync(path.join(ROOT, 'src/app/app.css'), 'utf8');
    const HTML = `<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><style>${CSS}</style><div id="app"></div><script type="module" src="/b.js"></script>`;
    const server = http.createServer((req, res) => {
      if (req.url.startsWith('/b.js')) res.writeHead(200, { 'content-type': 'text/javascript' }).end(bundle);
      else res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(HTML);
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    try {
      const { page, errors } = await openPage(browser, `http://127.0.0.1:${server.address().port}/`, { width: 1440, height: 900 });
      allErrors.push(errors);
      await page.evaluate(() => window.__ready);
      await page.waitForSelector('[data-ue-screen] .lcui-root');
      await page.waitForTimeout(300);
      const shot = (n) => page.screenshot({ path: path.join(SHOTS, `ui_inspector_${n}.png`) });

      // --- CTA: text, colour, radius, shadow, font ----------------------------------------------------------------
      await page.click('[data-ue-el="cta"]');
      await page.waitForTimeout(120);
      const secs = await page.$$eval('[data-ue-sec]', (n) => n.map((x) => x.dataset.ueSec));
      check('CTA inspector has grouped sections', ['content', 'text', 'box', 'layout', 'anim'].every((s) => secs.includes(s)), secs.join(','));
      await page.click('[data-ue-str="cta"]');
      await page.fill('[data-ue-str="cta"]', 'Play free now');
      await page.press('[data-ue-str="cta"]', 'Enter');
      await setText(page, 'text', 'Màu chữ', '#fff6c2');
      await setNum(page, 'text', 'Cỡ chữ', 30);
      await setNum(page, 'box', 'Bo góc', 30);
      await page.selectOption(ROW('box', 'Đổ bóng') + ' select', 'custom');
      await page.waitForTimeout(80);
      for (const [k, v] of [['x', 0], ['y', 7], ['blur', 14]]) { const i = page.locator(`[data-ue-sh="${k}"]`); await i.fill(String(v)); await i.press('Enter'); await page.waitForTimeout(50); }
      await page.locator(ROW('box', 'Đổ bóng') + ' .ue-sub input[type=text]').fill('rgba(40,10,0,0.55)');
      await page.locator(ROW('box', 'Đổ bóng') + ' .ue-sub input[type=text]').press('Enter');
      await page.selectOption('[data-ue-font]', 'liberation_sans');
      await page.waitForTimeout(150);
      let ov = await OV(page);
      const c = ov.components && ov.components.cta;
      check('CTA edits -> level.ui.overrides.components.cta', c && c.font.color === '#fff6c2' && c.font.size === 30 && c.radius === 30 && c.shadow.y === 7 && c.shadow.blur === 14 && c.shadow.color === 'rgba(40,10,0,0.55)' && /LC Liberation Sans/.test(c.font.family), JSON.stringify(c));
      check('CTA text -> level.ui.strings.cta', await page.evaluate(() => window.__level.ui.strings.cta) === 'Play free now');
      const ctaCss = await page.evaluate(() => { const b = document.querySelector('[data-ue-screen] [data-ui="cta"] .lcui-body'); const s = getComputedStyle(b); return { r: s.borderRadius, sh: s.boxShadow, c: s.color, fs: s.fontSize, t: b.textContent, ff: getComputedStyle(b.querySelector('.lcui-tx')).fontFamily }; });
      check('CTA preview updates live', ctaCss.r === '30px' && /0px 7px 14px/.test(ctaCss.sh) && ctaCss.c === 'rgb(255, 246, 194)' && ctaCss.fs === '30px' && /Play free now/i.test(ctaCss.t) && /Liberation/.test(ctaCss.ff), JSON.stringify(ctaCss));
      await shot('sections');

      // --- reset ONE property (radius) ----------------------------------------------------------------------------------
      await resetRow(page, 'box', 'Bo góc');
      ov = await OV(page);
      check('reset one property (Bo góc) removes only that key', ov.components.cta.radius === undefined && ov.components.cta.font.size === 30, JSON.stringify(ov.components.cta));
      await setNum(page, 'box', 'Bo góc', 30);

      // --- checks react instantly: huge CTA text overflows; undo removes the issue -------------------------------------------
      const before = await page.evaluate(() => document.querySelectorAll('[data-ue-check="ui.overflow"]').length);
      await setNum(page, 'text', 'Cỡ chữ', 96);
      await page.waitForTimeout(150);
      const during = await page.evaluate(() => [...document.querySelectorAll('[data-ue-check]')].map((b) => b.dataset.ueCheck));
      check('checks react to an edit (CTA 96 px -> overflow)', during.includes('ui.overflow') && before === 0, JSON.stringify(during));
      await page.click('[data-ue-undo]');
      await page.waitForTimeout(150);
      // FINAL: read the same patch as OV() (the editor writes ui.overridesBy.portrait; ui.overrides is the legacy shared patch)
      const after = { n: await page.evaluate(() => document.querySelectorAll('[data-ue-check="ui.overflow"]').length), fs: (await OV(page)).components.cta.font.size };
      check('undo restores the previous value and the checks', after.n === 0 && after.fs === 30, JSON.stringify(after));
      await page.click('[data-ue-redo]');
      await page.waitForTimeout(120);
      const red = (await OV(page)).components.cta.font.size;
      check('redo re-applies it', red === 96, String(red));
      await page.click('[data-ue-undo]');
      await page.waitForTimeout(120);

      // --- dispatch: tiny fixed size -> touch target check; reset all ----------------------------------------------------------
      // UIBTN: the per-truck button (state 'Đi lấy hàng' = a real frame with a tappable truck) replaces the global dispatch
      await page.click('[data-ue-tstate="ready"]');
      await sel(page, 'truck');
      await page.click('[data-ue-seg="sizeMode:fixed"]');
      await setNum(page, 'layout', 'Rộng', 20);
      await setNum(page, 'layout', 'Cao', 12); // + the ~24 px label pill: element < 44 px high
      await page.waitForTimeout(150);
      const small = await page.evaluate(() => [...document.querySelectorAll('[data-ue-check]')].map((b) => b.dataset.ueCheck));
      check('checks react: fixed 20x12 truck pin -> touch target < 44 px', small.includes('ui.touch_small'), JSON.stringify(small));
      await page.click('[data-ue-reset]');
      await page.waitForTimeout(150);
      ov = await OV(page);
      const small2 = await page.evaluate(() => document.querySelectorAll('[data-ue-check="ui.touch_small"]').length);
      check('reset all (truck button) drops its overrides and the issue', !ov.components['button.truck'] && small2 === 0, JSON.stringify(Object.keys(ov.components || {})));
      await page.click('[data-ue-tstate="live"]');
      await page.waitForTimeout(120);

      // --- money pill: child amount font size, child coin icon ------------------------------------------------------------------
      await sel(page, 'money');
      const kids = await page.$$eval('[data-ue-child]', (n) => n.map((x) => x.dataset.ueChild));
      check('money pill lists its children', kids.includes('money/coin') && kids.includes('money/amount'), kids.join(','));
      // click inside the selected pill on the coin -> child selected
      const coinR = await page.evaluate(() => { const r = document.querySelector('[data-ue-screen] [data-ui="money"] [data-part="coin"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
      await page.mouse.click(coinR.x, coinR.y);
      await page.waitForTimeout(150);
      const crumb = await page.textContent('.ue-crumb');
      check('click on the coin inside the selected pill selects the child', /Tiền.*›.*Biểu tượng tiền/.test(crumb), crumb);
      await page.click(ROW('image', 'Ảnh') + ' [data-ue-img="icon_lumber"]');
      await setNum(page, 'image', 'Cỡ ảnh', 32);
      await page.waitForTimeout(120);
      await shot('child_selection');
      await sel(page, 'money/amount');
      await setNum(page, 'text', 'Cỡ chữ', 28);
      ov = await OV(page);
      const mp = ov.components['hud.money'] && ov.components['hud.money'].parts;
      check('money children -> parts.coin / parts.amount', mp && mp.coin.image === 'icon_lumber' && mp.coin.size === 32 && mp.amount.font.size === 28, JSON.stringify(mp));
      const mcss = await page.evaluate(() => ({ fs: getComputedStyle(document.querySelector('[data-ue-screen] [data-ui="money"] [data-part="amount"]')).fontSize, src: document.querySelector('[data-ue-screen] [data-ui="money"] [data-part="coin"]').getAttribute('src').length }));
      check('money preview: amount 28 px, coin replaced', mcss.fs === '28px' && mcss.src > 100, JSON.stringify(mcss));

      // --- unlock button per state ----------------------------------------------------------------------------------------------
      await page.click('[data-ue-state="guided"]');
      await page.waitForTimeout(150);
      const uid = await page.evaluate(() => { const e = [...document.querySelectorAll('[data-ue-screen] [data-ui^="unlock."][data-state="guided"]')].find((x) => x.offsetParent); return e && e.dataset.ui; });
      await sel(page, uid);
      const scope = await page.getAttribute('[data-ue-scope="state"]', 'class');
      check('picking a state scopes edits to it', /on/.test(scope || ''), scope);
      await page.click('[data-ue-seg="bg.type:color"]');
      await setText(page, 'box', 'Màu nền', '#2fd06a');
      await sel(page, uid + '/label');
      await setText(page, 'text', 'Màu chữ', '#0b3d12');
      await page.click('[data-ue-istate="poor"]');
      await page.waitForTimeout(120);
      await setText(page, 'text', 'Màu chữ', '#ff2d55');
      await sel(page, uid);
      await setText(page, 'box', 'Màu nền', 'rgba(255,240,240,0.95)');
      ov = await OV(page);
      const st = ov.components['button.unlock'].states;
      check('unlock per-state overrides (guided bg + label, poor bg + label)', st.guided.bg.color === '#2fd06a' && st.guided.parts.label.font.color === '#0b3d12' && st.poor.parts.label.font.color === '#ff2d55' && st.poor.bg.color === 'rgba(255,240,240,0.95)' && !ov.components['button.unlock'].bg, JSON.stringify(st));
      for (const s of ['locked', 'poor', 'affordable', 'guided', 'unlocked']) {
        await page.click(`[data-ue-istate="${s}"]`);
        await page.waitForTimeout(150);
        const r = await page.evaluate((s0) => { const e = [...document.querySelectorAll('[data-ue-screen] [data-ui^="unlock."]')].find((x) => x.offsetParent && x.dataset.state === s0); if (!e) return null; return { bg: getComputedStyle(e.querySelector('.lcui-body')).backgroundColor, c: getComputedStyle(e.querySelector('[data-part="label"]')).color }; }, s);
        if (s === 'guided') check('guided preview: green bg, dark label', r && r.bg === 'rgb(47, 208, 106)' && r.c === 'rgb(11, 61, 18)', JSON.stringify(r));
        if (s === 'poor') check('poor preview: its own bg + red label', r && r.bg === 'rgba(255, 240, 240, 0.95)' && r.c === 'rgb(255, 45, 85)', JSON.stringify(r));
        if (s === 'affordable') check('affordable keeps the theme look (edits were state-only)', r && r.bg === 'rgb(255, 255, 255)', JSON.stringify(r));
        if (s === 'locked') check('locked (khóa) keeps the theme look', r && r.bg !== 'rgba(255, 240, 240, 0.95)', JSON.stringify(r));
        await shot('state_' + s);
      }
      await page.click('[data-ue-istate="guided"]');
      await page.waitForTimeout(150);

      // --- phone frame: portrait 390x844 (Map4 UI is portrait only) ----------------------------------------------------------------
      for (const [dev, name] of [['ip14', 'portrait']]) {
        await page.selectOption('[data-ue-device]', dev);
        await page.waitForTimeout(250);
        const size = await page.evaluate(() => { const s = document.querySelector('[data-ue-screen]'); return [s.offsetWidth, s.offsetHeight]; });
        editorStyles[name] = await page.evaluate(STYLE_PROBE, '[data-ue-screen]');
        await shot(name);
        check(`${name} frame ${size.join('x')} shows the edits (money 28 px, guided green)`, editorStyles[name].money && editorStyles[name].money.amount.fontSize === '28px' && editorStyles[name].guided && editorStyles[name].guided.body.backgroundColor === 'rgb(47, 208, 106)', JSON.stringify(editorStyles[name]));
        // end card CTA (inherits the CTA edits)
        await page.click('[data-ue-scen="end"]');
        await page.waitForTimeout(250);
        editorStyles[name].endcta = (await page.evaluate(STYLE_PROBE, '[data-ue-screen]')).endcta;
        await shot(name + '_end');
        check(`${name} end card CTA shows the CTA edits`, editorStyles[name].endcta && editorStyles[name].endcta.body.borderRadius === '30px' && editorStyles[name].endcta.body.color === 'rgb(255, 246, 194)', JSON.stringify(editorStyles[name].endcta));
        await page.click('[data-ue-scen="play"]');
        await page.waitForTimeout(150);
      }
      await page.selectOption('[data-ue-device]', 'ip14');
      await page.waitForTimeout(200);
      // money pill crop for the pixel compare against the export
      const mr = await page.evaluate(() => { const r = document.querySelector('[data-ue-screen] [data-ui="money"] .lcui-body').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, text: document.querySelector('[data-ue-screen] [data-ui="money"] [data-part="amount"]').textContent.trim() }; });
      editorShots.money = { png: await page.screenshot(), rect: mr };

      // --- layout at 1280 / 1440 / 1920: nothing clipped, no horizontal overflow -------------------------------------------------
      await sel(page, 'cta');
      for (const w of [1280, 1440, 1920]) {
        await page.setViewportSize({ width: w, height: 900 });
        await page.waitForTimeout(250);
        const o = await page.evaluate(() => {
          const W = document.documentElement.clientWidth;
          const col = document.querySelector('[data-ue-inspector]').getBoundingClientRect();
          const clipped = [...document.querySelectorAll('[data-ue-inspector] *')].filter((e) => e.offsetParent && e.getBoundingClientRect().width > 0)
            .filter((e) => { const r = e.getBoundingClientRect(); const ctl = /^(INPUT|SELECT|BUTTON)$/.test(e.tagName); return r.right > col.right + 0.5 || r.left < col.left - 0.5 || (ctl && r.width < 8); }).map((e) => e.outerHTML.slice(0, 80));
          return { W, scroll: document.documentElement.scrollWidth, clipped: clipped.slice(0, 4), n: clipped.length };
        });
        check(`${w}px: no horizontal overflow, inspector controls not clipped`, o.scroll <= o.W && o.n === 0, JSON.stringify(o));
        await shot('w' + w);
      }
      fixtureOverrides = await OV(page);
      fs.writeFileSync(path.join(SHOTS, 'ui_inspector_overrides.json'), JSON.stringify(fixtureOverrides, null, 1));
    } finally { server.close(); }
  }
  // =============================================== B) built studio + export ========================================
  if (PHASE.includes('B')) {
    const { openShell, ensureProject, waitBoot } = await import('./shell_util.mjs');
    const { exportPlayable } = await import('../../src/export/index.js');
    const { nodeExportDefaults } = await import('../../build/playable_bundle.mjs');
    const { resolveVariant } = await import('../../src/shared/project.js');
    if (!fixtureOverrides && fs.existsSync(path.join(SHOTS, 'ui_inspector_overrides.json'))) fixtureOverrides = JSON.parse(fs.readFileSync(path.join(SHOTS, 'ui_inspector_overrides.json'), 'utf8'));
    const t0 = Date.now();
    const opened = await openShell(browser, { width: 1440, height: 900 });
    const { page } = opened;
    allErrors.push(opened.errors);
    console.log(`studio ready in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    await page.locator('[data-template="thomoc_map1"]').click();
    await ensureProject(page);
    const vid = await page.evaluate(() => window.__studio.createVariant({ name: 'UI inspector' }));
    await page.evaluate(() => window.__studio.setWorkspace('ui'));
    await page.waitForSelector('[data-ue-screen] .lcui-root', { timeout: 30000 });
    await page.waitForTimeout(400);
    const LV = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__studio.level.ui.overrides || {})));
    // the same edits as phase A, through the inspector of the UI tab (edit target = the variant)
    await page.click('[data-ue-el="cta"]');
    await page.waitForTimeout(150);
    await page.fill('[data-ue-str="cta"]', 'Play free now');
    await page.press('[data-ue-str="cta"]', 'Enter');
    await setText(page, 'text', 'Màu chữ', '#fff6c2');
    await setNum(page, 'text', 'Cỡ chữ', 30);
    await setNum(page, 'box', 'Bo góc', 30);
    await page.selectOption(ROW('box', 'Đổ bóng') + ' select', 'custom');
    await page.waitForTimeout(80);
    for (const [k, v] of [['x', 0], ['y', 7], ['blur', 14]]) { const i = page.locator(`[data-ue-sh="${k}"]`); await i.fill(String(v)); await i.press('Enter'); await page.waitForTimeout(50); }
    await page.locator(ROW('box', 'Đổ bóng') + ' .ue-sub input[type=text]').fill('rgba(40,10,0,0.55)');
    await page.locator(ROW('box', 'Đổ bóng') + ' .ue-sub input[type=text]').press('Enter');
    await page.selectOption('[data-ue-font]', 'liberation_sans');
    await sel(page, 'money');
    await sel(page, 'money/coin');
    await page.click(ROW('image', 'Ảnh') + ' [data-ue-img="icon_lumber"]');
    await setNum(page, 'image', 'Cỡ ảnh', 32);
    await sel(page, 'money/amount');
    await setNum(page, 'text', 'Cỡ chữ', 28);
    await page.click('[data-ue-state="guided"]');
    await page.waitForTimeout(200);
    const uid = await page.evaluate(() => { const e = [...document.querySelectorAll('[data-ue-screen] [data-ui^="unlock."][data-state="guided"]')].find((x) => x.offsetParent); return e && e.dataset.ui; });
    await sel(page, uid);
    await page.click('[data-ue-seg="bg.type:color"]');
    await setText(page, 'box', 'Màu nền', '#2fd06a');
    await sel(page, uid + '/label');
    await setText(page, 'text', 'Màu chữ', '#0b3d12');
    await page.click('[data-ue-istate="poor"]');
    await page.waitForTimeout(120);
    await setText(page, 'text', 'Màu chữ', '#ff2d55');
    await sel(page, uid);
    await setText(page, 'box', 'Màu nền', 'rgba(255,240,240,0.95)');
    await page.click('[data-ue-istate="guided"]');
    await page.waitForTimeout(200);
    const studioOv = await LV();
    const patchOv = await page.evaluate((id) => { const v = window.__studio.project.variants.find((x) => x.id === id); return v && v.patch && v.patch.ui && v.patch.ui.overrides; }, vid);
    const baseOv = await page.evaluate(() => window.__studio.project.base.ui && window.__studio.project.base.ui.overrides);
    check('studio: inspector edits land in the VARIANT (level.ui.overrides), base untouched', !!patchOv && (!baseOv || !Object.keys(baseOv).length), JSON.stringify(baseOv));
    check('studio overrides deep-equal the fixture run (same edits, same patch)', !fixtureOverrides || deepEq(studioOv, fixtureOverrides), JSON.stringify(studioOv).slice(0, 300));
    // undo / redo with the shell top bar (store history)
    const undoBtn = page.locator('.top button[aria-label="Hoàn tác"]');
    const redoBtn = page.locator('.top button[aria-label="Làm lại"]');
    await undoBtn.click();
    await page.waitForTimeout(150);
    const afterUndo = await LV();
    const undone = afterUndo.components['button.unlock'].states.poor.bg === undefined;
    await redoBtn.click();
    await page.waitForTimeout(150);
    const afterRedo = await LV();
    check('studio undo / redo (shell buttons) on an inspector edit', undone && deepEq(afterRedo, studioOv), JSON.stringify(afterUndo.components['button.unlock'].states.poor));
    await page.click('[data-ue-undo]');
    await page.waitForTimeout(150);
    const u2 = await LV();
    await page.click('[data-ue-redo]');
    await page.waitForTimeout(150);
    check('studio undo / redo (inspector buttons)', u2.components['button.unlock'].states.poor.bg === undefined && deepEq(await LV(), studioOv));
    // save -> reload -> reopen
    await page.waitForFunction(() => window.__studio.saveState === 'saved', null, { timeout: 20000 });
    const projBefore = await page.evaluate(() => JSON.parse(JSON.stringify(window.__studio.project)));
    await page.reload({ waitUntil: 'load' });
    await waitBoot(page);
    const projAfter = await page.evaluate(() => JSON.parse(JSON.stringify(window.__studio.project)));
    const ovAfter = await page.evaluate((id) => { window.__studio.setVariant(id); return JSON.parse(JSON.stringify(window.__studio.level.ui.overrides || {})); }, vid);
    check('save + reload + reopen: overrides deep-equal', deepEq(ovAfter, studioOv) && deepEq(projAfter.variants, projBefore.variants), JSON.stringify(ovAfter).slice(0, 200));
    await page.evaluate(() => window.__studio.setWorkspace('ui'));
    await page.waitForSelector('[data-ue-screen] .lcui-root', { timeout: 30000 });
    await page.click('[data-ue-state="guided"]');
    await page.waitForTimeout(300);
    const reopened = await page.evaluate(STYLE_PROBE, '[data-ue-screen]');
    check('reopened UI tab renders the edits (money 28 px, guided green)', reopened.money && reopened.money.amount.fontSize === '28px' && reopened.guided && reopened.guided.body.backgroundColor === 'rgb(47, 208, 106)', JSON.stringify(reopened));
    await page.screenshot({ path: path.join(SHOTS, 'ui_inspector_studio_reopened.png') });

    // Studio Preview (createPlayable, same createUI) at the guided moment and at the end card
    await page.evaluate(() => window.__studio.setWorkspace('preview'));
    await page.waitForFunction(() => window.__playtest && window.__playtest.ui && window.__preview, null, { timeout: 60000 });
    // (the preview may recreate its playable: tag the current createUI root on every poll)
    const tagPv = () => page.evaluate(() => { document.querySelectorAll('[data-probe]').forEach((e) => e.removeAttribute('data-probe')); window.__playtest.ui.root.setAttribute('data-probe', 'pv'); });
    await page.waitForFunction(() => { const r = window.__playtest.ui.root; return [...r.querySelectorAll('[data-ui^="unlock."][data-state="guided"]')].some((e) => e.offsetParent); }, null, { timeout: 60000 });
    await tagPv();
    const pv = await page.evaluate(STYLE_PROBE, '[data-probe="pv"]');
    await page.screenshot({ path: path.join(SHOTS, 'ui_inspector_studio_preview.png') });
    await page.evaluate(() => { const g = window.__playtest; g.fastForward(Math.max(0, 1200 - (g.controls ? g.controls.t : 0))); if (g.controls) g.controls.resume(); });
    await page.waitForFunction(() => { const e = window.__playtest.ui.root.querySelector('[data-ui="endcard.cta"] .lcui-body'); return e && e.offsetParent; }, null, { timeout: 60000 });
    await page.waitForTimeout(700);
    await tagPv();
    pv.endcta = (await page.evaluate(STYLE_PROBE, '[data-probe="pv"]')).endcta;
    const ref = editorStyles.portrait || reopened;
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    check('Studio Preview computed styles == editor preview (money, guided unlock, end card CTA)', same(pv.money, ref.money) && same(pv.guided, ref.guided) && same(pv.endcta && pv.endcta.body, ref.endcta && ref.endcta.body), JSON.stringify({ pv, ref }).slice(0, 600));
    const project = projAfter;
    // 'Lưu thành theme' then 'Áp dụng theme': overrides fold into a project theme; Studio Preview renders it the same
    await page.evaluate(() => window.__studio.setWorkspace('ui'));
    await page.waitForSelector('[data-ue-save]');
    await page.click('[data-ue-save]');
    await page.fill('[data-ue-savename]', 'Kiểm tra UI');
    await page.click('[data-ue-saveok]');
    await page.waitForTimeout(400);
    const th = await page.evaluate(() => ({ id: window.__studio.level.ui.theme, ov: window.__studio.level.ui.overrides, saved: Object.keys(window.__studio.project.themes || {}) }));
    await page.evaluate(() => window.__studio.setWorkspace('preview'));
    await page.waitForTimeout(300);
    await page.evaluate(() => { const g = window.__playtest; if (g.controls) g.controls.restart(); else g.restart(); });
    await page.waitForFunction(() => { const r = window.__playtest.ui.root; return [...r.querySelectorAll('[data-ui^="unlock."][data-state="guided"]')].some((e) => e.offsetParent); }, null, { timeout: 60000 });
    await tagPv();
    const pvTheme = await page.evaluate(STYLE_PROBE, '[data-probe="pv"]');
    check('save as theme + apply: overrides cleared, Studio Preview renders the saved project theme identically', th.saved.includes(th.id) && (!th.ov || !Object.keys(th.ov).length) && same(pvTheme.money, pv.money) && same(pvTheme.guided, pv.guided), JSON.stringify({ th, money: pvTheme.money, guided: pvTheme.guided }).slice(0, 400));
    await opened.context.close();

    // export the variant with the Publish path and render it in phone viewports
    const defaults = nodeExportDefaults();
    const out = exportPlayable(project, { ...defaults, variantId: vid });
    const base = exportPlayable(project, { ...defaults, variantId: null });
    const rep = out.report;
    check('export ships the override sprite and font only for the variant', rep.uiImages.added.includes('icon_lumber') && (rep.uiFonts || []).includes('liberation_sans') && !(base.report.uiFonts || []).length && !base.report.uiImages.added.includes('icon_lumber'), JSON.stringify({ added: rep.uiImages.added, fonts: rep.uiFonts, baseFonts: base.report.uiFonts }));
    console.log(`export bytes: variant ${out.bytes}, base ${base.bytes} (+${out.bytes - base.bytes} for the used sprite + font)`);
    const resolved = resolveVariant(project, vid);
    check('exported level carries the overrides deep-equal', deepEq(resolved.ui.overrides, studioOv));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-uiinsp-'));
    const file = path.join(dir, 'variant.html');
    fs.writeFileSync(file, out.html);
    for (const [w, h, name] of [[390, 844, 'portrait']]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
      const pg = await ctx.newPage();
      const errs = [];
      pg.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
      pg.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
      allErrors.push(errs);
      await pg.goto(pathToFileURL(file).href, { waitUntil: 'load' });
      await pg.waitForFunction(() => window.__PLAYABLE__ && ['ready', 'running'].includes(window.__PLAYABLE__.state), null, { timeout: 60000 });
      await pg.touchscreen.tap(w / 2, h / 2);
      await pg.waitForFunction(() => window.__PLAYABLE__.state === 'running');
      await pg.evaluate(() => window.__PLAYABLE__.game.controls.setSpeed(2));
      await pg.waitForFunction(() => [...document.querySelectorAll('[data-ui^="unlock."][data-state="guided"]')].some((e) => e.offsetParent), null, { timeout: 60000 });
      await pg.waitForTimeout(400);
      const ex = await pg.evaluate(STYLE_PROBE, 'body');
      const png = await pg.screenshot({ path: path.join(SHOTS, `ui_inspector_export_${name}.png`) });
      const exRect = await pg.evaluate(() => { const r = document.querySelector('[data-ui="money"] .lcui-body').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
      await pg.evaluate(() => { const g = window.__PLAYABLE__.game; g.fastForward(Math.max(0, 1200 - g.controls.t)); });
      await pg.waitForFunction(() => { const e = document.querySelector('[data-ui="endcard.cta"] .lcui-body'); return e && e.offsetParent; }, null, { timeout: 60000 });
      await pg.waitForTimeout(800);
      ex.endcta = (await pg.evaluate(STYLE_PROBE, 'body')).endcta;
      const fontOk = await pg.evaluate(() => document.fonts.load('900 20px "LC Liberation Sans"').then((l) => l.length > 0 && document.fonts.check('900 20px "LC Liberation Sans"')));
      await pg.screenshot({ path: path.join(SHOTS, `ui_inspector_export_${name}_end.png`) });
      const ed = editorStyles[name] || reopened;
      const diffs = [];
      const cmp = (k, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) diffs.push({ k, editor: a, ad: b }); };
      cmp('money', ed.money, ex.money);
      cmp('guided', ed.guided, ex.guided);
      cmp('endcta.body', ed.endcta && ed.endcta.body, ex.endcta && ex.endcta.body);
      cmp('endcta.text', ed.endcta && ed.endcta.text, ex.endcta && ex.endcta.text);
      check(`exported ad ${w}x${h}: computed styles == editor preview (${['money', 'guided', 'endcta.body', 'endcta.text'].length} element groups)`, diffs.length === 0 && !!ex.money && !!ex.guided && !!ex.endcta, JSON.stringify(diffs).slice(0, 600));
      check(`exported ad ${w}x${h}: optional font loaded`, fontOk === true, String(fontOk));
      if (editorShots.money && name === 'portrait') {
        // FINAL (round 4): measure RENDERING only. The editor frame is a bot-run frame (its wallet shows e.g. "10"); the ad
        // above is at its first guided unlock (wallet "0"), so the amount glyphs and the pill width differed (52/255 vs a
        // 28 limit). Reload the ad, stop it at the same guided moment (paused clock), and render one frame whose snapshot
        // wallet value is the editor's (view-only override of cash / cashDisplay), then crop the pill.
        await pg.goto(pathToFileURL(file).href, { waitUntil: 'load' });
        await pg.waitForFunction(() => window.__PLAYABLE__ && ['ready', 'running'].includes(window.__PLAYABLE__.state), null, { timeout: 60000 });
        await pg.touchscreen.tap(w / 2, h / 2);
        await pg.waitForFunction(() => window.__PLAYABLE__.state === 'running');
        await pg.evaluate(() => window.__PLAYABLE__.game.controls.setSpeed(2));
        await pg.waitForFunction(() => [...document.querySelectorAll('[data-ui^="unlock."][data-state="guided"]')].some((e) => e.offsetParent), null, { timeout: 60000 });
        const same = await pg.evaluate((want) => {
          const g = window.__PLAYABLE__.game, c = g.controls, sim = g.game.sim;
          c.pause();
          const v = Number(want);
          const snap0 = sim.snapshot.bind(sim);
          sim.snapshot = () => { const s = snap0(); s.cash = v; s.cashDisplay = v; return s; };
          c.step(0.02);
          return { text: (document.querySelector('[data-ui="money"] [data-part="amount"]') || {}).textContent?.trim(), t: +sim.t.toFixed(2) };
        }, editorShots.money.rect.text);
        check('ad money pill shows the editor frame amount', same.text === editorShots.money.rect.text, JSON.stringify({ editor: editorShots.money.rect.text, ad: same }));
        await pg.waitForTimeout(1500); // the wallet "bump" (CSS pop when the shown cash rises) runs on the wall clock: let it end
        const png2 = await pg.screenshot();
        const exRect2 = await pg.evaluate(() => { const r = document.querySelector('[data-ui="money"] .lcui-body').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
        const a = await cropMean(editorShots.money.png, editorShots.money.rect, path.join(SHOTS, 'ui_inspector_cmp_editor_money.png'));
        const b = await cropMean(png2, exRect2, path.join(SHOTS, 'ui_inspector_cmp_export_money.png'));
        console.log(`money pill: editor "${editorShots.money.rect.text}" vs ad "${same.text}" at sim ${same.t} s`);
        const d = meanDiff(a, b);
        console.log(`money pill pixel compare (48x16 mean abs diff / 255): ${d.toFixed(1)}; sizes editor ${editorShots.money.rect.w.toFixed(1)}x${editorShots.money.rect.h.toFixed(1)} (zoomed frame), ad ${exRect.w.toFixed(1)}x${exRect.h.toFixed(1)}`);
        check('money pill screenshot: editor vs exported ad (mean abs diff < 28/255)', d < 28, d.toFixed(1));
      }
      await ctx.close();
    }
  }
} catch (e) { failed = e; }
await browser.close();
const errs = allErrors.flat();
check('zero console errors', errs.length === 0, JSON.stringify(errs.slice(0, 5)));
if (failed) { console.error(failed); process.exit(1); }
const bad = checks.filter((c) => !c.ok);
if (bad.length) { console.error(bad.length + ' check(s) failed'); process.exit(1); }
console.log(`ui_inspector_test ok (${checks.length} checks)`);
