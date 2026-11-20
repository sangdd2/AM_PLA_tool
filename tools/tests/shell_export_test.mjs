// @browser
// SHELL Publish path exports the PROJECT (not a resolved level): a variant with its own project theme (copy of lumber_bold)
// and a changed CTA text, exported through the Publish UI (per-variant buttons), ships that theme + text; the base export
// keeps lumber_classic and differs. Also checks the preview iframe shows the same export. Writes data/_shots/shell_publish_variants.png.
//   node tools/lane.mjs -- node tools/tests/shell_export_test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { decodeContainer } from '../../src/export/container.js';
import { launchBrowser, openShell, ensureProject, stepper, SHOTS, ROOT } from './shell_util.mjs';
import { loadGameplay as __loadGp } from '../../src/games/loader.js';
await __loadGp('airport'); // ThoMoc: node-side exports read the registry

const bold = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/themes/lumber_bold.json'), 'utf8'));
const CTA = 'Tải ngay – BOLD test';
const chunk = (html, k) => {
  const m = html.match(new RegExp(`<script id="lc-z-${k}" type="application/octet-stream">([^<]*)</script>`));
  return m ? decodeContainer(m[1]).json : null;
};
const { step, results } = stepper();
const browser = await launchBrowser();
let errors = [];
try {
  const opened = await openShell(browser);
  const { page } = opened;
  errors = opened.errors;
  await page.locator('[data-template="thomoc_map1"]').click();
  await ensureProject(page);
  let vid;
  await step('variant with project theme + CTA text (UI path)', async () => {
    vid = await page.evaluate((theme) => {
      const M = window.__studio;
      const id = M.createVariant({ name: 'Bold' });
      M.commitProject('theme.add', (p) => { p.themes.shell_bold = { ...theme, id: 'shell_bold', name: 'Shell Bold' }; });
      M.commit('ui.theme', (l) => { l.ui = { ...(l.ui || {}), theme: 'shell_bold' }; });
      M.setWorkspace('publish');
      return id;
    }, bold);
    // FINAL: EDITOR moved the Publish CTA field into its end-card section (src/app/endcard.jsx, writes config.ad.ctaText too)
    const cta = page.locator('[data-workspace="publish"] input[data-ec="ctaText"]');
    await cta.fill(CTA);
    await cta.press('Enter');
    await cta.blur();
    const st = await page.evaluate((id) => ({ patch: window.__studio.project.variants.find((v) => v.id === id).patch, base: window.__studio.project.base.config.ad.ctaText }), vid);
    assert.equal(st.patch.config.ad.ctaText, CTA);
    assert.equal(st.patch.ui.theme, 'shell_bold');
    assert.notEqual(st.base, CTA);
    return { patch: st.patch };
  });

  const exp = {};
  await step('export base and variant through the per-variant buttons', async () => {
    await page.locator('[data-pick="base"]').click(); // variant already picked (active), add base
    await page.waitForSelector(`[data-export-one="${vid}"]`);
    await page.waitForFunction((id) => /MB/.test((document.querySelector(`[data-est-variant="${id}"]`) || {}).textContent || ''), vid, { timeout: 60000 });
    for (const id of ['base', vid]) {
      const [dl] = await Promise.all([page.waitForEvent('download'), page.locator(`[data-export-one="${id}"]`).click()]);
      exp[id] = { file: dl.suggestedFilename(), html: fs.readFileSync(await dl.path(), 'utf8') };
    }
    assert.notEqual(exp.base.html, exp[vid].html, 'variant export equals base export');
    return { base: `${exp.base.file} ${exp.base.html.length}`, variant: `${exp[vid].file} ${exp[vid].html.length}` };
  });

  await step('variant export ships its theme and CTA; base does not', async () => {
    const lv = chunk(exp[vid].html, 'level');
    const meta = chunk(exp[vid].html, 'meta');
    const lb = chunk(exp.base.html, 'level');
    const mb = chunk(exp.base.html, 'meta');
    assert.equal(lv.ui.theme, 'shell_bold');
    assert.equal(lv.config.ad.ctaText, CTA);
    assert.ok(JSON.stringify(meta).includes('"shell_bold"'), 'project theme missing from the variant export');
    assert.notEqual(lb.config.ad.ctaText, CTA);
    assert.ok(!JSON.stringify(mb).includes('shell_bold'), 'base export carries the variant theme');
    return { variantTheme: lv.ui.theme, baseTheme: (lb.ui && lb.ui.theme) || 'lumber_classic', cta: lv.config.ad.ctaText };
  });

  await step('preview iframe shows the same export; screenshot', async () => {
    await page.locator('[data-action="export"]').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(SHOTS, 'shell_publish_variants.png') });
    await page.locator(`[data-view="${vid}"]`).click();
    const src = await page.locator('.pub-view iframe').getAttribute('srcdoc');
    assert.equal(src, exp[vid].html, 'iframe html differs from the downloaded export');
    await page.waitForTimeout(2500);
    await page.screenshot({ path: path.join(SHOTS, 'shell_publish_preview.png') });
    await page.keyboard.press('Escape');
    return { same: true };
  });

  await step('zero console errors', async () => { assert.deepEqual(errors, []); return { errors: 0 }; });
} catch (e) {
  results.push(['run', 'FAIL']);
  console.error('FATAL', e.message);
} finally {
  await browser.close();
}
const failed = results.filter((r) => r[1] !== 'PASS').length;
console.log(`shell_export: ${results.length - failed}/${results.length} passed`);
if (failed && errors.length) console.log(errors.join('\n'));
process.exit(failed ? 1 : 0);
