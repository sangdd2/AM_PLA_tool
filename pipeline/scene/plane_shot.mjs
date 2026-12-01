#!/usr/bin/env node
// Close-up of the actor models: node pipeline/scene/plane_shot.mjs [before|after] -> data/_shots/planes_<tag>_<model>.png
// Renders data/env.json with the studio runtime from the Unity gameplay camera (data/airport_layout.json camera.gameplay)
// -> data/_shots/scene_map4.png (portrait 886x1920), scene_map4_landscape.png (1920x886), scene_map4_intro.png (start pose).
// The asset pack is built straight from data/ (models/index.json, textures/*.webp, materials.json).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { launchBrowser, openPage } from '../../tools/browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const SHOTS = path.join(ROOT, 'data/_shots');
fs.mkdirSync(SHOTS, { recursive: true });
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const b64 = (p) => fs.readFileSync(path.join(ROOT, p)).toString('base64');
const makePack = () => {
  const index = read('data/models/index.json');
  const textures = Object.fromEntries(fs.readdirSync(path.join(ROOT, 'data/textures')).filter((f) => f.endsWith('.webp')).map((f) => [f, b64('data/textures/' + f)]));
  return { models: Object.fromEntries(index.models.map((m) => [m.id, b64(m.file)])), textures, materials: read('data/materials.json'), index };
};
const bundle = (await esbuild.build({ entryPoints: [path.join(HERE, 'plane_shot_entry.js')], bundle: true, format: 'esm', write: false, absWorkingDir: ROOT, logLevel: 'silent' })).outputFiles[0].text;
const files = {
  '/': ['text/html', '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><style>html,body{margin:0;background:#000}</style><canvas id="c"></canvas><script type="module" src="/bundle.js"></script>'],
  '/bundle.js': ['text/javascript', bundle], '/pack.json': ['application/json', () => JSON.stringify(makePack())],
  '/env.json': ['application/json', () => fs.readFileSync(path.join(ROOT, 'data/env.json'))], '/layout.json': ['application/json', () => fs.readFileSync(path.join(ROOT, 'data/airport_layout.json'))],
};
const server = http.createServer((req, res) => { const f = files[req.url.split('?')[0]]; if (!f) { res.writeHead(404).end(); return; } res.writeHead(200, { 'content-type': f[0] }); res.end(typeof f[1] === 'function' ? f[1]() : f[1]); });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await launchBrowser();
const out = {};
try {
  const { page, errors } = await openPage(browser, `http://127.0.0.1:${server.address().port}/`, { width: 400, height: 400 });
  await page.evaluate(() => window.__ready);
  const tag = process.argv[2] || 'after';
  for (const id of ['plane_01', 'plane_02', 'plane_05b', 'worker']) {
    const data = await page.evaluate((i) => window.__shot(i), id);
    fs.writeFileSync(path.join(SHOTS, `planes_${tag}_${id}.png`), Buffer.from(data.split(',')[1], 'base64'));
  }
  out.errors = errors;
} finally { await browser.close(); server.close(); }
console.log(JSON.stringify(out, null, 1));
if (out.errors?.length) process.exit(1);
