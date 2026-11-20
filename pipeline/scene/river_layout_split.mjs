#!/usr/bin/env node
// Converts the two FBX sources of Map1_River that have no GLB yet into one GLB per mesh node (CONTRACTS_V10 §1 conventions:
// metres, pivot at base centre, one placeable model per id). Browser job (three FBXLoader + GLTFExporter, same page as
// pipeline/assets/river_split.mjs, which is reused unchanged):
//   node tools/lane.mjs -- node pipeline/scene/river_layout_split.mjs
// Ids: lay_NNN (Assets/_Game/Art/Mesh/Lumber/Layout_Level1.fbx), tm2_NNN (Assets/_Game/Art/Mesh/Lumber/TreeM2.fbx).
// Appends to data/models/index.json and data/river_library.json (append only, existing ids are never touched) and writes
// pipeline/scene/river_layout_info.json. Materials: palette (M_Color 3) for every part, as the scenery pieces do.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from '../../tools/browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const UNITY = 'C:/prj/LumberCity_Tool';
const MODELS = path.join(ROOT, 'data/models');
const LIB = path.join(ROOT, 'data/river_library.json');
const INFO = path.join(HERE, 'river_layout_info.json');
const ASSETS_DIR = path.join(ROOT, 'pipeline/assets'); // shared browser page + three.js install
const MIME = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.fbx': 'application/octet-stream' };
const PAGE = '<!doctype html><script type="importmap">{"imports":{"three":"/lib/three/build/three.module.js","three/addons/":"/lib/three/examples/jsm/"}}</script><script type="module" src="/river_split_page.mjs"></script>';

const JOBS = [
  { src: 'Assets/_Game/Art/Mesh/Lumber/Layout_Level1.fbx', prefix: 'lay', cat: 'ground', note: 'Map1_River layout (Layout_Level1.fbx) part; palette UV (M_Color 3) for all parts; Sông uses Warter.mat (water)' },
  { src: 'Assets/_Game/Art/Mesh/Lumber/TreeM2.fbx', prefix: 'tm2', cat: 'nature', note: 'Map1_River tree M2 part (TreeM2.fbx, Tree_M2_* prefabs); palette UV (M_Color 3)' },
];

function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (u === '/') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(PAGE); }
      let file = null;
      if (u === '/river_split_page.mjs') file = path.join(ASSETS_DIR, 'river_split_page.mjs');
      else if (u.startsWith('/lib/three/')) file = path.join(ASSETS_DIR, 'node_modules/three', u.slice('/lib/three/'.length));
      else if (u.startsWith('/src/')) { const p = path.resolve(UNITY, u.slice(5)); if (p.startsWith(path.join(UNITY, 'Assets') + path.sep)) file = p; }
      if (!file || !fs.existsSync(file)) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

async function main() {
  const srv = await serve();
  const port = srv.address().port;
  const browser = await launchBrowser();
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('[page error]', e.message));
  await page.goto(`http://127.0.0.1:${port}/`);
  await page.waitForFunction(() => window.splitReady === true, null, { timeout: 60000 });
  const info = fs.existsSync(INFO) ? JSON.parse(fs.readFileSync(INFO, 'utf8')) : {};
  const index = JSON.parse(fs.readFileSync(path.join(MODELS, 'index.json'), 'utf8'));
  const lib = JSON.parse(fs.readFileSync(LIB, 'utf8'));
  const mj = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/materials.json'), 'utf8'));
  for (const job of JOBS) {
    const t0 = Date.now();
    const res = await page.evaluate((u) => window.splitFbx(u), `http://127.0.0.1:${port}/src/${job.src}`);
    const pieces = [];
    res.pieces.forEach((p, i) => {
      const id = `${job.prefix}_${String(i + 1).padStart(3, '0')}`;
      fs.writeFileSync(path.join(MODELS, id + '.glb'), Buffer.from(p.glb, 'base64'));
      const bytes = fs.statSync(path.join(MODELS, id + '.glb')).size;
      const e = { id, cat: job.cat, unity: job.src, source: `${job.src}#${p.node}`, note: job.note, file: `data/models/${id}.glb`, bytes, meshCount: 1, verts: p.verts, tris: p.tris, unitScaleFactor: 100, appliedScale: 1, space: 'unity', clips: [], bounds: { size: p.size }, uv0: p.hasUV };
      index.models = index.models.filter((x) => x.id !== id).concat([e]);
      if (!lib.find((x) => x.id === id)) lib.push({ id, name: { vi: p.node, en: p.node }, category: job.cat === 'nature' ? 'nature' : 'ground', model: id, materials: ['M_Color 3'], thumb: null, size: p.size, source: `${job.src}#${p.node}`, offset: p.offset, bytes });
      mj.glbMaterialMap[id] = { '*': 'M_Color 3' };
      pieces.push({ id, node: p.node, bytes, tris: p.tris, size: p.size, offset: p.offset });
    });
    info[job.prefix] = { src: job.src, nodeCount: res.nodeCount, pieces: pieces.length, unit: res.unit, ms: Date.now() - t0, pieces };
    console.log(`${job.src}: ${pieces.length} parts from ${res.nodeCount} mesh nodes, ${Date.now() - t0} ms`);
  }
  fs.writeFileSync(path.join(MODELS, 'index.json'), JSON.stringify(index, null, 1));
  fs.writeFileSync(LIB, JSON.stringify(lib, null, 2));
  fs.writeFileSync(path.join(ROOT, 'data/materials.json'), JSON.stringify(mj, null, 1));
  fs.writeFileSync(INFO, JSON.stringify(info, null, 1));
  await browser.close();
  srv.close();
}
main().catch((e) => { console.error(e); process.exit(1); });
