// @browser
// NETUI screenshots (data/_shots/netui_*.png) at 1440x900 and 1280x720: network picker, requirements panel, store links with
// an inline error, results table with errors and warnings, preview, and the English version. Each shot scrolls its target into
// view. Also asserts: no horizontal page overflow inside the workspace, no acceptance claim in the DOM.
//   node tools/lane.mjs -- node tools/tests/netui_shots_test.mjs
import assert from 'node:assert/strict';
import path from 'node:path';
import { launchBrowser, openShell, ensureProject, stepper, SHOTS, waitBoot } from './shell_util.mjs';

const BANNED = ['đạt chuẩn', 'certified', 'approved', 'đã được duyệt', 'accepted by'];
const { step, results } = stepper();
const browser = await launchBrowser();
let errors = [];
const shots = [];

async function at(page, sel, name) {
  await page.evaluate((s) => {
    const el = document.querySelector(s);
    if (el) el.scrollIntoView({ block: 'start' });
  }, sel);
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(SHOTS, name) });
  shots.push(name);
}

async function overflowOf(page) {
  return page.evaluate(() => {
    const bad = [];
    for (const el of document.querySelectorAll('.np-card, .np-row, .np-link, .np-banner, .np-req, .np-store, .np-run, .np-table, .np-prevcard')) {
      if (el.scrollWidth > el.clientWidth + 2) bad.push((el.className || '') + ' ' + el.scrollWidth + '>' + el.clientWidth);
    }
    return bad;
  });
}

const sizes = [[1440, 900], [1280, 720]];
try {
  for (const [w, h] of sizes) {
    const opened = await openShell(browser, { width: w, height: h });
    const { page } = opened;
    errors = opened.errors;
    await page.locator('[data-template="thomoc_map1"]').click();
    await ensureProject(page);
    await page.evaluate(() => window.__studio.setWorkspace('publish'));
    await page.waitForSelector('[data-picker]', { timeout: 60000 });
    const tag = `${w}`;

    await step(`picker ${tag}`, async () => {
      await page.locator('[data-net-all]').click();
      await at(page, '[data-picker]', `netui_picker_${tag}.png`);
      const over = await overflowOf(page);
      assert.deepEqual(over, [], 'overflow in picker');
      return { overflow: over.length };
    });

    await step(`requirements ${tag}`, async () => {
      await page.locator('[data-net-focus="mraid"]').click();
      await at(page, '.np-req-wrap', `netui_requirements_${tag}.png`);
      return {};
    });

    await step(`store links invalid ${tag}`, async () => {
      await page.locator('#np-ios').fill('http://apps.apple.com/x');
      await page.locator('#np-ios').press('Enter');
      await at(page, '#np-store', `netui_store_invalid_${tag}.png`);
      await page.locator('#np-ios').fill('https://apps.apple.com/app/id1');
      await page.locator('#np-ios').press('Enter');
      return {};
    });

    await step(`results ${tag}`, async () => {
      await page.locator('[data-action="check"]').click();
      await page.waitForFunction(() => document.querySelectorAll('[data-results] [data-status]').length >= 3, null, { timeout: 240000 });
      await page.waitForFunction(() => !document.querySelector('[data-progress]'), null, { timeout: 240000 });
      await at(page, '[data-results-card]', `netui_results_${tag}.png`);
      // status pills never wrap: one line high, and the page text has no status cut mid-phrase
      const pills = await page.evaluate(() => [...document.querySelectorAll('.np-st')].map((p) => ({ h: p.getBoundingClientRect().height, t: p.innerText })));
      assert.ok(pills.length > 0 && pills.every((p) => p.h < 30), 'status pill wraps: ' + JSON.stringify(pills.filter((p) => p.h >= 30)));
      const txt = await page.evaluate(() => document.body.innerText.toLowerCase());
      const hits = BANNED.filter((b) => txt.includes(b));
      assert.deepEqual(hits, [], 'acceptance claim');
      return { over: (await overflowOf(page)).length };
    });

    await step(`errors ${tag}`, async () => {
      // break the level, restore it afterwards (undo would also revert the run's summary step)
      // FINAL: the airport has no base.routes (sawmill); rewardPerPlane 0 is the airport's blocking error (airport.param.reward)
      const orig = await page.evaluate(() => window.__studio.project.base.params.rewardPerPlane);
      await page.evaluate(() => window.__studio.commitProject('netui.shot.break', (p) => { p.base.params.rewardPerPlane = 0; }));
      await page.locator('[data-action="check"]').click();
      await page.waitForFunction(() => !document.querySelector('[data-progress]'), null, { timeout: 240000 });
      await page.waitForSelector('[data-blocked-banner]', { timeout: 60000 });
      await at(page, '[data-results-card]', `netui_results_errors_${tag}.png`);
      const st = await page.evaluate(() => [...document.querySelectorAll('[data-row]')].map((r) => r.dataset.status));
      assert.ok(st.includes('error'), 'an error row');
      await page.evaluate((o) => window.__studio.commitProject('netui.shot.restore', (p) => { p.base.params.rewardPerPlane = o; }), orig);
      return { statuses: [...new Set(st)] };
    });

    await step(`preview ${tag}`, async () => {
      await page.locator('[data-check]').count();
      await page.evaluate(() => window.__studio.setWorkspace('publish'));
      await page.waitForTimeout(2500);
      await at(page, '.np-prevcard', `netui_preview_${tag}.png`);
      return {};
    });

    if (w === 1440) {
      await step('english version', async () => {
        await page.locator('button', { hasText: /^(EN|VI)$/ }).first().click();
        await page.locator('[data-action="check"]').click(); // fresh results after the error step
        await page.waitForFunction(() => !document.querySelector('[data-progress]'), null, { timeout: 240000 });
        await page.waitForTimeout(300);
        await at(page, '[data-picker]', 'netui_picker_en_1440.png');
        await at(page, '[data-results-card]', 'netui_results_en_1440.png');
        const txt = await page.evaluate(() => document.body.innerText);
        assert.ok(/Exported|Warnings|Errors — blocked/.test(txt), 'english status labels');
        return {};
      });
    }
    await step(`console ${tag}`, async () => { assert.deepEqual(errors, [], errors.join('\n')); });
    await opened.context.close();
  }
} catch (e) {
  console.log('ERROR', String(e && e.message).split('\n').slice(0, 3).join(' | '));
} finally {
  await browser.close();
}
const failed = results.filter(([, s]) => s !== 'PASS');
console.log(`netui_shots: ${results.length - failed.length}/${results.length} PASS; ${shots.length} shots`);
process.exit(failed.length ? 1 : 0);
