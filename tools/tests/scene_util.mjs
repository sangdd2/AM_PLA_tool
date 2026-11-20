// Shared helpers for the SCENE browser suites (not a suite: no _test suffix). Every suite tests the BUILT studio
// (build/build.mjs --fast -> dist/_test/ThoMocStudio.html, never the user's dist/ThoMocStudio.html) opened from file://.
// SCENE_NO_BUILD=1 (or EDITOR_NO_BUILD=1) reuses the existing test build, else the user's dist file.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildStudio } from '../../build/build.mjs';
import { launchBrowser, openPage } from '../browser.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const SHOTS = path.join(ROOT, 'data/_shots');
fs.mkdirSync(SHOTS, { recursive: true });

let built = null;
export async function studioFile() {
  if (!built) {
    const out = path.join(ROOT, 'dist/_test/ThoMocStudio.html'), userDist = path.join(ROOT, 'dist/ThoMocStudio.html');
    const reuse = process.env.SCENE_NO_BUILD === '1' || process.env.EDITOR_NO_BUILD === '1';
    const have = [out, userDist].find((f) => fs.existsSync(f));
    if (reuse && have) built = { file: have, bytes: fs.statSync(have).size };
    else built = await buildStudio({ quiet: true, out, fast: true });
  }
  return built;
}

// Opens the studio in a fresh browser context (fresh IndexedDB) and waits for the Scene viewport.
export async function openStudio(browser, { width = 1440, height = 900, template = 'thomoc_map1' } = {}) {
  const { file } = await studioFile();
  const opened = await openPage(browser, pathToFileURL(file).href, { width, height });
  await waitStudio(opened.page, template);
  return opened;
}

export async function waitStudio(page, template = 'thomoc_map1') {
  await page.waitForFunction(() => window.__studio && window.__studio.ready, null, { timeout: 90000 });
  await page.evaluate((tpl) => { const M = window.__studio; if (!M.project) M.newProject(tpl); M.setWorkspace('scene'); }, template);
  await page.waitForFunction(() => window.__studio && window.__studio.level && window.__vp && (window.__vp.world || (window.__vp.river && window.__vp.river.group.visible)) && window.__scene, null, { timeout: 90000 });
  await page.waitForTimeout(300);
}

// Step runner: logs PASS/FAIL with measured info; never throws.
export function stepper() {
  const results = [];
  const step = async (name, fn) => {
    const t0 = Date.now();
    try {
      const info = await fn();
      results.push([name, 'PASS']);
      console.log(`PASS ${name} (${Date.now() - t0} ms)${info ? ' ' + JSON.stringify(info) : ''}`);
    } catch (e) {
      results.push([name, 'FAIL']);
      console.log(`FAIL ${name}: ${String(e && e.message).split('\n').slice(0, 6).join(' | ')}`);
    }
  };
  return { step, results };
}

// mouse drag helper (n intermediate moves)
export async function mouseDrag(page, from, dx, dy, n = 8) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= n; i++) await page.mouse.move(from.x + (dx * i) / n, from.y + (dy * i) / n);
  await page.mouse.up();
}

export { launchBrowser };
