// @browser
// SHELL acceptance on the BUILT studio (file://): start page -> new project from template -> edit a gameplay value ->
// create variant -> change a value in the variant only -> base unchanged, variant diff shown -> undo/redo across
// workspaces -> reload restores project exactly -> export .lcproj.json -> import -> equal -> zero console errors.
//   node tools/lane.mjs -- node tools/tests/shell_flow_test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { launchBrowser, openShell, waitBoot, stepper } from './shell_util.mjs';

const { step, results } = stepper();
const browser = await launchBrowser();
let errors = [];
try {
  const opened = await openShell(browser);
  const { page } = opened;
  errors = opened.errors;
  const S = (fn, arg) => page.evaluate(fn, arg);
  const setNum = async (path, value) => {
    const loc = page.locator(`[data-workspace="gameplay"] input[type="number"][data-path="${path}"]`);
    await loc.scrollIntoViewIfNeeded();
    await loc.fill(String(value));
    await loc.press('Enter');
    await loc.blur();
    await page.waitForTimeout(150);
  };
  let base0;

  await step('start page with templates', async () => {
    assert.equal(await page.getAttribute('.root', 'data-screen'), 'start');
    const n = await page.locator('[data-template]').count();
    assert.ok(n === 1, `templates ${n}`); // one variant per Studio: thomoc_map1
    return { templates: n };
  });

  await step('new project from template', async () => {
    await page.locator('[data-template="thomoc_map1"]').click();
    await page.waitForFunction(() => document.querySelector('[data-workspace="scene"] canvas'), null, { timeout: 90000 });
    const info = await S(() => ({ schema: window.__studio.project.schema, template: window.__studio.project.template, variants: window.__studio.project.variants.length }));
    assert.equal(info.schema, 'lumbercity.project/2');
    assert.equal(info.template, 'thomoc_map1');
    return info;
  });

  await step('edit a gameplay value (base)', async () => {
    await page.evaluate(() => window.__studio.setWorkspace('gameplay'));
    base0 = await S(() => window.__studio.project.base.params.startingCash);
    await setNum('params.startingCash', 123);
    const v = await S(() => window.__studio.project.base.params.startingCash);
    assert.equal(v, 123);
    return { startingCash: `${base0} -> ${v}` };
  });

  let vid;
  await step('create variant', async () => {
    await page.evaluate(() => window.__studio.setWorkspace('variants'));
    await page.locator('[data-action="create-variant"]').click();
    vid = await S(() => window.__studio.activeVariant);
    assert.ok(vid);
    assert.equal(await page.getAttribute('[data-target]', 'data-target'), 'variant');
    return { variant: vid, count: await S(() => window.__studio.project.variants.length) };
  });

  await step('change a value in the variant only; base unchanged; diff shown', async () => {
    await page.evaluate(() => window.__studio.setWorkspace('gameplay'));
    await setNum('params.startingCash', 777);
    const st = await S((id) => ({ base: window.__studio.project.base.params.startingCash, patch: window.__studio.project.variants.find((v) => v.id === id).patch,
      resolved: window.__studio.level.params.startingCash }), vid);
    assert.equal(st.base, 123, 'base unchanged');
    assert.equal(st.resolved, 777);
    assert.deepEqual(st.patch, { params: { startingCash: 777 } });
    await page.evaluate(() => window.__studio.setWorkspace('variants'));
    await page.locator(`[data-vcard="${vid}"]`).click();
    const row = page.locator(`[data-diff="${vid}"] li[data-path="params.startingCash"]`);
    await row.waitFor({ timeout: 5000 });
    return { patch: st.patch, diffRow: (await row.innerText()).replace(/\s+/g, ' ') };
  });

  await step('undo/redo across workspaces', async () => {
    await page.evaluate(() => window.__studio.setWorkspace('timeline'));
    await page.keyboard.press('Control+z');
    const a = await S(() => window.__studio.level.params.startingCash);
    assert.equal(a, 123, 'undo restores the inherited base value');
    await page.evaluate(() => window.__studio.setWorkspace('publish'));
    await page.keyboard.press('Control+Shift+z');
    const b = await S(() => window.__studio.level.params.startingCash);
    assert.equal(b, 777);
    await page.evaluate(() => window.__studio.setWorkspace('scene'));
    await page.locator('.top button[aria-label="Hoàn tác"]').click();
    await page.locator('.top button[aria-label="Làm lại"]').click();
    const c = await S(() => window.__studio.level.params.startingCash);
    assert.equal(c, 777);
    return { undo: a, redo: b, buttons: c };
  });

  let snap;
  await step('reload restores project exactly', async () => {
    await page.waitForFunction(() => window.__studio.saveState === 'saved', null, { timeout: 15000 });
    snap = await S(() => JSON.stringify(window.__studio.project));
    await page.reload({ waitUntil: 'load' });
    await waitBoot(page);
    const after = await S(() => JSON.stringify(window.__studio.project));
    assert.deepEqual(JSON.parse(after), JSON.parse(snap));
    return { bytes: snap.length, variants: JSON.parse(after).variants.length };
  });

  let fileJson;
  await step('export project file', async () => {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.top .btn', { hasText: 'Lưu tệp' }).click()]);
    const p = await dl.path();
    fileJson = fs.readFileSync(p, 'utf8');
    assert.ok(/\.lcproj\.json$/.test(dl.suggestedFilename()));
    assert.deepEqual(JSON.parse(fileJson), JSON.parse(snap));
    return { file: dl.suggestedFilename(), bytes: fileJson.length };
  });

  await step('import project file -> equal', async () => {
    const before = JSON.parse(snap);
    await page.setInputFiles('#lcs-open-file', { name: 'project.lcproj.json', mimeType: 'application/json', buffer: Buffer.from(fileJson) });
    await page.waitForFunction((id) => window.__studio.project && window.__studio.project.id !== id, before.id, { timeout: 10000 });
    const now = await S(() => window.__studio.project);
    const pick = (p) => ({ name: p.name, template: p.template, base: p.base, variants: p.variants, themes: p.themes, meta: p.meta, activeVariant: p.activeVariant });
    assert.deepEqual(pick(now), pick(before));
    return { newId: now.id, equal: true };
  });

  await step('zero console errors', async () => {
    assert.deepEqual(errors, []);
    return { errors: 0 };
  });
} catch (e) {
  results.push(['run', 'FAIL']);
  console.error('FATAL', e.message);
} finally {
  await browser.close();
}
const failed = results.filter((r) => r[1] !== 'PASS').length;
console.log(`shell_flow: ${results.length - failed}/${results.length} passed`);
if (failed && errors.length) console.log(errors.join('\n'));
process.exit(failed ? 1 : 0);
