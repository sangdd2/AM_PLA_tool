// @browser
// Exported playable opened from file:// in headless Edge/Chrome: loads, taps to play, no console errors, canvas drawn.
// A broken level must fail the export. Run under the lane (tools/test_all.mjs does this).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { exportPlayable, ExportError } from '../../src/export/index.js';
import { nodeExportDefaults } from '../../build/playable_bundle.mjs';
import { ROOT } from '../../build/pack.mjs';
import { normalizeLevel, validateLevel } from '../../src/shared/index.js';
import { launchBrowser, openPage, canvasNonBlank } from '../browser.mjs';
import { loadGameplay } from '../../src/games/loader.js';
await loadGameplay('airport'); // ThoMoc: the exporter reads the registry

const level = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/templates/thomoc_map1.project.json'), 'utf8')).base; // ThoMoc: the airport level
const defaults = nodeExportDefaults();
const force = validateLevel(normalizeLevel(level)).some((i) => i.severity === 'error');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-smoke-'));
const file = path.join(dir, 'playable.html');
fs.writeFileSync(file, exportPlayable(level, { network: 'generic', force, ...defaults }).html);

const broken = structuredClone(level);
broken.params.rewardPerPlane = 0; // airport.param.reward (error)
assert.throws(() => exportPlayable(broken, { network: 'generic', ...defaults }), (e) => e instanceof ExportError, 'broken level export did not fail');

const browser = await launchBrowser();
try {
  const { page, errors, context } = await openPage(browser, file, { width: 390, height: 844, dpr: 1, isMobile: true });
  try {
    await page.waitForFunction(() => window.__PLAYABLE__ && ['ready', 'running', 'error'].includes(window.__PLAYABLE__.state), null, { timeout: 60000 });
    const state = await page.evaluate(() => window.__PLAYABLE__.state);
    assert.equal(state, 'running', `the airport must start without a tap; playable state is ${state}: ${await page.evaluate(() => window.__PLAYABLE__.error)}`);

    assert.equal(await page.locator('#pl-tap').count(), 0, 'no tap-to-play overlay in the export');
    for (let i = 0; i < 5; i++) {
      await page.waitForTimeout(400);
      await page.mouse.click(195, 500);
    }
    await page.waitForTimeout(1500);
    const running = await page.evaluate(() => window.__PLAYABLE__.state);
    assert.equal(running, 'running', `expected running after tap, got ${running}`);

    const canvas = await canvasNonBlank(page);
    assert.ok(canvas.ok, `canvas looks blank: ${JSON.stringify(canvas.stats)}`);
    assert.deepEqual(errors, [], `console or page errors: ${errors.join(' | ')}`);
    console.log(`smoke ok: state ${running}, canvas distinct colours ${canvas.stats.distinct}, dominant ${canvas.stats.dominant.toFixed(3)}`);
  } finally {
    await context.close();
  }
} finally {
  await browser.close();
  fs.rmSync(dir, { recursive: true, force: true });
}
console.log('export_smoke_test ok');
