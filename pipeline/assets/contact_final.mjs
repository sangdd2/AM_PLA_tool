#!/usr/bin/env node
// Contact sheet of every model with its FINAL runtime materials + the scene graph per layer (browser job):
//   node tools/lane.mjs -- node pipeline/assets/contact_final.mjs   -> data/_contact/final_contact_sheet.png
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import sharp from 'sharp';
import { launchBrowser, openPage } from '../../tools/browser.mjs';
import { makePack } from '../../tools/tests/fixtures/runtime_pack.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const bundle = (await esbuild.build({ entryPoints: [path.join(HERE, 'contact_final_entry.js')], bundle: true, format: 'esm', write: false, absWorkingDir: ROOT, logLevel: 'silent' })).outputFiles[0].text;
const files = {
  '/': ['text/html', '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><canvas id="c"></canvas><script type="module" src="/bundle.js"></script>'],
  '/bundle.js': ['text/javascript', bundle],
  '/pack.json': ['application/json', () => JSON.stringify(makePack())],
  '/level.json': ['application/json', () => fs.readFileSync(path.join(ROOT, 'data/level_studio_default.json'))],
  '/env.json': ['application/json', () => fs.readFileSync(path.join(ROOT, 'data/env.json'))],
};
const server = http.createServer((req, res) => {
  const f = files[req.url.split('?')[0]];
  if (!f) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': f[0] + '; charset=utf-8' });
  res.end(typeof f[1] === 'function' ? f[1]() : f[1]);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await launchBrowser();
let tiles, errors;
try {
  const o = await openPage(browser, `http://127.0.0.1:${server.address().port}/`, { width: 400, height: 400 });
  errors = o.errors;
  tiles = await o.page.evaluate(() => window.__ready);
} finally { await browser.close(); server.close(); }
const T = 320, COLS = 6, rows = Math.ceil(tiles.length / COLS);
const comps = [];
for (let i = 0; i < tiles.length; i++) {
  const img = Buffer.from(tiles[i].url.split(',')[1], 'base64');
  const label = Buffer.from(`<svg width="${T}" height="24"><rect width="${T}" height="24" fill="#000a"/><text x="6" y="17" font-size="15" font-family="sans-serif" fill="#fff">${tiles[i].label}</text></svg>`);
  const tile = await sharp(img).composite([{ input: label, left: 0, top: 0 }]).png().toBuffer();
  comps.push({ input: tile, left: (i % COLS) * T, top: Math.floor(i / COLS) * T });
}
fs.mkdirSync(path.join(ROOT, 'data/_contact'), { recursive: true });
const out = path.join(ROOT, 'data/_contact/final_contact_sheet.png');
await sharp({ create: { width: COLS * T, height: rows * T, channels: 3, background: '#222' } }).composite(comps).png().toFile(out);
console.log(JSON.stringify({ tiles: tiles.map((t) => t.label), errors, out: path.relative(ROOT, out) }));
if (errors.length) process.exit(1);
