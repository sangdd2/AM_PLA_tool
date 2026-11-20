// @browser
// FXAUDIO (docs/FX.md): the "Hiệu ứng" dock panel. Presets / sliders / switches write level.fx through the store (one undo step,
// variant merge-patch), the live preview (the ad's runtime) picks the change up without a restart, "Xem thử" fires an effect,
// the Preview window resolves the same settings. Screenshot data/_shots/fx_panel.png. 0 console errors.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser, openPage } from '../browser.mjs';
import { buildStudio } from '../../build/build.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DIST = path.join(ROOT, 'dist/_test/ThoMocStudio.html');
if (!process.env.SHELL_NO_BUILD) await buildStudio({ fast: true, quiet: true, out: DIST });
let n = 0;
const ok = (c, m, info) => { if (!c) throw new Error(m + (info ? ' ' + JSON.stringify(info) : '')); n++; console.log('ok', m); };

const browser = await launchBrowser();
try {
  const { page, errors } = await openPage(browser, DIST, { width: 1600, height: 1000 });
  await page.waitForSelector('text=Tạo dự án', { timeout: 30000 });
  await page.locator('text=Tạo dự án').first().click({ force: true });
  await page.waitForFunction(() => window.__studio && window.__studio.level, null, { timeout: 60000 });
  await page.locator('.dk-tab[title="Hiệu ứng"] .dk-tt').first().click();
  await page.waitForSelector('[data-fx-panel]', { timeout: 20000 });
  await page.waitForFunction(() => window.__fxPanel && window.__fxPanel.fx, null, { timeout: 90000 });
  ok(await page.evaluate(() => window.__fxPanel.fx.settings.preset) === 'vui', 'preview starts with the default preset Vui nhộn');

  // preset -> level.fx + live preview, one undo step
  const h0 = await page.evaluate(() => window.__studio.history.length);
  await page.locator('[data-fx-preset="gon"]').click();
  await page.waitForTimeout(200);
  const a = await page.evaluate(() => ({ fx: window.__studio.level.fx, live: window.__fxPanel.fx.settings.preset, t: window.__fxPanel.playable.controls.t, steps: window.__studio.history.length }));
  ok(a.fx && a.fx.preset === 'gon' && a.live === 'gon', 'Tối giản reaches level.fx and the running preview', a);
  ok(a.steps - h0 === 1, 'one undo step', a);
  ok(a.t > 0.5, 'the preview sim was not restarted', a);

  // per-effect switch + slider + colour
  await page.evaluate(() => document.querySelector('[data-fx-on="celebration"]').click()); // styled switch: the input itself is hidden
  await page.waitForSelector('[data-fx-num="coinBurst.count"]'); // the Xu bay về ví card is open by default
  await page.locator('[data-fx-num="coinBurst.count"]').fill('20');
  await page.locator('[data-fx-num="coinBurst.count"]').press('Enter');
  await page.waitForTimeout(200);
  const b = await page.evaluate(() => ({ fx: window.__studio.level.fx, live: window.__fxPanel.fx.settings }));
  ok(b.fx.on.celebration === false && b.live.on.celebration === false, 'switch off Ăn mừng', b.fx);
  ok(b.fx.coinBurst.count === 20 && b.live.p.coinBurst.count === 20, 'Số xu = 20 live', b.fx);

  // try buttons fire effects in the preview (view only)
  await page.waitForFunction(() => (window.__fxPanel.playable.sim.snapshot().planes || []).length > 0, null, { timeout: 60000 });
  const fired = await page.evaluate(() => ['coins', 'unlock', 'takeoff', 'fuel', 'park'].map((k) => [k, window.__fxPanel.fire(k)]));
  ok(fired.every(([, v]) => v), 'Xem thử buttons fire', fired);
  await page.waitForTimeout(500);
  fs.mkdirSync(path.join(ROOT, 'data/_shots'), { recursive: true });
  await page.screenshot({ path: path.join(ROOT, 'data/_shots/fx_panel.png') });

  // variant: the override is a merge-patch of level.fx only
  const v = await page.evaluate(() => {
    const M = window.__studio;
    M.createVariant({ name: 'fxv' });
    return { variants: (M.project.variants || []).length, active: M.activeVariant };
  });
  ok(!!v.active, 'variant created', v);
  {
    await page.locator('[data-fx-preset="sang"]').click();
    await page.waitForTimeout(200);
    const pv = await page.evaluate(() => { const M = window.__studio; const vv = M.project.variants.find((x) => x.id === M.activeVariant); return { patch: vv.patch, base: M.project.base.fx }; });
    ok(pv.patch.fx && pv.patch.fx.preset === 'sang' && pv.base.preset === 'gon', 'variant stores a merge-patch, base unchanged', pv);
  }

  // undo restores
  await page.evaluate(() => { const M = window.__studio; M.setVariant && M.setVariant(null); for (let i = 0; i < 30 && M.level.fx; i++) M.undo(); });
  ok(await page.evaluate(() => window.__fxPanel.fx.settings.preset) === 'vui', 'undo back to the default reaches the preview');
  ok(errors.length === 0, 'no console errors', errors.slice(0, 5));
} finally {
  await browser.close();
}
console.log(`fx_panel_test ok (${n} checks)`);
