#!/usr/bin/env node
// Renders one thumbnail per data/river_library.json item (headless browser, CONTRACTS_V10 §1). Browser job:
//   node tools/lane.mjs -- node pipeline/assets/river_thumbs.mjs [--sheet=<png path>] [--only=id1,id2]
// Writes data/textures/river_thumbs/<name>.webp (192 px, transparent) and pipeline/assets/river_thumbs_info.json
// with per-item colour stats (mean saturation of opaque pixels, opaque fraction). --sheet writes a contact sheet PNG.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { launchBrowser } from '../../tools/browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const RENDER = 256;
const OUT = 192;
const lib = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/river_library.json'), 'utf8'));
const mj = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/materials.json'), 'utf8'));
const argOf = (k) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || '').slice(k.length + 3) || null;
const sheet = argOf('sheet');
const only = argOf('only');
const ONLY = only ? new Set(only.split(',')) : null;
const items = lib.filter((it) => !ONLY || ONLY.has(it.id));
const INFO = path.join(HERE, 'river_thumbs_info.json');

// Unity material defs by name (what the runtime applies by name), textures as served URLs
const defs = {};
for (const m of mj.materials) {
  defs[m.name] = { color: (m.shading && m.shading.color) || m.color || '#9a9a9a', tex: m.texture && m.texture.file ? '/' + m.texture.file : null, tiling: (m.texture && m.texture.tiling) || [1, 1] };
}
const MIME = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json' };
const PAGE = '<!doctype html><script type="importmap">{"imports":{"three":"/lib/three/build/three.module.js","three/addons/":"/lib/three/examples/jsm/"}}</script><script type="module" src="/river_thumbs_page.mjs"></script>';
function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (u === '/') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(PAGE); }
      let file = null;
      if (u === '/river_thumbs_page.mjs') file = path.join(HERE, 'river_thumbs_page.mjs');
      else if (u.startsWith('/lib/three/')) file = path.join(HERE, 'node_modules/three', u.slice('/lib/three/'.length));
      else if (u.startsWith('/data/')) { const p = path.resolve(ROOT, u.slice(1)); if (p.startsWith(path.join(ROOT, 'data') + path.sep)) file = p; }
      if (!file || !fs.existsSync(file)) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

// mean HSV saturation over opaque pixels, opaque fraction
async function colourStats(buf) {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let sat = 0, n = 0, op = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    op++;
    const r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (mx > 0) { sat += (mx - mn) / mx; n++; }
  }
  return { meanSat: n ? +(sat / n).toFixed(4) : 0, opaqueFrac: +(op / (info.width * info.height)).toFixed(4) };
}

async function main() {
  const srv = await serve();
  const port = srv.address().port;
  const browser = await launchBrowser();
  const page = await browser.newPage({ viewport: { width: RENDER, height: RENDER } });
  page.on('pageerror', (e) => console.error('[page error]', e.message));
  await page.goto(`http://127.0.0.1:${port}/`);
  await page.waitForFunction(() => window.thumbsReady === true, null, { timeout: 60000 });
  const outDir = path.join(ROOT, 'data/textures/river_thumbs');
  fs.mkdirSync(outDir, { recursive: true });
  const info = {};
  const pngs = [];
  for (const it of items) {
    const ctx = { model: it.model, glbMap: mj.glbMaterialMap[it.model] || {}, defs, flat: (mj.glbFlatNodes || []) };
    try {
      const dataUrl = await page.evaluate(([i, s]) => window.renderThumb(i, s), [{ url: `http://127.0.0.1:${port}/data/models/${it.model}.glb`, node: it.node || null, ctx }, RENDER]);
      const png = Buffer.from(dataUrl.split(',')[1], 'base64');
      const webp = await sharp(png).resize(OUT, OUT, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).webp({ quality: 85, alphaQuality: 90 }).toBuffer();
      fs.writeFileSync(path.join(ROOT, it.thumb), webp);
      const st = await colourStats(png);
      info[it.id] = { thumb: it.thumb, bytes: webp.length, ...st };
      pngs.push({ id: it.id, png: await sharp(png).resize(128, 128, { fit: 'contain', background: { r: 215, g: 215, b: 215, alpha: 1 } }).flatten({ background: '#d7d7d7' }).png().toBuffer() });
    } catch (e) {
      info[it.id] = { error: String(e.message || e) };
      pngs.push({ id: it.id, png: null });
    }
  }
  await browser.close();
  srv.close();
  const prev = fs.existsSync(INFO) && ONLY ? JSON.parse(fs.readFileSync(INFO, 'utf8')) : {};
  fs.writeFileSync(INFO, JSON.stringify({ ...prev, ...info }, null, 1));
  if (sheet) {
    const cols = 12, cell = 140;
    const rows = Math.ceil(pngs.length / cols);
    const comps = [];
    pngs.forEach((p, i) => {
      if (!p.png) return;
      comps.push({ input: p.png, left: (i % cols) * cell + 6, top: Math.floor(i / cols) * cell + 6 });
    });
    await sharp({ create: { width: cols * cell, height: rows * cell, channels: 3, background: '#d7d7d7' } }).composite(comps).png().toFile(sheet);
    console.log(`contact sheet: ${sheet} (${pngs.length} cells, row order = library order)`);
  }
  const errs = Object.entries(info).filter(([, v]) => v.error);
  console.log(`thumbs: ${Object.keys(info).length - errs.length} ok, ${errs.length} errors${errs.length ? ' ' + errs.map(([k, v]) => k + ':' + v.error).join('; ') : ''}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
