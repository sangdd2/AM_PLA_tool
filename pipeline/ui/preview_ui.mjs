#!/usr/bin/env node
// Screenshot data/ui/map4.studio-ui.json with the studio-ui/1 DOM runtime (owner UI/AUDIO/FX). Verification only, writes
// data/_shots/ui_<screen>_<portrait|landscape>.png over a flat sky colour (no 3D scene).
//   node pipeline/ui/preview_ui.mjs [--runtime <dir with runtime.js + doc.mjs>] [--chrome /usr/bin/google-chrome]
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const RT = arg('--runtime', fs.existsSync(path.join(ROOT, 'src/shared/ui/runtime.js')) ? path.join(ROOT, 'src/shared/ui') : '/home/sangdd/Downloads/Skill_claude/studio-ui-editor/scripts');
const OUT = path.join(ROOT, 'data/_shots');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.woff2': 'font/woff2', '.html': 'text/html' };

const PAGE = `<!doctype html><meta charset=utf-8><style>html,body{margin:0;background:#7ec8f0}#c{position:relative;width:100vw;height:100vh;overflow:hidden;background:linear-gradient(#8fd3ff,#cdeeff 55%,#9bd27a 55%)}</style>
<div id=c></div><script type=module>
import { createUi } from '/_su/runtime.js';
const doc = await (await fetch('/data/ui/map4.studio-ui.json')).json();
const ui = createUi({ container: document.getElementById('c'), doc, bank: { url: async (p) => '/' + p } });
await ui.ready;
window.show = (names) => { for (const s of ui.screens()) ui.hide(s); for (const n of names) ui.show(n); ui.layout(); ui.update(1, doc.sample); };
window.ready = true;
</script>`;

const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (u === '/') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(PAGE); }
  const f = u.startsWith('/_su/') ? path.join(RT, u.slice(5)) : path.join(ROOT, u);
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(0);
const port = server.address().port;
if (process.argv.includes("--serve")) console.log(`http://127.0.0.1:${port}/`);
const browser = await chromium.launch({ executablePath: arg('--chrome', '/usr/bin/google-chrome'), headless: true });
fs.mkdirSync(OUT, { recursive: true });
for (const [aspect, vp] of [['portrait', { width: 405, height: 720 }], ['landscape', { width: 960, height: 540 }]]) {
  const page = await browser.newPage({ viewport: vp });
  page.on('pageerror', (e) => console.error('page:', e.message));
  await page.goto(`http://127.0.0.1:${port}/`);
  await page.waitForFunction(() => window.ready, null, { timeout: 15000 });
  for (const [name, list] of [['hud', ['hud']], ['intro', ['intro']], ['win', ['win']]]) {
    await page.evaluate((l) => window.show(l), list);
    await page.waitForTimeout(700);
    const file = path.join(OUT, `ui_${name}_${aspect}.png`);
    await page.screenshot({ path: file });
    console.log(path.relative(ROOT, file), fs.statSync(file).size, 'B');
  }
  await page.close();
}
if (process.argv.includes("--serve")) { console.log("serving", port); await new Promise(() => {}); }
await browser.close(); server.close();
