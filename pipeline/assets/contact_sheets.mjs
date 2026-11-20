// Renders one contact sheet PNG per category (data/_contact/<cat>.png, not shipped) from data/models/*.glb.
// Uses headless Microsoft Edge via playwright-core (no browser download). Run after build_index.mjs.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MODELS = path.resolve(HERE, '../../data/models');
const OUT = path.resolve(HERE, '../../data/_contact');
const info = JSON.parse(fs.readFileSync(path.join(HERE, 'convert_info.json'), 'utf8'));
const TEXTURES = path.resolve(HERE, '../../data/textures');
const MIME = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.glb': 'model/gltf-binary', '.webp': 'image/webp' };
// Unity material per GLB mesh from data/materials.json glbMaterialMap (model -> FBX material -> Unity name), the same
// table src/runtime/assets.js uses. First entry wins for duplicate names.
const matJson = JSON.parse(fs.readFileSync(path.resolve(HERE, '../../data/materials.json'), 'utf8'));
const mats = { defs: {}, map: matJson.glbMaterialMap, flat: matJson.glbFlatNodes };
for (const m of matJson.materials) {
  mats.defs[m.name] ??= { color: m.color, tex: m.texture?.file ? '/textures/' + path.basename(m.texture.file) : null, tiling: m.texture?.tiling || [1, 1] };
}

// Group GLB jobs by category; order = convert_info insertion order.
// Optional: --only=<cat>[,<cat>] renders only those categories; --with=<id>[,<id>] adds models to every rendered group (e.g. truck_3 for scale)
const ONLY_CATS = process.argv.find((a) => a.startsWith("--only="))?.slice(7).split(",") ?? null;
const WITH = process.argv.find((a) => a.startsWith("--with="))?.slice(7).split(",") ?? [];
const groups = {};
for (const [id, v] of Object.entries(info)) {
  if (v.mode === 'clips') continue;
  if (!fs.existsSync(path.join(MODELS, id + '.glb'))) continue;
  if (ONLY_CATS && !ONLY_CATS.includes(v.cat)) continue;
  (groups[v.cat] ??= []).push({ id, url: `/models/${id}.glb` });
}
for (const g of Object.keys(groups)) for (const id of WITH) if (!groups[g].some((m) => m.id === id)) groups[g].push({ id, url: `/models/${id}.glb` });

const srv = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let f = null;
  if (u === '/' || u === '/contact.html') f = path.join(HERE, 'contact.html');
  else if (u === '/contact.mjs') f = path.join(HERE, 'contact.mjs');
  else if (u.startsWith('/lib/three/')) f = path.join(HERE, 'node_modules/three', u.slice('/lib/three/'.length));
  else if (u.startsWith('/textures/')) f = path.join(TEXTURES, path.basename(u));
  else if (u.startsWith('/models/')) {
    const p = path.resolve(MODELS, u.slice('/models/'.length));
    if (p.startsWith(MODELS + path.sep)) f = p;
  }
  if (!f || !fs.existsSync(f)) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const port = srv.address().port;
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
page.on('pageerror', (e) => console.error('[page error]', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.error('[console]', m.text()); });
await page.goto(`http://127.0.0.1:${port}/contact.html`);
await page.waitForFunction(() => window.ready === true, null, { timeout: 60000 });

fs.mkdirSync(OUT, { recursive: true });
const COLS = { wood: 1, tree: 2, slot: 2, sawmill: 4, vehicle: 4, character: 2, vfx: 1, decor: 3, river_machine: 2 };
for (const [cat, items] of Object.entries(groups)) {
  const cols = COLS[cat] ?? Math.min(4, items.length);
  const dataUrl = await page.evaluate(([its, c, t, m]) => window.renderSheet(its, c, t, m), [items, cols, `${cat} (textured by Unity material name; meters, axes red=X green=Y blue=Z at min corner)`, mats]);
  const out = path.join(OUT, cat + '.png');
  fs.writeFileSync(out, Buffer.from(dataUrl.split(',')[1], 'base64'));
  console.log(cat.padEnd(10), items.length, 'models ->', out, fs.statSync(out).size, 'bytes');
}
await browser.close();
srv.close();
