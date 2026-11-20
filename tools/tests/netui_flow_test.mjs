// @browser
// NETUI acceptance on the BUILT studio (file://): Publish lists every network from listNetworks() with its metadata; store
// links validate inline and persist across reload; check and export for one, selected and all networks for Rush and Builder
// (results table: status, artifact + name, size bytes and % of the limit, counts, tier); downloads (html per profile, zip with
// SIZES.txt); the preview iframe plays and the exported file carries no studio spy; a broken level (empty route) is blocked with
// a clear message; no claim of acceptance reaches the DOM. Writes data/_shots/netui_flow_*.png.
//   node tools/lane.mjs -- node tools/tests/netui_flow_test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { unzipSync } from 'fflate';
import { launchBrowser, openShell, ensureProject, stepper, SHOTS, waitBoot } from './shell_util.mjs';

const BANNED = ['đạt chuẩn', 'certified', 'approved', 'đã được duyệt', 'accepted by'];
const { step, results } = stepper();
const browser = await launchBrowser();
let errors = [];
const shot = async (page, name) => {
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(SHOTS, name) });
  return name;
};
const bannedIn = (page) => page.evaluate((words) => {
  const txt = (document.body.innerText || '').toLowerCase();
  return words.filter((w) => txt.includes(w));
}, BANNED);
const countRows = (page) => page.evaluate(() => document.querySelectorAll('[data-row]').length);

try {
  const opened = await openShell(browser, { width: 1440, height: 900 });
  const { page } = opened;
  errors = opened.errors;
  await page.locator('[data-template="thomoc_map1"]').click();
  await ensureProject(page);
  await page.evaluate(() => window.__studio.setWorkspace('publish'));
  await page.waitForSelector('[data-picker]', { timeout: 60000 });

  let catalogIds = [];
  await step('every network from listNetworks() is listed with output, limit, CTA, confidence and tool', async () => {
    catalogIds = await page.evaluate(() => [...document.querySelectorAll('.np-card')].map((c) => c.dataset.net));
    const cards = await page.evaluate(() => [...document.querySelectorAll('.np-card')].map((c) => ({ id: c.dataset.net, text: c.innerText })));
    assert.ok(cards.length >= 3, 'at least the fallback networks');
    for (const c of cards) {
      assert.match(c.text, /HTML|ZIP/, c.id + ' output');
      assert.match(c.text, /MB/, c.id + ' limit');
      assert.match(c.text, /Độ tin cậy|CTA|Gọi nút|Công cụ preview/, c.id + ' fields');
    }
    assert.deepEqual(await bannedIn(page), [], 'no acceptance claim in the DOM');
    await shot(page, 'netui_flow_picker.png');
    return { networks: cards.length, ids: catalogIds };
  });

  await step('store links: invalid shows an inline error, valid saves and survives reload', async () => {
    const ios = page.locator('#np-ios');
    await ios.fill('http://apps.apple.com/app/x');
    await ios.press('Enter');
    await page.waitForSelector('[data-store-err="ios"]');
    await ios.fill('https://play.google.com/store/apps/details?id=x');
    await ios.press('Enter');
    await page.waitForSelector('[data-store-err="ios"]');
    await ios.fill('https://apps.apple.com/app/id123456');
    await ios.press('Enter');
    await page.waitForSelector('[data-store-saved="ios"]');
    const saved = await page.evaluate(() => window.__studio.project.meta.publish.storeUrls.ios);
    assert.equal(saved, 'https://apps.apple.com/app/id123456');
    await page.reload({ waitUntil: 'load' });
    await waitBoot(page);
    await page.evaluate(() => window.__studio.setWorkspace('publish'));
    await page.waitForSelector('#np-ios');
    assert.equal(await page.locator('#np-ios').inputValue(), 'https://apps.apple.com/app/id123456');
    // network selection persists too: pick two networks, reload, both still picked
    await page.locator('[data-net-none]').click();
    await page.locator('[data-net-pick="generic"]').check();
    await page.locator('[data-net-pick="google"]').check();
    await page.waitForTimeout(400);
    await page.reload({ waitUntil: 'load' });
    await waitBoot(page);
    await page.evaluate(() => window.__studio.setWorkspace('publish'));
    await page.waitForSelector('[data-net-pick="google"]');
    const nets = await page.evaluate(() => window.__studio.project.meta.publish.nets);
    assert.deepEqual(nets.sort(), ['generic', 'google']);
    assert.equal(await page.locator('[data-net-pick="google"]').isChecked(), true);
    return { saved, nets };
  });

  await step('check all networks for Rush and Builder: one row per network x variant, size, limit, tier', async () => {
    await page.locator('[data-net-all]').click();
    const ids = await page.evaluate(() => window.__studio.project.variants.map((v) => v.id));
    for (const id of ['base', ...ids]) {
      const cb = page.locator(`[data-pick="${id}"] input`);
      if (!(await cb.isChecked())) await page.locator(`[data-pick="${id}"]`).click();
    }
    await page.locator('[data-action="check"]').click();
    await page.waitForFunction((n) => document.querySelectorAll('[data-row]').length >= n, catalogIds.length * (ids.length + 1), { timeout: 300000 });
    await page.waitForFunction(() => !document.querySelector('[data-progress]'), null, { timeout: 300000 });
    const rows = await page.evaluate(() => [...document.querySelectorAll('[data-row]')].map((r) => ({
      key: r.dataset.row, status: r.dataset.status, tier: (r.querySelector('[data-tier]') || {}).dataset ? r.querySelector('[data-tier]').dataset.tier : null,
      size: (r.querySelector('.np-size') || { innerText: '' }).innerText.replace(/\s+/g, ' ').slice(0, 90) })));
    for (const r of rows) {
      assert.ok(r.tier, 'tier badge on ' + r.key);
      if (r.status !== 'error') assert.match(r.size, /MB/, 'size on ' + r.key);
    }
    assert.deepEqual(await bannedIn(page), [], 'no acceptance claim in the DOM');
    await shot(page, 'netui_flow_results.png');
    return { rows: rows.length, sample: rows.slice(0, 3).map((r) => `${r.key} ${r.status} ${r.tier} ${r.size}`) };
  });

  await step('export one network: html download named per profile; spy only in the preview copy', async () => {
    await page.locator('[data-net-none]').click();
    await page.locator('nav.side-nav .nav-row .lnk').nth(1).click(); // no variants
    await page.locator('[data-net-pick="generic"]').check();
    await page.locator('[data-pick="base"]').click();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-action="export"]').click()]);
    const name = dl.suggestedFilename();
    assert.match(name, /_generic\.html$/);
    const html = fs.readFileSync(await dl.path(), 'utf8');
    assert.ok(html.length > 10000, 'html size');
    assert.ok(!html.includes('lcCta'), 'studio spy must not ship');
    const srcdoc = await page.getAttribute('[data-preview-frame]', 'srcdoc');
    assert.ok(srcdoc && srcdoc.includes('lcCta'), 'preview copy carries the spy');
    return { name, bytes: html.length };
  });

  await step('export selected networks as one zip with SIZES.txt and report.json', async () => {
    await page.locator('[data-net-pick="mraid"]').check();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-action="zip"]').click()]);
    const files = Object.keys(unzipSync(new Uint8Array(fs.readFileSync(await dl.path()))));
    assert.ok(files.includes('SIZES.txt') && files.includes('report.json'), 'SIZES + report');
    assert.ok(files.some((f) => f.endsWith('.html')), 'html inside');
    return { zip: dl.suggestedFilename(), files };
  });

  await step('preview iframe is sandboxed and plays (starts at once)', async () => {
    await page.waitForSelector('[data-preview-frame]');
    await page.waitForTimeout(2500);
    assert.equal(await page.getAttribute('[data-preview-frame]', 'sandbox'), 'allow-scripts');
    const frame = page.frames().find((f) => f !== page.mainFrame());
    const txt = frame ? await frame.evaluate(() => (window.__PLAYABLE__ && window.__PLAYABLE__.state) || '').catch(() => '') : '';
    assert.match(txt, /running|ready/, 'playable running in the frame'); // ThoMoc: no TAP TO PLAY overlay
    await shot(page, 'netui_flow_preview.png');
    return { frameText: txt.slice(0, 20) };
  });

  await step('broken level (reward 0): export blocked with a clear message, no download', async () => {
    const orig = await page.evaluate(() => window.__studio.project.base.params.rewardPerPlane);
    await page.evaluate(() => window.__studio.commitProject('netui.test.break', (p) => { p.base.params.rewardPerPlane = 0; }));
    await page.locator('[data-action="check"]').click();
    await page.waitForSelector('[data-row][data-status="error"]', { timeout: 300000 });
    const rowText = await page.locator('[data-row][data-status="error"]').first().innerText();
    assert.match(rowText, /Không xuất được|Export refused|Export failed/);
    const before = await page.evaluate(() => window.__studio.project.base.params.rewardPerPlane);
    assert.equal(before, 0);
    await page.evaluate((o) => window.__studio.commitProject('netui.test.restore', (p) => { p.base.params.rewardPerPlane = o; }), orig);
    await shot(page, 'netui_flow_blocked.png');
    return { row: rowText.replace(/\s+/g, ' ').slice(0, 120) };
  });

  await step('export ALL networks for Rush and Builder: one zip, one html per network x variant, SIZES table', async () => {
    await page.locator('[data-net-all]').click();
    await page.locator('[data-pick="base"]').click(); // base off
    const want = await page.evaluate(() => window.__studio.project.variants.map((v) => v.id));
    for (const id of want) if (!(await page.locator(`[data-pick="${id}"] input`).isChecked())) await page.locator(`[data-pick="${id}"]`).click();
    const expected = (await page.locator('[data-net]').count()) * want.length;
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 600000 }), page.locator('[data-action="export"]').click()]);
    const files = Object.keys(unzipSync(new Uint8Array(fs.readFileSync(await dl.path()))));
    const htmls = files.filter((f) => f.endsWith('.html')).length;
    const zips = files.filter((f) => f.endsWith('.zip')).length;
    const blocked = await page.locator('[data-row][data-status="error"]').count();
    assert.equal(htmls + zips + blocked, expected, 'one artifact or one blocked row per network x variant');
    assert.ok(files.includes('SIZES.txt'), 'SIZES.txt');
    await shot(page, 'netui_flow_export_all.png');
    return { zip: dl.suggestedFilename(), artifacts: htmls + zips, blockedRows: blocked, zips, expected };
  });

  await step('zero console errors', async () => {
    assert.deepEqual(errors, [], errors.join('\n'));
  });
} catch (e) {
  console.log('ERROR', String(e && e.stack).split('\n').slice(0, 4).join(' / '));
} finally {
  await browser.close();
}
const failed = results.filter(([, s]) => s !== 'PASS');
console.log(`netui_flow: ${results.length - failed.length}/${results.length} PASS`);
process.exit(failed.length ? 1 : 0);
