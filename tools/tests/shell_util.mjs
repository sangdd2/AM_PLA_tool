// Shared helpers for the SHELL browser suites (not a suite: no _test suffix). Tests the BUILT studio
// (dist/ThoMocStudio.html from file://). SHELL_NO_BUILD=1 (or EDITOR_NO_BUILD=1) reuses the existing dist file.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildStudio } from '../../build/build.mjs';
import { launchBrowser } from '../browser.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const SHOTS = path.join(ROOT, 'data/_shots');
fs.mkdirSync(SHOTS, { recursive: true });

let built = null;
export async function studioFile() {
  if (!built) {
    const out = path.join(ROOT, 'dist/_test/ThoMocStudio.html') /* tests never overwrite the user's dist build */;
    const reuse = process.env.SHELL_NO_BUILD === '1' || process.env.EDITOR_NO_BUILD === '1';
    if (reuse && fs.existsSync(out)) built = { file: out, bytes: fs.statSync(out).size };
    else built = await buildStudio({ quiet: true, out, fast: process.env.SHELL_FULL_BUILD !== '1' });
  }
  return built;
}

// Opens the studio in a NEW browser context (fresh IndexedDB unless `context` is given). Waits for the store boot.
export async function openShell(browser, { width = 1440, height = 900, context = null } = {}) {
  const { file } = await studioFile();
  const ctx = context || await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message} @ ${String(e.stack || '').split(/\n/).slice(1, 4).join(' / ')}`));
  page.on('requestfailed', (r) => { if (!r.url().startsWith('blob:') && !r.url().startsWith('data:')) errors.push(`requestfailed: ${r.url()}`); });
  page.on('dialog', (d) => d.accept());
  await page.goto(pathToFileURL(file).href, { waitUntil: 'load' });
  await waitBoot(page);
  return { page, errors, context: ctx };
}

export async function waitBoot(page) {
  await page.waitForFunction(() => window.__studio && window.__studio.ready, null, { timeout: 90000 });
  await page.waitForTimeout(150);
}

// Opens a project (new from template when on the start page) and waits for the scene viewport (built-in or SCENE's).
export async function ensureProject(page, template = 'thomoc_map1') {
  await page.evaluate((tpl) => { if (!window.__studio.project) window.__studio.newProject(tpl); window.__studio.setWorkspace('scene'); }, template);
  await page.waitForFunction(() => window.__studio.project && document.querySelector('[data-workspace="scene"] canvas'), null, { timeout: 90000 });
  await page.waitForTimeout(300);
}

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
