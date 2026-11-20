#!/usr/bin/env node
// Slot: Assets/Creative/Slot.prefab as one placeable model (data/models/Slot.glb, index id "Slot"). Browser job:
//   node tools/lane.mjs -- node pipeline/assets/slot_prefab.mjs
// The prefab = Asset_Slot.fbx instance (root "Output (1)", scale 0.4, rotation (90, 0, -138)) with
//   Plane.002 (Asset_Slot mesh, material Grey) and the added child Plane.005 (1) (Layout_Level0 mesh = sawmill_layout|Plane.005,
//   local pos (0, 0, -0.16), rot (-90, 0, 0), scale 1.5, material M_Color 3).
// Geometry is placed exactly as the runtime draws scene nodes (world.js: unityTRS + env meshMatrices + bank.meshParts),
// then expressed in GLB space (addNode puts a whole GLB under Ry(180)). Baked: root Rx(90) + scale 0.4 + both children.
// Not baked: the root yaw 138 deg and position (-14.15, 0.5, -52.08); rotation (90,0,-138) = Ry(138)·Rx(90), so a node
// at Unity rot Ry(138) reproduces the prefab. Writes Slot.glb, index.json entry, materials.json glbMaterialMap.Slot.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from '../../tools/browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const MODELS = path.join(ROOT, 'data/models');
const ID = 'Slot';

// Slot.prefab values (YAML, Unity local TRS: pos, quaternion xyzw, scale)
export const PREFAB = {
  root: { pos: [-14.15, 0.5, -52.08], rot: [0.2534042, 0.66014117, -0.66014117, 0.25340423], scale: [0.4000001, 0.4, 0.40000013] },
  bakedRoot: { rot: [0.70710678, 0, 0, 0.70710678], scale: [0.4000001, 0.4, 0.40000013] }, // Rx(90) of the FBX root, yaw left to placement
  yawDeg: 138,
  children: [
    { name: 'Plane.002', model: 'slot_asset', node: 'Plane.002', material: 'Grey', pos: [0, 0, 0], rot: [0, 0, 0, 1], scale: [1, 1, 1] },
    { name: 'Plane.005 (1)', model: 'sawmill_layout', node: 'Plane.005', material: 'M_Color 3', pos: [-0, -0, -0.16],
      rot: [-0.70710707, -0.00000038967312, 0.00000015823586, 0.7071066], scale: [1.5, 1.5, 1.5] },
  ],
};

const PAGE_JS = `
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { loadAssets } from '/src/runtime/assets.js';
import { unityTRS } from '/src/runtime/world.js';
window.bake = async (P) => {
  const get = async (u) => new Uint8Array(await (await fetch(u)).arrayBuffer());
  const env = await (await fetch('/data/env.json')).json();
  const materials = await (await fetch('/data/materials.json')).json();
  const models = {};
  for (const c of P.children) models[c.model] ??= await get('/data/models/' + c.model + '.glb');
  const bank = await loadAssets({ models, materials, textures: {}, index: { models: [] } });
  const root = new THREE.Group(); root.name = P.id;
  const top = unityTRS([0, 0, 0], P.bakedRoot.rot, P.bakedRoot.scale);
  const unflip = new THREE.Matrix4().makeRotationY(Math.PI).invert();
  const out = [];
  for (const c of P.children) {
    const M = new THREE.Matrix4().fromArray(env.graph.meshMatrices[c.model + '|' + c.node]);
    const parts = bank.meshParts(c.model, c.node);
    if (!parts.length) throw new Error('no mesh ' + c.model + '|' + c.node);
    const mat = new THREE.MeshLambertMaterial({ name: c.material });
    for (const p of parts) {
      const g = new THREE.BufferGeometry();
      for (const [k, a] of Object.entries(p.geometry.attributes)) { // dequantised floats (exporter-safe)
        const f = new Float32Array(a.count * a.itemSize);
        for (let i = 0; i < a.count; i++) for (let j = 0; j < a.itemSize; j++) f[i * a.itemSize + j] = a.getComponent(i, j);
        g.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize));
      }
      if (p.geometry.index) g.setIndex(Array.from(p.geometry.index.array));
      const m = unflip.clone().multiply(top).multiply(unityTRS(c.pos, c.rot, c.scale)).multiply(M).multiply(p.matrix);
      g.applyMatrix4(m);
      if (m.determinant() < 0) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } }
      g.computeBoundingBox();
      const mesh = new THREE.Mesh(g, mat); mesh.name = c.name;
      root.add(mesh);
      out.push({ name: c.name, verts: g.attributes.position.count, tris: (g.index ? g.index.count : g.attributes.position.count) / 3, det: m.determinant() });
    }
  }
  const box = new THREE.Box3().setFromObject(root);
  const glb = await new GLTFExporter().parseAsync(root, { binary: true });
  let s = ''; const b = new Uint8Array(glb); for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return { glb: btoa(s), parts: out, min: box.min.toArray(), max: box.max.toArray() };
};
window.bakeReady = true;
`;

const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json' };
const PAGE = '<!doctype html><script type="importmap">{"imports":{"three":"/lib/three/build/three.module.js","three/examples/jsm/":"/lib/three/examples/jsm/"}}</script><script type="module" src="/page.mjs"></script>';
function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (u === '/') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(PAGE); }
      if (u === '/page.mjs') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(PAGE_JS); }
      let file = null;
      if (u.startsWith('/lib/three/')) file = path.join(ROOT, 'node_modules/three', u.slice('/lib/three/'.length));
      else if (u.startsWith('/src/') || u.startsWith('/data/')) { const p = path.resolve(ROOT, u.slice(1)); if (p.startsWith(ROOT + path.sep)) file = p; }
      if (!file || !fs.existsSync(file)) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const srv = await serve();
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    page.on('pageerror', (e) => console.error('[page error]', e.message));
    await page.goto(`http://127.0.0.1:${srv.address().port}/`);
    await page.waitForFunction(() => window.bakeReady === true, null, { timeout: 60000 });
    const r = await page.evaluate((P) => window.bake(P), { ...PREFAB, id: ID });
    const file = path.join(MODELS, ID + '.glb');
    fs.writeFileSync(file, Buffer.from(r.glb, 'base64'));
    const size = r.max.map((v, i) => +(v - r.min[i]).toFixed(4));
    const ix = JSON.parse(fs.readFileSync(path.join(MODELS, 'index.json'), 'utf8'));
    const entry = { id: ID, cat: 'slot', unity: 'Assets/Creative/Slot.prefab', guid: 'ad1f49a13d88f7344b5a461283397f33',
      note: 'Slot.prefab: Plane.002 (Grey) + Plane.005 (1) corners (M_Color 3); root Rx90 + scale 0.4 baked, place at Unity rot Ry(138) to match the prefab',
      file: `data/models/${ID}.glb`, bytes: fs.statSync(file).size, meshCount: r.parts.length,
      verts: r.parts.reduce((a, p) => a + p.verts, 0), tris: r.parts.reduce((a, p) => a + p.tris, 0),
      bounds: { min: r.min.map((v) => +v.toFixed(4)), max: r.max.map((v) => +v.toFixed(4)), size }, unitScaleFactor: 100, appliedScale: 1, clips: [] };
    ix.models = ix.models.filter((m) => m.id !== ID).concat([entry]);
    fs.writeFileSync(path.join(MODELS, 'index.json'), JSON.stringify(ix, null, 1));
    const mj = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/materials.json'), 'utf8'));
    mj.glbMaterialMap[ID] = { Grey: 'Grey', 'M_Color 3': 'M_Color 3', '*': 'Grey' };
    fs.writeFileSync(path.join(ROOT, 'data/materials.json'), JSON.stringify(mj, null, 1));
    console.log(`${ID}.glb: ${entry.bytes} B, ${entry.tris} tris, size ${size.join(' x ')} m`, JSON.stringify(r.parts));
  } finally { await browser.close(); srv.close(); }
}
