// @browser
// Regression: the end card shows exactly ONE game-name line (the UI tab's endcard.title); the Publish-tab name must not add a 2nd one.
//   node tools/lane.mjs -- node tools/tests/endcard_one_name_test.mjs
import assert from 'node:assert/strict';
import { launchBrowser, openShell, ensureProject, SHOTS } from './shell_util.mjs';
import path from 'node:path';

const browser = await launchBrowser();
let code = 0;
try {
  const { page, errors } = await openShell(browser, { width: 900, height: 1400 });
  await ensureProject(page);
  await page.evaluate(() => window.__studio.commit('t', (l) => { l.config.ad.endCard.afterSeconds = 8; }));
  await page.evaluate(() => window.__studio.setWorkspace('preview'));
  await page.waitForFunction(() => window.__playtest && window.__playtest.sim && window.__preview, null, { timeout: 60000 });
  await page.evaluate(() => { const g = window.__playtest; g.fastForward(Math.max(0, 25 - (g.controls ? g.controls.t : 0))); });
  await page.waitForFunction(() => { const e = document.querySelector('[data-ui="endcard.cta"]'); return e && e.offsetParent; }, null, { timeout: 30000 });
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(SHOTS, 'endcard_one_name.png') });
  const texts = await page.evaluate(() => [...document.querySelectorAll('[data-ui="endcard.name"],[data-ui="endcard.title"]')]
    .filter((e) => e.offsetParent && getComputedStyle(e).display !== 'none' && e.textContent.trim()).map((e) => e.textContent.trim()));
  console.log(texts);
  assert.equal(texts.length, 1, 'one end-card name line: ' + JSON.stringify(texts));
  assert.deepEqual(errors, []);
  console.log('endcard_one_name: PASS');
} catch (e) { console.error("FAIL", e.message, String(e.stack).split("\n")[2]); code = 1; } finally { await browser.close(); }
process.exit(code);
