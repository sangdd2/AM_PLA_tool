#!/usr/bin/env node
// Renders one deterministic frame per effect of demo.html to data/_shots/fx_<name>.png and fails on page errors (owner UI/AUDIO/FX).
//   node src/runtime/fx_airport/demo_shots.mjs [--chrome /usr/bin/google-chrome] [--serve]   (--serve: keep the live demo up)
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html' };
const server = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(0);
const base = `http://127.0.0.1:${server.address().port}/src/runtime/fx_airport/demo.html`;
if (process.argv.includes('--serve')) { console.log(base); await new Promise(() => {}); }

const SHOTS = [['coin_burst', 0.62], ['fuel', 1.0], ['takeoff', 1.0], ['unlock', 0.38], ['board', 0.75], ['celebration', 1.3]];
const browser = await chromium.launch({ executablePath: arg('--chrome', '/usr/bin/google-chrome'), headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const out = path.join(ROOT, 'data/_shots');
fs.mkdirSync(out, { recursive: true });
let failed = 0;
for (const [name, t] of SHOTS) {
  const page = await browser.newPage({ viewport: { width: 540, height: 960 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`${base}?fx=${name}&t=${t}`);
  await page.waitForFunction(() => window.fxReady, null, { timeout: 20000 }).catch((e) => errors.push(String(e)));
  await page.waitForTimeout(250);                                   // DOM float text is a CSS animation (real time)
  const file = path.join(out, `fx_${name}.png`);
  await page.screenshot({ path: file });
  if (errors.length) { failed++; console.error(name, errors.join(' | ')); }
  console.log(path.relative(ROOT, file), fs.statSync(file).size, 'B', errors.length ? 'ERRORS' : 'ok');
  await page.close();
}
await browser.close(); server.close();
process.exit(failed ? 1 : 0);
