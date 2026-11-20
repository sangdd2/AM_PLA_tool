#!/usr/bin/env node
// SCENE-R7 (CONTRACTS_V13 §3): the conveyor frame of the three scene conveyors (Asset_Map001/Conveyor_ ... sau khi nâng cấp/
// Creativemodel.110, mesh Creative_Mesh.fbx node Creativemodel.110, material M_Color 3) as data/models/conv_frame.glb.
// Browser job (the same page as river_split.mjs): node pipeline/scene/river_conveyor_split.mjs
// Writes data/models/conv_frame.glb (pivot at base centre, metres), appends data/models/index.json (append only), sets
// materials.json glbMaterialMap.conv_frame = M_Color 3, and pipeline/scene/river_conveyor_info.json (offset = base centre
// in the FBX space: the placement adds R*S*offset, see river_runtime_sync / river_level).
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from '../../tools/browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const UNITY = 'C:/prj/LumberCity_Tool';
const MODELS = path.join(ROOT, 'data/models');
const ASSETS_DIR = path.join(ROOT, 'pipeline/assets');
const SRC = 'Assets/Creative/Creative_Mesh.fbx';
const NODE = 'Creativemodel.110';
const ID = 'conv_frame';
const MIME = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.fbx': 'application/octet-stream' };
const PAGE = '<!doctype html><script type="importmap">{"imports":{"three":"/lib/three/build/three.module.js","three/addons/":"/lib/three/examples/jsm/"}}</script><script type="module" src="/river_split_page.mjs"></script>';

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
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    page.on('pageerror', (e) => console.error('[page error]', e.message));
    await page.goto(`http://127.0.0.1:${srv.address().port}/`);
    await page.waitForFunction(() => window.splitReady === true, null, { timeout: 60000 });
    const res = await page.evaluate((u) => window.splitFbx(u), `http://127.0.0.1:${srv.address().port}/src/${SRC}`);
    const piece = res.pieces.find((p) => p.node === NODE.replace(/\./g, '')); // FBXLoader drops dots from node names
    if (!piece) throw new Error(`node ${NODE} not in ${SRC}: ${res.pieces.map((p) => p.node).join(',')}`);
    fs.writeFileSync(path.join(MODELS, ID + '.glb'), Buffer.from(piece.glb, 'base64'));
    const bytes = fs.statSync(path.join(MODELS, ID + '.glb')).size;
    const index = JSON.parse(fs.readFileSync(path.join(MODELS, 'index.json'), 'utf8'));
    const entry = { id: ID, cat: 'belt', unity: SRC, source: `${SRC}#${NODE}`, note: 'Conveyor frame of the scene conveyors (Conveyor_ Máy cưa N_ sau khi nâng cấp / Creativemodel.110), palette M_Color 3 (SCENE-R7)',
      file: `data/models/${ID}.glb`, bytes, meshCount: 1, verts: piece.verts, tris: piece.tris, unitScaleFactor: 100, appliedScale: 1, space: 'unity', clips: [], bounds: { size: piece.size }, uv0: piece.hasUV };
    index.models = index.models.filter((x) => x.id !== ID).concat([entry]);
    fs.writeFileSync(path.join(MODELS, 'index.json'), JSON.stringify(index, null, 1));
    const mj = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/materials.json'), 'utf8'));
    mj.glbMaterialMap[ID] = { '*': 'M_Color 3' };
    fs.writeFileSync(path.join(ROOT, 'data/materials.json'), JSON.stringify(mj, null, 1));
    fs.writeFileSync(path.join(HERE, 'river_conveyor_info.json'), JSON.stringify({ src: SRC, node: NODE, id: ID, bytes, offset: piece.offset, size: piece.size, tris: piece.tris, unitScaleFactor: res.unit, materials: piece.materials }, null, 1));
    console.log(`${ID}: ${bytes} B, size ${piece.size.join(' x ')}, offset ${piece.offset.join(',')}`);
  } finally {
    await browser.close();
    srv.close();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
