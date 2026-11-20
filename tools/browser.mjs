// Headless browser helper for tests (CONTRACTS §0). Uses playwright-core with the locally installed
// Edge or Chrome (nothing is downloaded). Run browser jobs under the lane: `node tools/lane.mjs -- node <test>`.
//
//   findBrowser() -> path | null
//   launchBrowser() -> Browser           (headless, deterministic-friendly flags, SwiftShader WebGL)
//   openPage(browser, url|file, {seed, width, height, dpr}) -> {page, errors}
//        seed: Math.random is replaced by a seeded PRNG before any page script runs
//        errors: array filled with console.error / uncaught exceptions / failed requests
//   screenshot(page, file, locator?) -> Buffer      (writes PNG when file is given)
//   pixelStats(png) -> {width, height, dominant, distinct, nonBlank}   (sharp; sampled)
//   canvasNonBlank(page) -> {ok, stats}              (screenshot of the first canvas)
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import sharp from 'sharp';

const CANDIDATES = [
  process.env.BROWSER_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/microsoft-edge',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

export function findBrowser() {
  for (const p of CANDIDATES) if (fs.existsSync(p)) return p;
  return null;
}

export async function launchBrowser() {
  const executablePath = findBrowser();
  if (!executablePath) throw new Error('no Edge/Chrome found; set BROWSER_PATH');
  return chromium.launch({
    executablePath,
    headless: true,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-first-run', '--no-default-browser-check'],
  });
}

// mulberry32; replaces Math.random in every frame of the page
const seedScript = (seed) => `(() => { let s = ${Number(seed) >>> 0};
  Math.random = function () { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();`;

export async function openPage(browser, target, { seed = 1, width = 390, height = 844, dpr = 1, isMobile = false } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr, isMobile, hasTouch: isMobile });
  const page = await context.newPage();
  await page.addInitScript(seedScript(seed));
  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('requestfailed', (req) => errors.push(`requestfailed: ${req.url()}`));
  const url = /^[a-z]+:\/\//i.test(target) ? target : pathToFileURL(path.resolve(target)).href;
  await page.goto(url, { waitUntil: 'load' });
  return { page, errors, context };
}

export async function screenshot(page, file, locator = null) {
  const opts = file ? { path: file } : {};
  const buf = locator ? await locator.screenshot(opts) : await page.screenshot(opts);
  return buf;
}

/** Sampled colour statistics of a PNG. nonBlank = not dominated by a single colour. */
export async function pixelStats(png) {
  const img = sharp(png).removeAlpha().resize({ width: 160, height: 160, fit: 'inside' });
  const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
  const counts = new Map();
  for (let i = 0; i < data.length; i += info.channels) {
    const key = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const total = info.width * info.height;
  const dominant = Math.max(...counts.values()) / total;
  return { width: info.width, height: info.height, dominant, distinct: counts.size, nonBlank: dominant < 0.98 && counts.size > 4 };
}

export async function canvasNonBlank(page) {
  const loc = page.locator('canvas').first();
  await loc.waitFor({ state: 'visible', timeout: 15000 });
  const png = await loc.screenshot();
  const stats = await pixelStats(png);
  return { ok: stats.nonBlank, stats };
}
