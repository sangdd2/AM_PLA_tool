// Shared helpers for the EDITOR browser suites (not a suite itself: no _test suffix).
// Every suite tests the BUILT studio (build/build.mjs -> dist/ThoMocStudio.html) opened from file://.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildStudio } from '../../build/build.mjs';
import { launchBrowser, openPage } from '../browser.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const SHOTS = path.join(ROOT, 'data/_shots');
fs.mkdirSync(SHOTS, { recursive: true });

// Builds the studio once per process. EDITOR_NO_BUILD=1 reuses the existing dist file.
let built = null;
export async function studioFile() {
  if (!built) {
    const out = path.join(ROOT, 'dist/_test/ThoMocStudio.html') /* tests never overwrite the user's dist build */;
    if (process.env.EDITOR_NO_BUILD === '1' && fs.existsSync(out)) built = { file: out, bytes: fs.statSync(out).size };
    else built = await buildStudio({ quiet: true, out });
  }
  return built;
}

// Opens the studio in a fresh browser context (fresh IndexedDB). Waits until the viewport exists.
export async function openStudio(browser, { width = 1440, height = 900 } = {}) {
  const { file } = await studioFile();
  const opened = await openPage(browser, pathToFileURL(file).href, { width, height });
  await waitStudio(opened.page);
  return opened;
}

// V2 shell: boot opens the last project; a fresh profile shows the Start page, so a project is created from the
// Unity-faithful template and the Scene workspace (built-in V1 viewport) is shown.
export async function waitStudio(page) {
  await page.waitForFunction(() => window.__studio && window.__studio.ready, null, { timeout: 90000 });
  await page.evaluate(() => { const M = window.__studio; if (!M.project) M.newProject('thomoc_map1'); M.setWorkspace('scene'); });
  await page.waitForFunction(() => window.__studio && window.__studio.level && window.__vp && window.__vp.world, null, { timeout: 90000 });
  await page.waitForTimeout(300);
}

// Step runner: logs PASS/FAIL with measured info; never throws.
export function stepper() {
  const results = [];
  const step = async (name, fn) => {
    try {
      const info = await fn();
      results.push([name, 'PASS']);
      console.log(`PASS ${name}${info ? ' ' + JSON.stringify(info) : ''}`);
    } catch (e) {
      results.push([name, 'FAIL']);
      console.log(`FAIL ${name}: ${String(e && e.message).split('\n').slice(0, 4).join(' | ')}`);
    }
  };
  return { step, results };
}

export { launchBrowser };
