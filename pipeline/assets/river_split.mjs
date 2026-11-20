#!/usr/bin/env node
// Splits composite Unity FBX files into one GLB per mesh node (river library parts, CONTRACTS_V10 §1). Browser job:
//   node tools/lane.mjs -- node pipeline/assets/river_split.mjs [--only=cr,tp]
// Writes data/models/<prefix>_NNN.glb, appends to data/models/index.json and data/materials.json (append only),
// and records pipeline/assets/river_split_info.json. Inputs are read-only from C:/prj/LumberCity_Tool/Assets.
// Browser side: river_split_page.mjs (three FBXLoader + GLTFExporter).
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from '../../tools/browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const UNITY = 'C:/prj/LumberCity_Tool';
const MODELS = path.join(ROOT, 'data/models');
const INFO = path.join(HERE, 'river_split_info.json');

// prefix -> id `${prefix}_NNN` in FBX node order (mesh nodes with triangles).
const JOBS = [
  { src: 'Assets/Creative/Asset_new.fbx', prefix: 'cr', note: 'Creative kit (embedded materials, FBX colour)' },
  { src: 'Assets/3D/Assets_Map.fbx', prefix: 'tp', note: 'Scene props (goc_cay, rocks); same file as _Game/Art/Mesh/Assets_Map.fbx; palette UV (M_Color 3)' },
];
const only = process.argv.find((a) => a.startsWith('--only='));
const OFFSETS_ONLY = process.argv.includes('--offsets-only'); // re-measure base-centre offsets without rewriting GLBs
const ONLY = only ? new Set(only.slice(7).split(',')) : null;

const MIME = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.fbx': 'application/octet-stream' };
const PAGE = '<!doctype html><script type="importmap">{"imports":{"three":"/lib/three/build/three.module.js","three/addons/":"/lib/three/examples/jsm/"}}</script><script type="module" src="/river_split_page.mjs"></script>';
function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (u === '/') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(PAGE); }
      let file = null;
      if (u === '/river_split_page.mjs') file = path.join(HERE, 'river_split_page.mjs');
      else if (u.startsWith('/lib/three/')) file = path.join(HERE, 'node_modules/three', u.slice('/lib/three/'.length));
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
  const mj = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/materials.json'), 'utf8'));
  for (const job of JOBS) {
    if (ONLY && !ONLY.has(job.prefix)) continue;
    const t0 = Date.now();
    const res = await page.evaluate((u) => window.splitFbx(u), `http://127.0.0.1:${port}/src/${job.src}`);
    const pieces = [];
    res.pieces.forEach((p, i) => {
      const id = `${job.prefix}_${String(i + 1).padStart(3, '0')}`;
      if (!OFFSETS_ONLY) fs.writeFileSync(path.join(MODELS, id + '.glb'), Buffer.from(p.glb, 'base64'));
      const bytes = fs.statSync(path.join(MODELS, id + '.glb')).size;
      const fbxMaps = {};
      for (const m of p.materials) {
        // Creative Material.001 samples T_color_palettes_3.tga (palette UV, same as tree props): Unity M_Color 3
        fbxMaps[m.name] = job.prefix === "cr" && m.name === "Material.001" ? "M_Color 3" : `CR ${m.name}`;
        if (job.prefix === 'cr' && m.name !== 'Material.001' && !mj.materials.find((x) => x.name === `CR ${m.name}`)) {
          mj.materials.push({ name: `CR ${m.name}`, unity: `${job.src} (embedded ${m.name})`, shader: 'embedded', shaderClass: 'lit', renderMode: 'opaque', color: m.color, alpha: 1, texture: null, usedBy: {}, shading: { shader: 'embedded', color: m.color, map: false, kind: 'lambert' } });
        }
      }
      mj.glbMaterialMap[id] = job.prefix === 'tp' ? { '*': 'M_Color 3' } : { '*': null, ...fbxMaps };
      const e = { id, cat: job.prefix === 'cr' ? 'creative' : 'scenery', unity: job.src, source: `${job.src}#${p.node}`, note: job.note, file: `data/models/${id}.glb`, bytes, meshCount: 1, verts: p.verts, tris: p.tris, unitScaleFactor: 100, appliedScale: 1, space: 'unity', clips: [], bounds: { size: p.size }, uv0: p.hasUV };
      index.models = index.models.filter((x) => x.id !== id).concat([e]);
      pieces.push({ id, node: p.node, bytes, tris: p.tris, size: p.size, offset: p.offset, materials: p.materials });
    });
    info[job.prefix] = { src: job.src, nodeCount: res.nodeCount, pieces: pieces.length, unit: res.unit, ms: Date.now() - t0, pieces };
    console.log(`${job.src}: ${pieces.length} parts from ${res.nodeCount} mesh nodes, ${pieces.reduce((a, p) => a + p.bytes, 0)} bytes, ${Date.now() - t0} ms`);
  }
  fs.writeFileSync(path.join(MODELS, 'index.json'), JSON.stringify(index, null, 1));
  fs.writeFileSync(path.join(ROOT, 'data/materials.json'), JSON.stringify(mj, null, 1));
  fs.writeFileSync(INFO, JSON.stringify(info, null, 1));
  await browser.close();
  srv.close();
}
main().catch((e) => { console.error(e); process.exit(1); });
