#!/usr/bin/env node
// Map_3 water bank-distance bake (same mechanism as bake_water_map2.mjs; docs/MAP3.md "Water foam"). Needs the built dist
// (node build/build.mjs, not rebuilt here) and a Chromium/Edge (tools/browser.mjs). The two 'Warter 1' meshes are not flat (lake y 8.12 +
// sloped chute + river y -0.78), so per-pixel world heights of the topmost water and land are rendered; bank = land above the water there,
// river = water that is not bank; a distance transform gives metres from each river pixel to the nearest BANK pixel (open space / quad edge
// / waterfall step are not bank), stored as an 8-bit webp (data/textures/t_map3_water_bank.webp) and referenced
// by material 'Warter 1' (texture + water {origin,size,maxD,flow}) in data/maps/map3/map3.json. Map_1/Map_2 are never touched.
// Idempotent. Re-run AFTER build_map3.mjs / map3_flow.mjs (they rewrite map3.json and drop these fields).
//   node pipeline/scene/bake_water_map3.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { launchBrowser, openPage } from '../../tools/browser.mjs';
import { waitStudio } from '../../tools/tests/editor_util.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const N = 2048, MAXD = 8, TEX = 'data/textures/t_map3_water_bank.webp', WATER = 'Warter 1';
const LAND_RE = '^M_(Terrain|Color 3)', SHADOW_RE = 'shadow only';
const hard = setTimeout(() => { console.error('HARD TIMEOUT'); process.exit(2); }, 240000);
const browser = await launchBrowser();
let r;
try {
  const { page } = await openPage(browser, pathToFileURL(path.join(ROOT, 'dist/LumberCityStudio.html')).href, { width: 1000, height: 800 });
  await waitStudio(page);
  await page.evaluate(() => window.__studio.setMap('map3'));
  await page.waitForTimeout(3000);
  r = await page.evaluate(({ N, WATER, LAND_RE, SHADOW_RE }) => {
    const vp = window.__vp, sc = vp.scene, landRe = new RegExp(LAND_RE), shadowRe = new RegExp(SHADOW_RE);
    const water = [], land = [];
    sc.traverse((o) => { if (!o.isMesh || !o.material) return; const n = o.material.name || '';
      if (n === WATER) water.push(o); else if (landRe.test(n) && !shadowRe.test(n)) land.push(o); });
    if (!water.length || !land.length) throw new Error('water/land meshes not found');
    const box = (o) => { o.updateWorldMatrix(true, false); o.geometry.computeBoundingBox(); const bb = o.geometry.boundingBox, M = o.matrixWorld;
      const b = { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 };
      for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) {
        const v = bb.min.clone().set(x, y, z).applyMatrix4(M); b.x0 = Math.min(b.x0, v.x); b.x1 = Math.max(b.x1, v.x); b.z0 = Math.min(b.z0, v.z); b.z1 = Math.max(b.z1, v.z); }
      return b; };
    const wb = water.map((o) => ({ o, b: box(o), M: o.matrixWorld.elements.slice() }));
    // square frame over the union of all water footprints
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const w of wb) { x0 = Math.min(x0, w.b.x0); x1 = Math.max(x1, w.b.x1); z0 = Math.min(z0, w.b.z0); z1 = Math.max(z1, w.b.z1); }
    const size = Math.max(x1 - x0, z1 - z0) + 8, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    // flow axis = long side of the widest quad (world XZ); the caller fixes the sign from river.paths
    const area = (b) => (b.x1 - b.x0) * (b.z1 - b.z0);
    const wide = wb.reduce((a, b) => (area(b.b) > area(a.b) ? b : a));
    const e = wide.M, lx = Math.hypot(e[0], e[2]), lz = Math.hypot(e[8], e[10]);
    const flow = lx >= lz ? [e[0] / lx, e[2] / lx] : [e[8] / lz, e[10] / lz];
    // hide everything, then show the chosen meshes and their (originally visible) ancestors
    const prev = new Map(); sc.traverse((o) => prev.set(o, o.visible));
    const showOnly = (list) => { for (const o of prev.keys()) o.visible = false;
      for (const m of list) { if (!prev.get(m)) continue; for (let p = m; p; p = p.parent) if (prev.get(p)) p.visible = true; } };
    const bg = sc.background, ov = sc.overrideMaterial; sc.background = null;
    const R = vp.renderer, Col = land[0].material.color.constructor, oc = R.getClearColor(new Col()), oa = R.getClearAlpha();
    const cam = vp.ortho, h = size / 2, sv = [cam.left, cam.right, cam.top, cam.bottom, cam.near, cam.far];
    cam.left = -h; cam.right = h; cam.top = h; cam.bottom = -h; cam.near = 0.1; cam.far = 1000; cam.position.set(cx, 300, cz); cam.rotation.set(-Math.PI / 2, 0, 0); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    R.setClearColor(0x000000, 1); R.setPixelRatio(1); R.setSize(N, N, false);
    // Map_3's water meshes are not flat (Plane.021 = lake at y 8.12 + a sloped waterfall chute down to y -2.31; its object origin y 2.91 is
    // misleading), so heights are baked per pixel: world y of the topmost water / land surface, 16 bit in R,G (B = 255 where covered).
    const Mat = land[0].material.constructor, enc = [];
    const hm = () => { const om = new Mat({ color: 0x000000, emissive: 0x000000 });
      om.onBeforeCompile = (sh) => { sh.vertexShader = 'varying float vWY;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWY = (modelMatrix * vec4(transformed, 1.0)).y;');
        sh.fragmentShader = 'varying float vWY;\n' + sh.fragmentShader.replace('#include <dithering_fragment>', 'float t_ = clamp((vWY + 64.0) / 128.0, 0.0, 1.0) * 65535.0; float hi_ = floor(t_ / 256.0); gl_FragColor = vec4(hi_ / 255.0, (t_ - hi_ * 256.0) / 255.0, 1.0, 1.0);'); };
      return om; };
    showOnly(water.map((o) => o)); sc.overrideMaterial = hm(); R.render(sc, cam); enc.push(R.domElement.toDataURL('image/png'));
    showOnly(land); sc.overrideMaterial = hm(); R.render(sc, cam); enc.push(R.domElement.toDataURL('image/png'));
    sc.overrideMaterial = ov; sc.background = bg; R.setClearColor(oc, oa);
    [cam.left, cam.right, cam.top, cam.bottom, cam.near, cam.far] = sv; cam.updateProjectionMatrix();
    for (const [o, v] of prev) o.visible = v;
    vp.resize(); vp.dirty = true;
    return { W: enc[0], L: enc[1], aa: R.getContext().getContextAttributes().antialias, wb: wb.map((w) => w.b), origin: [cx - h, cz - h], size, flow, landN: land.length, waterN: water.length };
  }, { N, WATER, LAND_RE, SHADOW_RE });
} finally { await browser.close(); clearTimeout(hard); }

// node side: decode the per-pixel heights. river = water px whose topmost land is not above the water surface (+2 cm); bank = land
// above the water surface. A land px with no water under it is bank too; a px with neither water nor land is NOT a bank (the quad
// edge / waterfall step must not read as bank, that was the white strip at the waterfall).
const dec = async (url) => sharp(Buffer.from(url.split(',')[1], 'base64')).removeAlpha().raw().toBuffer();
const Wb = await dec(r.W), Lb = await dec(r.L), hy = (B, i) => ((B[i * 3] * 256 + B[i * 3 + 1]) / 65535) * 128 - 64;
if (process.env.BAKE_DUMP) for (const [k, u] of [['W', r.W], ['L', r.L]]) fs.writeFileSync(path.join(process.env.BAKE_DUMP, k + '.png'), Buffer.from(u.split(',')[1], 'base64'));
const river = new Uint8Array(N * N), bank = new Uint8Array(N * N); let wPx = 0;
for (let i = 0; i < N * N; i++) {
  const w = Wb[i * 3 + 2] > 127, l = Lb[i * 3 + 2] > 127;
  if (w) wPx++;
  if (l && (!w || hy(Lb, i) > hy(Wb, i) + 0.02)) bank[i] = 1; else if (w) river[i] = 1;
}
const perCluster = [{ waterPx: wPx, riverPx: river.reduce((a, c) => a + c, 0), bankPx: bank.reduce((a, c) => a + c, 0) }];
// exact euclidean distance (Felzenszwalb) from every river pixel to the nearest bank (non-river) pixel
const INF = 1e20;
function edt1(f, n, d, v, z) { let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
  for (let q = 1; q < n; q++) { let s; for (;;) { const p = v[k]; s = ((f[q] + q * q) - (f[p] + p * p)) / (2 * q - 2 * p); if (s > z[k]) break; k--; } k++; v[k] = q; z[k] = s; z[k + 1] = INF; }
  k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) ** 2 + f[v[k]]; } }
const f = new Float64Array(N), d = new Float64Array(N), v = new Int32Array(N), z = new Float64Array(N + 1);
const edt = (init) => { const g = new Float64Array(N * N).map((_, i) => init(i));
  for (let x = 0; x < N; x++) { for (let y = 0; y < N; y++) f[y] = g[y * N + x]; edt1(f, N, d, v, z); for (let y = 0; y < N; y++) g[y * N + x] = d[y]; }
  for (let y = 0; y < N; y++) { for (let x = 0; x < N; x++) f[x] = g[y * N + x]; edt1(f, N, d, v, z); for (let x = 0; x < N; x++) g[y * N + x] = d[x]; }
  return g; };
const g = edt((i) => (bank[i] ? 0 : INF));   // px from every pixel to the nearest bank (land above the water)
// FOAM_SCALE: the shader draws foam ~2.4 m wide from d = 0; Map_3's river is only ~14 m wide (Map_2 > 40 m), so stored distance is
// scaled to keep the foam a thin line. Non-river px: bank = 0, anything else (open space, quad edge, waterfall step) = 255 'deep'.
const FOAM_SCALE = 2.5;
const px = r.size / N, out = Buffer.alloc(N * N);
let water = 0, foam = 0;
for (let i = 0; i < N * N; i++) {
  if (!river[i]) { out[i] = bank[i] ? 0 : 255; continue; }
  const m = Math.min(Math.sqrt(g[i]) * px * FOAM_SCALE, MAXD);
  out[i] = Math.max(1, Math.round(m / MAXD * 255)); water++; if (m < 1.5) foam++;
}
await sharp(out, { raw: { width: N, height: N, channels: 1 } }).webp({ lossless: true }).toFile(path.join(ROOT, TEX));
// flow sign: river.paths run downstream (start -> end), so the flow vector must agree with their summed direction
const map3 = path.join(ROOT, 'data/maps/map3/map3.json'), b = JSON.parse(fs.readFileSync(map3, 'utf8'));
const dir = [0, 0];
for (const p of b.river.paths) { const a = p[0], c = p[p.length - 1]; dir[0] += c[0] - a[0]; dir[1] += c[2] - a[2]; }
const sgn = dir[0] * r.flow[0] + dir[1] * r.flow[1] < 0 ? -1 : 1;
const flow = r.flow.map((x) => +(x * sgn).toFixed(4));
const tex = { unity: 'baked: Map_3 water footprint minus land above each surface -> distance to bank', tiling: [1, 1], offset: [0, 0], file: TEX };
const waterP = { origin: r.origin.map((x) => +x.toFixed(3)), size: +r.size.toFixed(3), maxD: MAXD, flow };
const w = b.materials.find((m) => m.name === WATER);
if (!w) throw new Error('material ' + WATER + ' not in map3.json');
w.texture = tex; w.water = waterP;
b.textures = [...new Set([...(b.textures || []), TEX])];
fs.writeFileSync(path.join(ROOT, 'data/maps/map3/water_bank.json'), JSON.stringify({ texture: tex, water: waterP }, null, 1));
fs.writeFileSync(map3, JSON.stringify(b));
console.log(JSON.stringify({ tex: TEX, bytes: fs.statSync(path.join(ROOT, TEX)).size, px: N, metresPerPx: +px.toFixed(3), riverPx: water, foamPx: foam, frac: +(water / (N * N)).toFixed(4), maps: perCluster[0], aa: r.aa, landMeshes: r.landN, waterMeshes: r.waterN, water: waterP }));
