// @browser
// Studio side of the export (BUILD): the built studio (fast build into a temp file, dist untouched) runs BUILD's
// preflight in the Publish tab (services.preflight hook; UI measured in the browser), exports the base variant, and
// the bytes equal the node export of the same project (same fflate code). The exported page loads offline.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildStudio } from '../../build/build.mjs';
import { exportNetwork } from '../../src/export/networks/index.js'; // Publish exports through NETCORE's exportNetwork (CONTRACTS_V5 §A)
import { nodeExportDefaults } from '../../build/playable_bundle.mjs';
import { effectiveStore } from '../../src/app/publish_net.js';
import { registerUIAssets } from '../../src/ui/assets.js';
import { launchBrowser } from '../browser.mjs';
import { loadGameplay as __loadGp } from '../../src/games/loader.js';
await __loadGp('airport'); // ThoMoc: node-side exports read the registry

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-studio-export-'));
const studio = path.join(dir, 'studio.html');
await buildStudio({ quiet: true, out: studio, fast: false });
const browser = await launchBrowser();
let checks = 0;
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(pathToFileURL(studio).href, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__studio && window.__studio.ready, null, { timeout: 90000 });
  await page.evaluate(() => { if (!window.__studio.project) window.__studio.newProject('thomoc_map1'); window.__studio.setWorkspace('publish'); });
  await page.waitForSelector('[data-preflight]', { timeout: 60000 });
  const pf = await page.evaluate(() => {
    const M = window.__studio;
    const list = M.services.preflight(null);
    return { codes: [...new Set(list.map((i) => i.code))], errors: list.filter((i) => i.severity === 'error').map((i) => i.code + ': ' + (i.message_en || i.message)), ui: list.filter((i) => i.code.startsWith('ui.')).map((i) => i.code + ' ' + i.message_en), shown: [...document.querySelectorAll('[data-preflight] [data-code]')].map((e) => e.dataset.code) };
  });
  console.log(JSON.stringify(pf));
  assert.ok(pf.codes.includes('ui.not_measured') || pf.ui.length > 0 || pf.codes.some((c) => c.startsWith('size.') || c.startsWith('mobile.') || c.startsWith('asset.')), 'BUILD preflight not used by the Publish hook'); checks++; // ThoMoc: the Map4 audio is MP3 (no audio.ogg_ios)
  assert.ok(!pf.codes.includes('ui.not_measured'), 'UI not measured in the browser'); checks++;
  assert.equal(pf.errors.length, 0, `preflight errors: ${pf.errors.join(' | ')}`); checks++;
  assert.ok(pf.shown.length > 0, 'preflight items not shown'); checks++;

  // the Publish button must produce a real browser download (one artifact = one html file); the bytes are what the user gets
  await page.locator('[data-net-none]').click();
  await page.locator('[data-net-pick="generic"]').check();
  await page.evaluate(() => {
    window.exportProgress = [];
    new MutationObserver(() => {
      const bar = document.querySelector('[data-progress] [role="progressbar"]');
      if (bar && bar.getAttribute('aria-valuenow') === bar.getAttribute('aria-valuemax')) window.exportProgress.push('complete');
      else if (bar && bar.querySelector('.np-bar-pending')) window.exportProgress.push('working');
    }).observe(document.body, { attributes: true, childList: true, subtree: true });
  });
  const [dl] = await Promise.all([
    page.waitForEvent('download', { timeout: 60000 }),
    page.locator('[data-action="export"]').click(),
  ]);
  assert.deepEqual(await page.evaluate(() => [...new Set(window.exportProgress)]), ['working', 'complete'], 'single export did not show work and completion'); checks++;
  const dlFile = path.join(dir, 'studio_download.html');
  await dl.saveAs(dlFile);
  assert.match(dl.suggestedFilename(), /\.html$/, 'download is not an html artifact'); checks++;
  const html = fs.readFileSync(dlFile, 'utf8');
  assert.ok(html.length > 100000, 'downloaded artifact is too small'); checks++;
  const proj = await page.evaluate(() => window.__studio.project);
  const defaults = nodeExportDefaults();
  // The Studio registers its UI image library, which supplies the splash icon.
  const unregisterAssets = registerUIAssets(defaults.uiAssets);
  const node = exportNetwork(proj, { ...defaults, network: 'generic', variantId: null, themes: proj.themes, storeUrls: effectiveStore(proj, 'generic') });
  unregisterAssets();
  const nodeHtml = new TextDecoder().decode(node.artifact.data);
  console.log(`studio export ${Buffer.byteLength(html)} bytes, node export ${node.artifact.bytes} bytes`);
  assert.equal(Buffer.byteLength(html), node.artifact.bytes, 'studio and node export sizes differ'); checks++;
  assert.ok(html === nodeHtml, 'studio and node export bytes differ'); checks++;
  assert.equal(errors.length, 0, `studio console errors: ${errors.join(' | ')}`); checks++;

  const file = path.join(dir, 'exported.html');
  fs.writeFileSync(file, html);
  const p2 = await ctx.newPage();
  const ext = [];
  p2.on('request', (r) => { if (!/^(file|data|blob):/.test(r.url())) ext.push(r.url()); });
  await p2.addInitScript(() => {
    window.loadingFrames = [];
    function sample() {
      const bar = document.querySelector('#pl-boot .pl-bar');
      const fill = bar?.firstElementChild;
      if (fill?.offsetWidth) {
        window.loadingFrames.push({ percent: Number(bar.getAttribute('aria-valuenow')), fill: fill.getBoundingClientRect().width / fill.offsetWidth });
      }
      if (window.__PLAYABLE__?.state !== 'running') requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  });
  await p2.goto(pathToFileURL(file).href, { waitUntil: 'load' });
  await p2.waitForFunction(() => window.__PLAYABLE__ && ['ready', 'running', 'error'].includes(window.__PLAYABLE__.state), null, { timeout: 60000 });
  assert.equal(await p2.evaluate(() => window.__PLAYABLE__.state), 'running', 'exported LumberCity page did not start without a tap'); checks++;
  const loading = await p2.evaluate(() => window.loadingFrames);
  assert.ok(loading.some(({ percent, fill }) => percent === 15 && fill >= 0.14), 'loading bar was empty at first paint'); checks++;
  assert.ok(loading.some(({ percent, fill }) => percent === 100 && fill >= 0.95), 'loading bar disappeared before drawing completion'); checks++;
  assert.equal(ext.length, 0, `external requests ${ext}`); checks++;
  await ctx.close();
} finally {
  await browser.close();
  fs.rmSync(dir, { recursive: true, force: true });
}
console.log(`export_studio_test ok (${checks} checks)`);
