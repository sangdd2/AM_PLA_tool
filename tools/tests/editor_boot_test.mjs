// @browser
// EDITOR boot: the built studio (dist/ThoMocStudio.html) opened from file:// loads the default level,
// renders the viewport, has zero console errors; writes data/_shots/editor_full.png.
//   node tools/lane.mjs -- node tools/tests/editor_boot_test.mjs
import assert from 'node:assert/strict';
import path from 'node:path';
import { canvasNonBlank } from '../browser.mjs';
import { launchBrowser, openStudio, studioFile, stepper, SHOTS } from './editor_util.mjs';

const { step, results } = stepper();
const t0 = Date.now();
const built = await studioFile();
console.log(`studio ${path.basename(built.file)} ${built.bytes} bytes`);
const browser = await launchBrowser();
try {
  const { page, errors } = await openStudio(browser);
  const bootMs = Date.now() - t0;
  await step('default level loaded', async () => {
    const info = await page.evaluate(() => ({
      gameplay: window.__studio.level.gameplay, slots: window.__studio.level.layout.slots.length, gates: window.__studio.level.layout.gates.length,
      schema: window.__studio.level.schema, lang: document.documentElement.lang, url: location.protocol,
      errors: window.__studio.issues.filter((i) => i.severity === 'error').length,
    }));
    assert.equal(info.url, 'file:');
    assert.equal(info.gameplay, 'airport');
    assert.ok(info.slots > 0 && info.gates > 0);
    assert.equal(info.errors, 0);
    assert.equal(info.lang, 'vi');
    return { ...info, bootMs };
  });
  await step('viewport canvas non-blank', async () => {
    const cv = await canvasNonBlank(page);
    assert.ok(cv.ok, JSON.stringify(cv.stats));
    return cv.stats;
  });
  await step('UI is Vietnamese by default', async () => {
    const tab = await page.getByRole('tab', { name: 'Sân bay' }).count();
    assert.equal(tab, 1);
    return { airportTab: 'Sân bay' };
  });
  await page.screenshot({ path: path.join(SHOTS, 'editor_full.png') });
  await step('zero console errors on boot', async () => {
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
console.log(`editor_boot: ${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
