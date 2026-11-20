#!/usr/bin/env node
// Fidelity shots (browser job): node tools/lane.mjs -- node pipeline/scene/fidelity_shots.mjs [--level data/level_studio_default.json]
// Writes data/_shots/fidelity_{portrait_886x1920,landscape_1920x886,close_*}.png from the exact Unity Main Camera pose
// (orthographic, size 60) and, when data/_shots/luna_ref_*.png exist (pipeline/scene/luna_reference.mjs), a
// side-by-side compare and a colour statistic (mean |Δ| per channel in sRGB 0-255, HUD corner excluded).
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
const SHOTS = path.join(ROOT, 'data/_shots');
const li = process.argv.indexOf('--level');
const LEVEL = li > 0 ? process.argv[li + 1] : 'data/level_studio_default.json';
const bundle = (await esbuild.build({ entryPoints: [path.join(HERE, 'fidelity_entry.js')], bundle: true, format: 'esm', write: false, absWorkingDir: ROOT, logLevel: 'silent' })).outputFiles[0].text;
const HTML = '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><style>html,body{margin:0;background:#000}</style><canvas id="c"></canvas><script type="module" src="/bundle.js"></script>';
const files = {
  '/': ['text/html', HTML], '/bundle.js': ['text/javascript', bundle],
  '/pack.json': ['application/json', () => JSON.stringify(makePack())],
  '/level.json': ['application/json', () => fs.readFileSync(path.join(ROOT, LEVEL))],
  '/env.json': ['application/json', () => fs.readFileSync(path.join(ROOT, 'data/env.json'))],
};
const server = http.createServer((req, res) => {
  const f = files[req.url.split('?')[0]];
  if (!f) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': f[0] + '; charset=utf-8' });
  res.end(typeof f[1] === 'function' ? f[1]() : f[1]);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;
const browser = await launchBrowser();
const out = {};
try {
  const { page, errors } = await openPage(browser, url, { width: 400, height: 400 });
  await page.evaluate(() => window.__ready);
  out.stats = await page.evaluate(() => window.__stats);
  const anchors = await page.evaluate(() => window.__anchors);
  const shots = [
    ['portrait_886x1920', { w: 886, h: 1920 }], ['landscape_1920x886', { w: 1920, h: 886 }],
    ['close_truck', { w: 800, h: 800, focus: anchors.truck, orthoSize: 8 }], ['close_forklift', { w: 800, h: 800, focus: anchors.forklift, orthoSize: 6 }],
    ['close_sawmill', { w: 800, h: 800, focus: anchors.sawmill, orthoSize: 12 }], ['close_logger', { w: 800, h: 800, focus: anchors.logger, orthoSize: 5 }],
    ['close_source', { w: 800, h: 800, focus: anchors.source, orthoSize: 10 }],
    ['close_sawmill_break', { w: 800, h: 800, focus: [17.53, 0.43, -29.35], orthoSize: 10 }],
  ];
  for (const [name, spec] of shots) {
    if (spec.focus === null) continue;
    const data = await page.evaluate((s) => window.__shot(s), spec);
    fs.writeFileSync(path.join(SHOTS, `fidelity_${name}.png`), Buffer.from(data.split(',')[1], 'base64'));
  }
  out.errors = errors;
  out.anchors = anchors;
} finally {
  await browser.close();
  server.close();
}
// compare with the Luna reference (Unity scene rendered by Luna's WebGL port of the built-in pipeline)
out.compare = {};
for (const [ours, ref, w, h] of [['portrait_886x1920', 'luna_ref_886x1920', 886, 1920], ['landscape_1920x886', 'luna_ref_1920x886', 1920, 886]]) {
  const fresh = path.join(SHOTS, ref.replace('luna_ref_', 'luna_ref_fresh_') + '.png');
  const rp = fs.existsSync(fresh) ? fresh : path.join(SHOTS, ref + '.png'); // fresh = current Luna export stages
  out.compare[ours + '_ref'] = path.basename(rp);
  if (!fs.existsSync(rp)) continue;
  const a = await sharp(path.join(SHOTS, `fidelity_${ours}.png`)).removeAlpha().raw().toBuffer();
  const b = await sharp(rp).resize(w, h).removeAlpha().raw().toBuffer();
  let sum = [0, 0, 0], n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (y < h * 0.08 && x > w * 0.55) continue; // money HUD
    const i = (y * w + x) * 3;
    for (let c = 0; c < 3; c++) sum[c] += Math.abs(a[i + c] - b[i + c]);
    n++;
  }
  const meanOf = async (buf) => { const s = [0, 0, 0]; for (let i = 0; i < buf.length; i += 3) for (let c = 0; c < 3; c++) s[c] += buf[i + c]; return s.map((v) => +(v / (buf.length / 3)).toFixed(1)); };
  out.compare[ours] = { meanAbsDiff: sum.map((v) => +(v / n).toFixed(1)), oursMean: await meanOf(a), refMean: await meanOf(b) };
  const half = (buf) => sharp(buf, { raw: { width: w, height: h, channels: 3 } }).resize(Math.round(w / 2), Math.round(h / 2)).png().toBuffer();
  const W2 = Math.round(w / 2), H2 = Math.round(h / 2);
  await sharp({ create: { width: W2 * 2 + 8, height: H2, channels: 3, background: '#000' } })
    .composite([{ input: await half(a), left: 0, top: 0 }, { input: await half(b), left: W2 + 8, top: 0 }]).png()
    .toFile(path.join(SHOTS, `fidelity_compare_${ours}.png`));
}
console.log(JSON.stringify(out, null, 1));
if (out.errors?.length) process.exit(1);
