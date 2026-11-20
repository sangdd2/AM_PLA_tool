#!/usr/bin/env node
// Map_2 water bank-distance bake (docs/MAP2.md "Water"). Needs a built dist (node build/build.mjs) and a Chromium/Edge (tools/browser.mjs).
// Renders the Map_2 terrain (material "M_Terrain_Lumber2 M2") top-down in the studio viewport; where the terrain does not cover the water
// quad (Plane.039) is river. A distance transform of that mask gives metres to the nearest bank, stored as an 8-bit webp
// (data/textures/t_map2_water_bank.webp) and referenced by material "Warter M2" (texture + water {origin,size,maxD,flow}) in map2.json.
//   node pipeline/scene/bake_water_map2.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { launchBrowser, openPage } from '../../tools/browser.mjs';
import { waitStudio } from '../../tools/tests/editor_util.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const N = 2048, MAXD = 8, TEX = 'data/textures/t_map2_water_bank.webp';
const hard = setTimeout(() => { console.error('HARD TIMEOUT'); process.exit(2); }, 240000);
const browser = await launchBrowser();
let r;
try {
  const { page } = await openPage(browser, pathToFileURL(path.join(ROOT, 'dist/LumberCityStudio.html')).href, { width: 1000, height: 800 });
  await waitStudio(page);
  await page.evaluate(() => window.__studio.setMap('map2'));
  await page.waitForTimeout(3000);
  r = await page.evaluate((N) => {
    const vp = window.__vp, sc = vp.scene;
    let water = null; const land = [];
    sc.traverse((o) => { if (!o.isMesh || !o.material) return; const n = o.material.name || ''; if (n === 'Warter M2') water = o; else if (n === 'M_Terrain_Lumber2 M2') land.push(o); });
    if (!water || !land.length) throw new Error('water/terrain mesh not found');
    water.updateWorldMatrix(true, false); water.geometry.computeBoundingBox();
    const bb = water.geometry.boundingBox, M = water.matrixWorld;
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const x of [bb.min.x, bb.max.x]) for (const z of [bb.min.z, bb.max.z]) { const v = bb.min.clone().set(x, 0, z).applyMatrix4(M); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z); }
    // the quad is far larger than the visible river: bake the part inside the terrain's extent
    let lx0 = 1e9, lx1 = -1e9, lz0 = 1e9, lz1 = -1e9;
    for (const o of land) { o.updateWorldMatrix(true, false); o.geometry.computeBoundingBox(); const b2 = o.geometry.boundingBox;
      for (const x of [b2.min.x, b2.max.x]) for (const y of [b2.min.y, b2.max.y]) for (const z of [b2.min.z, b2.max.z]) { const v = b2.min.clone().set(x, y, z).applyMatrix4(o.matrixWorld); lx0 = Math.min(lx0, v.x); lx1 = Math.max(lx1, v.x); lz0 = Math.min(lz0, v.z); lz1 = Math.max(lz1, v.z); } }
    x0 = Math.max(x0, lx0); x1 = Math.min(x1, lx1); z0 = Math.max(z0, lz0); z1 = Math.min(z1, lz1);
    const size = Math.max(x1 - x0, z1 - z0) + 8, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const e = M.elements, ax = (v) => { const l = Math.hypot(v[0], v[2]) || 1; return [v[0] / l, v[2] / l]; };
    const flow = ax([e[8], e[9], e[10]]); // local Z of the quad (its long side), world XZ
    const hidden = []; sc.children.forEach((c) => { hidden.push([c, c.visible]); c.visible = false; });
    const keep = new Set(); land.forEach((o) => { for (let p = o; p; p = p.parent) keep.add(p); });
    sc.traverse((o) => { if (keep.has(o)) { o.visible = true; } else if (o.isMesh) { hidden.push([o, o.visible]); o.visible = false; } });
    for (const o of land) o.visible = true;
    const bg = sc.background, ov = sc.overrideMaterial; sc.background = null;
    // the river bed lies below the water surface: land = terrain fragments at or above it
    const wy = M.elements[13], om = new land[0].material.constructor({ color: 0x000000, emissive: 0xffffff });
    om.onBeforeCompile = (sh) => { sh.vertexShader = 'varying float vWY;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWY = (modelMatrix * vec4(transformed, 1.0)).y;');
      sh.fragmentShader = 'varying float vWY;\n' + sh.fragmentShader.replace('void main() {', 'void main() {\n if (vWY < ' + (wy + 0.02).toFixed(4) + ') discard;'); };
    sc.overrideMaterial = om;
    const R = vp.renderer, oc = R.getClearColor(new (bg.constructor)()), oa = R.getClearAlpha();
    R.setClearColor(0x000000, 1); R.setPixelRatio(1); R.setSize(N, N, false);
    const cam = vp.ortho, h = size / 2; const sv = [cam.left, cam.right, cam.top, cam.bottom, cam.near, cam.far];
    cam.left = -h; cam.right = h; cam.top = h; cam.bottom = -h; cam.near = 0.1; cam.far = 1000; cam.position.set(cx, 300, cz); cam.rotation.set(-Math.PI / 2, 0, 0); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    R.render(sc, cam);
    const url = R.domElement.toDataURL('image/png');
    sc.overrideMaterial = ov; sc.background = bg; R.setClearColor(oc, oa);
    [cam.left, cam.right, cam.top, cam.bottom, cam.near, cam.far] = sv; cam.updateProjectionMatrix();
    for (const [o, v] of hidden) o.visible = v;
    vp.resize(); vp.dirty = true;
    return { url, origin: [cx - h, cz - h], size, flow };
  }, N);
} finally { await browser.close(); clearTimeout(hard); }

const png = Buffer.from(r.url.split(',')[1], 'base64');
const { data } = await sharp(png).greyscale().raw().toBuffer({ resolveWithObject: true });
const landMask = new Uint8Array(N * N).map((_, i) => (data[i] > 127 ? 1 : 0));
// exact euclidean distance (Felzenszwalb) to the nearest land pixel
const INF = 1e20;
function edt1(f, n, d, v, z) { let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
  for (let q = 1; q < n; q++) { let s; for (;;) { const p = v[k]; s = ((f[q] + q * q) - (f[p] + p * p)) / (2 * q - 2 * p); if (s > z[k]) break; k--; } k++; v[k] = q; z[k] = s; z[k + 1] = INF; }
  k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) ** 2 + f[v[k]]; } }
const g = new Float64Array(N * N).map((_, i) => (landMask[i] ? 0 : INF));
const f = new Float64Array(N), d = new Float64Array(N), v = new Int32Array(N), z = new Float64Array(N + 1);
for (let x = 0; x < N; x++) { for (let y = 0; y < N; y++) f[y] = g[y * N + x]; edt1(f, N, d, v, z); for (let y = 0; y < N; y++) g[y * N + x] = d[y]; }
for (let y = 0; y < N; y++) { for (let x = 0; x < N; x++) f[x] = g[y * N + x]; edt1(f, N, d, v, z); for (let x = 0; x < N; x++) g[y * N + x] = d[x]; }
const px = r.size / N, out = Buffer.alloc(N * N);
let water = 0;
for (let i = 0; i < N * N; i++) { const m = Math.min(Math.sqrt(g[i]) * px, MAXD); out[i] = landMask[i] ? 0 : Math.max(1, Math.round(m / MAXD * 255)); water += landMask[i] ? 0 : 1; }
await sharp(out, { raw: { width: N, height: N, channels: 1 } }).webp({ lossless: true }).toFile(path.join(ROOT, TEX));
const f2 = path.join(ROOT, 'data/maps/map2/map2.json'), b = JSON.parse(fs.readFileSync(f2, 'utf8'));
const w = b.materials.find((m) => m.name === 'Warter M2');
w.texture = { unity: 'baked: Map_2 terrain top-down mask -> distance to bank', tiling: [1, 1], offset: [0, 0], file: TEX };
w.water = { origin: r.origin.map((x) => +x.toFixed(3)), size: +r.size.toFixed(3), maxD: MAXD, flow: r.flow.map((x) => +x.toFixed(4)) };
b.textures = [...new Set([...(b.textures || []), TEX])];
fs.writeFileSync(path.join(ROOT, 'data/maps/map2/water_bank.json'), JSON.stringify({ texture: w.texture, water: w.water }, null, 1)); // kept by build_map2.mjs --step terrain
fs.writeFileSync(f2, JSON.stringify(b));
console.log('bank map', TEX, fs.statSync(path.join(ROOT, TEX)).size, 'bytes; water px', water, 'of', N * N, JSON.stringify(w.water));
